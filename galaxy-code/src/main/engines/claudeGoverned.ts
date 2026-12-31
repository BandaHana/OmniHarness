import { randomUUID } from 'node:crypto'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'
import { createSdkMcpServer, query, tool, type Options } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { formatAuthorizedMemory } from '@shared/projectMemory'
import { inlineMentionsBlock } from '../agent/prompt'
import { TurnWriter, type Session, type Turn } from '../agent/session'
import { saveExternalPlanDraft } from '../omniharness/collaboration/planDraft'
import { runtimeCapabilityRegistry } from '../omniharness/runtime/capabilityRegistry'
import { captureReadBoundary, readRestrictedText, verifyReadBoundary } from '../omniharness/runtime/restrictedRead'
import { claudeSdkEnv } from '../services/claudeAuth'
import { store } from '../store'
import { runTool } from '../tools'
import { editTool } from '../tools/fs'

const MAX_PATCH = 256 * 1024
const MAX_ENTRIES = 300
const result = (text: string, error = false) => ({
  content: [{ type: 'text' as const, text }],
  ...(error ? { isError: true } : {})
})

function safePath(root: string, input: string): string {
  if (!input || input.includes('\0') || input.includes('\\') || win32.isAbsolute(input) && !isAbsolute(input) ||
      /^[a-z]:/i.test(input) || input.split('/').some((part) =>
        part === '..' || /^(?:\.git|\.ssh|\.aws|\.env(?:\..*)?|\.npmrc|\.netrc|\.claude|\.codex)$/i.test(part))) {
    throw new Error('Path is outside the permitted project files.')
  }
  const target = resolve(root, input)
  const tail = relative(root, target)
  if (tail === '..' || tail.startsWith('..' + sep) || isAbsolute(tail)) throw new Error('Path is outside the project.')
  return target
}

async function listDirectory(root: string, input: string): Promise<string> {
  const target = safePath(root, input)
  const parts = relative(root, target).split(sep).filter(Boolean)
  let current = root
  for (const part of parts) {
    current = join(current, part)
    const stat = await lstat(current)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Directory is unavailable.')
  }
  if (await realpath(target) !== target) throw new Error('Directory is unavailable.')
  const before = await lstat(target, { bigint: true })
  const entries = await readdir(target, { withFileTypes: true })
  const after = await lstat(target, { bigint: true })
  if (before.dev !== after.dev || before.ino !== after.ino || await realpath(target) !== target) {
    throw new Error('Directory changed during inspection.')
  }
  return entries.filter((entry) => {
    try { safePath(root, join(target, entry.name)); return entry.isDirectory() || entry.isFile() } catch { return false }
  }).slice(0, MAX_ENTRIES).map((entry) => entry.name + (entry.isDirectory() ? '/' : '')).join('\n')
}

/** Fresh SDK query with only host-owned tools for Ask, Plan or an approved Build. */
export async function runGovernedClaude(session: Session, turn: Turn): Promise<void> {
  const { signal, execution, proposalSignal } = turn
  if (session.agentId !== 'main' || (execution ? !proposalSignal || !turn.proposalBinding || !!turn.mode :
    (turn.mode !== 'plan' && turn.mode !== 'ask') || !!turn.proposalBinding)) {
    throw new Error('Claude governed turns require Ask, Plan or an approved main-session Build.')
  }
  const env = claudeSdkEnv()
  if (turn.ephemeralMemory) {
    delete session.doc.engine.claudeSessionId
    delete session.doc.engine.forkClaude
    session.doc.engine.replay = true
    store.touchDoc(session.id)
  }
  signal.throwIfAborted()
  proposalSignal?.throwIfAborted()
  const cwd = await session.cwd()
  const boundary = await captureReadBoundary(cwd)
  const lifetime = new AbortController()
  const activeSignal = AbortSignal.any([signal, lifetime.signal, ...(proposalSignal ? [proposalSignal] : [])])
  const invocationId = randomUUID()
  let plan: string | null = null
  let pendingEdit: Promise<ReturnType<typeof result>> | undefined
  let editSucceeded = false
  let live = true
  let completed = false
  let streamEnded = false
  const assertActive = async (): Promise<void> => {
    if (!live) throw new Error('Claude turn has ended.')
    activeSignal.throwIfAborted()
    await verifyReadBoundary(boundary)
    if (execution) {
      await execution.validate(session, cwd, 'claude-agent-sdk')
      execution.assertActive()
    }
    activeSignal.throwIfAborted()
  }
  const guarded = async (action: () => Promise<ReturnType<typeof result>>): Promise<ReturnType<typeof result>> => {
    try { await assertActive(); return await action() } catch (error) {
      return result(error instanceof Error ? error.message : 'Tool denied.', true)
    }
  }
  const tools = [
    tool('read', 'Read a regular text file inside the project.', { path: z.string() }, ({ path }) => guarded(async () => {
      safePath(boundary.root, path)
      return result(await readRestrictedText(boundary, path))
    })),
    tool('list', 'List files in a project directory. Use . for the root.', { path: z.string() }, ({ path }) => guarded(async () =>
      result(await listDirectory(boundary.root, path)))),
    execution
      ? tool('edit', 'Request one V4A patch for user approval in the bound workspace.', { patch: z.string() }, ({ patch }) => guarded(async () => {
          if (!proposalSignal || pendingEdit || !patch.trim() || Buffer.byteLength(patch) > MAX_PATCH) {
            return result('Provide one patch up to 256 KiB during an approved Build.', true)
          }
          writer.end()
          pendingEdit = runTool([editTool], {
            session, cwd, signal: activeSignal, proposalSignal, execution,
            runtimeId: 'claude-agent-sdk', permissionMode: 'ask', skills: []
          }, 'Edit', { patch }).then(({ result: outcome }) => {
            if (!outcome.isError) editSucceeded = true
            return result(outcome.text, !!outcome.isError)
          })
          try { return await pendingEdit } finally { pendingEdit = undefined }
        }))
      : turn.mode === 'plan' ? tool('save_plan', 'Submit the complete Markdown proposal for review.', { markdown: z.string() }, ({ markdown }) => guarded(async () => {
          if (!markdown.trim() || Buffer.byteLength(markdown) > MAX_PATCH) return result('Submit nonempty Markdown up to 256 KiB.', true)
          plan = markdown
          return result('Proposal received for review when the turn completes.')
      })) : null
  ].filter((item) => item !== null)
  const server = createSdkMcpServer({ name: 'omniharness', tools })
  const writer = new TurnWriter(session)
  let run: ReturnType<typeof query> | undefined
  const stop = (): void => {
    lifetime.abort()
    if (pendingEdit) session.cancelPending()
    run?.close()
  }
  try {
    if (execution) {
      const snapshot = runtimeCapabilityRegistry.observe('claude-agent-sdk', {
        session, cwd, turn: { permissionMode: 'ask' },
        tools: [{ name: 'Read', kind: 'read' }, { name: 'List', kind: 'list' }, editTool],
        claude: { hostToolsOnly: true }
      })
      await execution.start(snapshot, invocationId, cwd)
    }
    activeSignal.throwIfAborted()
    const systemInstructions = 'Use only the provided OmniHarness tools. Read project files through read and list. ' +
      (execution ? 'Follow the approved proposal. Request every edit through edit and respect denials.' :
        turn.mode === 'plan' ? 'Inspect the project without changing it. Submit the complete proposal using save_plan.' :
          'Answer the user without changing the project.')
    const options: Options = {
      cwd, model: turn.model.id, env, tools: [], disallowedTools: [], settingSources: [], skills: [],
      allowedTools: tools.map((item) => `mcp__omniharness__${item.name}`),
      settings: { disableAllHooks: true }, plugins: [], strictMcpConfig: true,
      mcpServers: { omniharness: server }, permissionMode: 'default', persistSession: false,
      abortController: lifetime
    }
    const send = async (memory: string): Promise<void> => {
      activeSignal.throwIfAborted()
      run = query({ prompt: [inlineMentionsBlock(turn.mentions), turn.text].filter(Boolean).join('\n\n'),
        options: { ...options, systemPrompt: [systemInstructions, formatAuthorizedMemory(memory)].filter(Boolean).join('\n\n') } })
      activeSignal.addEventListener('abort', stop, { once: true })
      activeSignal.throwIfAborted()
      for await (const message of run) {
        activeSignal.throwIfAborted()
        if (message.type === 'assistant') {
          for (const block of message.message.content) {
            if (block.type === 'text') writer.text(block.text)
          }
        } else if (message.type === 'result') {
          if (message.subtype !== 'success') throw new Error('Claude ended without completing the turn.')
          completed = true
        }
      }
      streamEnded = true
      activeSignal.throwIfAborted()
      if (!completed) throw new Error('Claude ended without a result.')
    }
    await (turn.ephemeralMemory && turn.dispatchMemory ? turn.dispatchMemory(send) : send(''))
    if (pendingEdit) await pendingEdit
    if (execution && !editSucceeded) throw new Error('Claude finished without applying an approved edit.')
    if (turn.mode === 'plan') {
      if (!plan) throw new Error('Claude finished without submitting a proposal.')
      await saveExternalPlanDraft(session.id, plan, activeSignal)
    }
  } finally {
    live = false
    activeSignal.removeEventListener('abort', stop)
    lifetime.abort()
    if (pendingEdit) session.cancelPending()
    run?.close()
    if (pendingEdit) await pendingEdit.catch(() => {})
    // A completed stream confirms turn completion. An interrupted close has no exit acknowledgement.
    turn.noteRuntimeExit?.(completed && streamEnded && !signal.aborted && !proposalSignal?.aborted)
    writer.end()
  }
}
