import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react'
import { isUnverifiedExperimentalRuntime } from '@shared/omniharness'
import type { HandoffTarget, HandoffBrief } from '@shared/runtimeHandoff'
import type { TaskPermission } from '@shared/proposals'
import type { MemoryRef } from '@shared/projectMemory'
import { useLocale, useT, useZhFirstT } from '../../lib/i18n'
import { getClaudeUnverifiedCopy } from '../../lib/runtimeValidation'
import { formatRelativeDisplayPath, stripYamlFrontmatter } from '../../lib/textFormat'
import { useStore } from '../../store'
import { settleCurrent, useRequestLifetime } from '../../lib/requestLifetime'
import { cn } from '../../lib/utils'
import { Button } from '../ui'
import { TaskPermissionInfo } from '../TaskPermissionControl'
import { ClaudeUnverifiedTag } from '../ClaudeUnverifiedNotice'

function formatRuntimeName(runtimeId: string): string {
  if (runtimeId === 'galaxy-native') return 'Galaxy Native'
  if (runtimeId === 'claude-agent-sdk') return 'Claude Agent SDK'
  if (runtimeId === 'codex-app-server') return 'Codex App Server'
  if (runtimeId === 'opencode-acp') return 'OpenCode ACP · Restricted'
  return runtimeId
}

function observationBadgeClass(cls: string): string {
  switch (cls) {
    case 'expected': return 'border-ok/30 bg-ok/10 text-ok'
    case 'unexpected': return 'border-warn/30 bg-warn/10 text-warn'
    case 'uncertain': return 'border-line-strong bg-inset text-muted'
    default: return 'border-line bg-bg text-subtle'
  }
}

function observationLabel(cls: string, tz: (zh: string, en: string) => string): string {
  switch (cls) {
    case 'expected': return tz('在方案预计范围内', 'Expected in plan')
    case 'unexpected': return tz('方案未明确提到', 'Not listed in plan')
    case 'uncertain': return tz('暂时无法判断', 'Uncertain')
    case 'unchanged': return tz('未观察到变化', 'Unchanged')
    default: return cls
  }
}

function coverageLabel(coverage: string, tz: (zh: string, en: string) => string): string {
  if (coverage === 'checkpoint') return tz('检查点覆盖', 'Checkpoint coverage')
  if (coverage === 'partial') return tz('部分覆盖', 'Partial coverage')
  return coverage || tz('覆盖未知', 'Coverage unknown')
}

/**
 * Pure read-only preview strictly derived from the authoritative HandoffBrief returned by Main.
 * Exposes every section before confirmation while preserving raw JSON as an advanced view.
 */
export function HandoffBriefPreview({ brief }: { brief: HandoffBrief }): ReactNode {
  const tz = useZhFirstT()
  const proposalBody = stripYamlFrontmatter(brief.proposalContent)
  const shortHash = brief.source.proposal.contentHash.length > 12
    ? brief.source.proposal.contentHash.slice(0, 12)
    : brief.source.proposal.contentHash
  const shortConfig = brief.target.configuration.length > 16
    ? brief.target.configuration.slice(0, 16)
    : brief.target.configuration

  return (
    <div className="space-y-3">
      {/* 1. Independent approval & source -> target summary */}
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-lg border border-line bg-bg p-3 text-[11.5px] @md:grid-cols-2">
        <div>
          <dt className="text-subtle">{tz('源 Runtime', 'Source Runtime')}</dt>
          <dd className="font-medium text-fg">
            {formatRuntimeName(brief.source.runtimeId)} <span className="font-mono text-[10.5px] text-subtle">({brief.source.runtimeId})</span>
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('源任务与状态', 'Source Task & Status')}</dt>
          <dd className="selectable break-all font-mono text-[11px] text-fg">
            {brief.source.taskId} · <span className="font-sans text-muted">{brief.source.status}</span>
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('源 Proposal 与版本', 'Source Proposal & Version')}</dt>
          <dd className="text-fg">
            <span className="font-medium">Proposal v{brief.source.proposal.version}</span>
            <span className="ml-1.5 font-mono text-[10.5px] text-muted" title={`${brief.source.proposal.proposalId} · ${brief.source.proposal.contentHash}`}>
              {brief.source.proposal.proposalId} · {shortHash}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('源工作区', 'Source Workspace')}</dt>
          <dd className="selectable truncate font-mono text-[11px] text-muted" title={brief.source.workspace}>
            {formatRelativeDisplayPath(brief.source.workspace)}
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('目标 Runtime 与会话', 'Target Runtime & Session')}</dt>
          <dd className="text-fg">
            <span className="font-medium">{brief.target.label}</span>
            <span className="ml-1.5 text-muted">({formatRuntimeName(brief.target.runtimeId)})</span>
            <div className="selectable break-all font-mono text-[10.5px] text-subtle">{brief.target.chatId}</div>
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('目标工作区与配置指纹', 'Target Workspace & Config')}</dt>
          <dd className="selectable break-words font-mono text-[10.5px] text-muted" title={`${brief.target.workspace}\nconfig: ${brief.target.configuration}`}>
            {brief.target.workspace}
            <div className="text-subtle">config: {shortConfig}…</div>
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('审批继承', 'Approval Inheritance')}</dt>
          <dd className="font-medium text-warn">{tz('否（目标方案需独立审阅并批准）', 'No (target proposal requires independent approval)')}</dd>
        </div>
        <div>
          <dt className="text-subtle">{tz('证据覆盖范围', 'Evidence Coverage')}</dt>
          <dd>
            <span className="rounded-full border border-line-strong bg-elev px-2 py-0 text-[10.5px] text-fg">
              {coverageLabel(brief.coverage, tz)}
            </span>
          </dd>
        </div>
      </dl>

      <div className="space-y-2 rounded-lg border border-line bg-bg p-3">
        <div className="text-[12px] font-medium text-fg">{tz('目标任务', 'Target task')}</div>
        <p className="selectable whitespace-pre-wrap break-words text-[12px] text-fg">{brief.targetTask}</p>
        <div className="text-[12px] font-medium text-fg">{tz('预期交付结果', 'Expected result')}</div>
        <p className="selectable whitespace-pre-wrap break-words text-[12px] text-fg">{brief.expectedResult}</p>
        <TaskPermissionInfo permission={brief.permission} />
        <p className="text-[11px] text-subtle">{tz('源任务仅供参考，目标权限需独立批准。', 'The source task is historical context. Target permission requires independent approval.')}</p>
      </div>

      {/* 2. Actual source conversation context / handoff goal */}
      <div className="space-y-1 rounded-lg border border-line bg-bg p-3">
        <div className="text-[11.5px] font-medium text-fg">{tz('实际交接目标与源会话上下文', 'Handoff Goal & Source Context')}</div>
        {brief.context.trim() ? (
          <pre className="selectable max-h-40 overflow-auto whitespace-pre-wrap break-words font-sans text-[12px] leading-relaxed text-fg">
            {brief.context}
          </pre>
        ) : (
          <p className="text-[11.5px] text-subtle">{tz('无额外源会话上下文。', 'No additional source conversation context.')}</p>
        )}
      </div>

      {/* 3. Actual proposal content */}
      <div className="space-y-1 rounded-lg border border-line bg-bg p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-medium text-fg">
            {tz(`实际 Proposal 内容（v${brief.source.proposal.version}）`, `Proposal Content (v${brief.source.proposal.version})`)}
          </span>
          <span className="font-mono text-[10.5px] text-subtle" title={brief.source.proposal.contentHash}>SHA-256: {shortHash}</span>
        </div>
        {proposalBody.trim() ? (
          <pre className="selectable max-h-56 overflow-auto whitespace-pre-wrap break-words rounded border border-line bg-inset p-2.5 font-mono text-[11px] leading-relaxed text-fg">
            {proposalBody}
          </pre>
        ) : (
          <p className="text-[11.5px] text-subtle">{tz('Proposal 正文为空。', 'Proposal content is empty.')}</p>
        )}
      </div>

      {/* 4. Selected memory entries & revisions */}
      <div className="space-y-1.5 rounded-lg border border-line bg-bg p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-medium text-fg">{tz('选定项目记忆内容与版本', 'Selected Memory Content & Revisions')}</span>
          <span className="rounded-full border border-line bg-inset px-2 py-0 text-[10.5px] tabular-nums text-muted">
            {brief.memory.length} {tz('项', 'items')}
          </span>
        </div>
        {brief.memory.length === 0 ? (
          <p className="text-[11.5px] text-subtle">{tz('本次交接未附带项目记忆。', 'No project memory attached to this handoff.')}</p>
        ) : (
          <ul className="max-h-44 space-y-1.5 overflow-auto">
            {brief.memory.map((item) => (
              <li key={`${item.id}@r${item.revision}`} className="rounded-md border border-line bg-elev px-2.5 py-1.5 text-[11.5px]">
                <div className="flex items-center gap-1.5 text-[10.5px] text-subtle">
                  <span className="rounded-full border border-ok/30 bg-ok/10 px-1.5 py-0 font-medium tabular-nums text-ok">r{item.revision}</span>
                  <span className="truncate font-mono" title={item.id}>{item.id}</span>
                </div>
                <p className="selectable mt-1 whitespace-pre-wrap break-words text-fg">{item.content}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 5. Workspace & observation evidence */}
      <div className="space-y-1.5 rounded-lg border border-line bg-bg p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-medium text-fg">{tz('工作区与观测证据', 'Workspace & Observation Evidence')}</span>
          <span className="rounded-full border border-line bg-inset px-2 py-0 text-[10.5px] tabular-nums text-muted">
            {brief.observations.length} {tz('条观测', 'observations')}
          </span>
        </div>
        {brief.observations.length === 0 ? (
          <p className="text-[11.5px] text-subtle">{tz('未记录工作区观测条目。', 'No workspace observations recorded.')}</p>
        ) : (
          <ul className="max-h-44 divide-y divide-line overflow-auto rounded-md border border-line bg-elev">
            {brief.observations.map((obs, idx) => (
              <li key={`${obs.eventId ?? 'none'}-${obs.path ?? 'unknown'}-${idx}`} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 text-[11.5px]">
                {obs.classification === 'unexpected' ? (
                  <span className={cn('rounded border px-1.5 py-0 text-[10.5px] font-medium', observationBadgeClass(obs.classification))}>
                    {observationLabel(obs.classification, tz)}
                  </span>
                ) : (
                  <span className={cn('text-[11px]', obs.classification === 'expected' ? 'text-ok' : 'text-subtle')}>
                    {observationLabel(obs.classification, tz)}
                  </span>
                )}
                <span className="selectable min-w-0 flex-1 truncate font-mono text-fg" title={obs.path ?? undefined}>
                  {obs.path ?? tz('未知路径', 'Unknown path')}
                </span>
                {obs.eventId && (
                  <span className="shrink-0 font-mono text-[10.5px] text-subtle" title={obs.eventId}>
                    {obs.eventId.length > 10 ? `${obs.eventId.slice(0, 10)}…` : obs.eventId}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 6. Known limitations */}
      <div className="space-y-1.5 rounded-lg border border-warn/30 bg-warn/6 p-3">
        <div className="text-[11.5px] font-medium text-fg">{tz('已知限制与核对提示', 'Known Limitations & Notices')}</div>
        {brief.limitations.length === 0 ? (
          <p className="text-[11.5px] text-subtle">{tz('未返回额外限制说明。', 'No additional limitations reported.')}</p>
        ) : (
          <ul className="list-disc space-y-1 pl-4 text-[11.5px] leading-relaxed text-muted">
            {brief.limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        )}
      </div>

      {/* 7. Advanced raw JSON evidence */}
      <details>
        <summary className="cursor-pointer select-none text-[11px] text-subtle hover:text-fg">
          {tz('查看原始交接 JSON（高级证据）', 'View raw handoff JSON (advanced evidence)')}
        </summary>
        <pre className="selectable mt-1.5 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-line bg-bg p-2 font-mono text-[11px] text-fg">
          {JSON.stringify(brief, null, 2)}
        </pre>
      </details>
    </div>
  )
}

export function RuntimeHandoffPanel({ chatId, taskId, runtimeId }: { chatId: string; taskId: string; runtimeId: string }) {
  const t = useT()
  const tz = useZhFirstT()
  const locale = useLocale()
  const claudeCopy = getClaudeUnverifiedCopy(locale)
  const lifetime = useRequestLifetime(chatId + ':' + taskId)
  const [targets, setTargets] = useState<HandoffTarget[]>([])
  const [target, setTarget] = useState('')
  const [permission, setPermission] = useState<TaskPermission>('read-only')
  const [targetTask, setTargetTask] = useState('')
  const [expectedResult, setExpectedResult] = useState('')
  const [entries, setEntries] = useState<{ id: string; revision: number; content: string }[]>([])
  const [selected, setSelected] = useState<MemoryRef[]>([])
  const [brief, setBrief] = useState<{ token: string; brief: HandoffBrief } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    let current = true
    if (expanded) void Promise.all([window.galaxy.handoff.targets(chatId), window.galaxy.memory.view(chatId)]).then(([list, memory]) => {
      if (current) {
        setTargets(list.filter((item) => item.runtimeId !== runtimeId))
        setEntries(memory.entries.filter((e) => e.status === 'current'))
      }
    }).catch(() => { if (current) setError(tz('无法读取交接目标。', 'Unable to load handoff targets.')) })
    return () => { current = false }
  }, [chatId, runtimeId, expanded])
  useEffect(() => () => { if (brief) void window.galaxy.handoff.cancel(chatId, brief.token).catch(() => {}) }, [chatId, brief])
  const clear = () => { setBrief(null); setError('') }
  const changeInput = (change: () => void) => {
    lifetime.invalidate()
    clear()
    change()
  }
  const request = { taskId, targetChatId: target, memory: selected, permission, targetTask: targetTask.trim(), expectedResult: expectedResult.trim() }
  const selectedTarget = targets.find((item) => item.chatId === target)
  const targetIsClaude = isUnverifiedExperimentalRuntime(selectedTarget?.runtimeId)
  const needsWorkspace = !!selected.length && selectedTarget?.needsWorkspacePreparation
  const prepareWorkspace = async () => {
    const current = lifetime.capture()
    setBusy(true); clear()
    try {
      const prepared = await settleCurrent(window.galaxy.handoff.prepareWorkspace(chatId, request), current)
      if (prepared && current()) setTargets((list) => list.map((item) => item.chatId === prepared.chatId ? prepared : item))
    } catch (err) { if (current()) setError(String(err)) }
    finally { if (current()) setBusy(false) }
  }
  const preview = async () => {
    const current = lifetime.capture()
    setBusy(true); clear()
    try {
      const result = await settleCurrent(window.galaxy.handoff.preview(chatId, request),
        current, (late) => { void window.galaxy.handoff.cancel(chatId, late.token).catch(() => {}) })
      if (result && current()) setBrief(result)
      else if (result) void window.galaxy.handoff.cancel(chatId, result.token).catch(() => {})
    } catch (err) { if (current()) setError(String(err)) }
    finally { if (current()) setBusy(false) }
  }
  const confirm = async () => {
    if (!brief) return
    const current = lifetime.capture()
    setBusy(true); setError('')
    try {
      const result = await settleCurrent(window.galaxy.handoff.confirm(chatId, brief.token), current)
      if (!result || !current()) return
      setBrief(null); setExpanded(false)
      useStore.getState().selectChat(result.chatId)
      useStore.getState().openFile(result.planPath)
      useStore.getState().notify(tz('已创建待批准方案。请在目标会话审阅后再 Build。', 'Created an unapproved proposal. Review it in the target session before Build.'), 'info')
    } catch (err) { if (current()) { setBrief(null); setError(String(err)) } }
    finally { if (current()) setBusy(false) }
  }
  const sourceLabel = formatRuntimeName(runtimeId)
  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-elev p-3.5" aria-label={tz('跨 Runtime 交接', 'Cross-Runtime Handoff')}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => {
          lifetime.invalidate(); setBusy(false); setExpanded(!expanded); clear(); setSelected([]); setTarget(''); setPermission('read-only'); setTargetTask(''); setExpectedResult('')
        }}
        className="flex w-full cursor-pointer items-center gap-2 text-left"
      >
        {expanded ? <ChevronDown size={14} className="shrink-0 text-muted" /> : <ChevronRight size={14} className="shrink-0 text-muted" />}
        <span className="text-[12.5px] font-medium text-fg">{tz('跨 Runtime 交接', 'Cross-Runtime Handoff')}</span>
        <span className="ml-auto text-[11px] text-warn">
          {t('Independent approval required', '目标方案需独立审批')}
        </span>
      </button>

      {expanded && (
        <div className="space-y-3 pt-1">
          <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-[11.5px] leading-relaxed text-fg">
            <ShieldAlert size={14} className="mt-0.5 shrink-0 text-warn" />
            <span>
              <strong>{tz('独立审批契约：', 'Independent approval contract: ')}</strong>
              {tz(
                '源 Runtime 的批准不会自动继承给目标 Runtime。选择同项目的空白目标会话；交接仅创建待批准方案，不启动运行。',
                'Approval from the source Runtime is NOT inherited by the target Runtime. Choose a blank session in the same project; handoff only creates an unapproved proposal and never starts execution.'
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 items-center gap-2 @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <div className="rounded-lg border border-line bg-bg px-3 py-2">
              <div className="text-[10.5px] text-subtle">{t('Source Runtime', '源 Runtime')}</div>
              <div className="mt-0.5 truncate text-[12px] font-medium text-fg">{sourceLabel}</div>
            </div>
            <ArrowRight size={14} className="mx-auto hidden text-subtle @md:block" aria-hidden="true" />
            <div className="rounded-lg border border-warn/30 bg-warn/6 px-3 py-2">
              <div className="text-[10.5px] text-warn">{t('Target Runtime & blank session', '目标 Runtime 与空白会话')}</div>
              <select
                aria-label={tz('目标会话', 'Target session')}
                value={target}
                disabled={busy}
                onChange={(e) => {
                  const nextId = e.target.value
                  const nextTarget = targets.find((item) => item.chatId === nextId)
                  const apply = () => changeInput(() => { setTarget(nextId); setSelected([]); setPermission('read-only') })
                  if (nextTarget && isUnverifiedExperimentalRuntime(nextTarget.runtimeId)) {
                    useStore.getState().requestClaudeConfirmation(`handoff:${nextId}`, 'handoff', apply)
                    return
                  }
                  apply()
                }}
                className="mt-1 h-7.5 w-full rounded-md border border-line-strong bg-elev px-2 text-[12px] text-fg"
              >
                <option value="">{tz('选择目标会话', 'Select target session')}</option>
                {targets.map((item) => (
                  <option key={item.chatId} value={item.chatId}>
                    {item.label} · {item.runtimeId}{isUnverifiedExperimentalRuntime(item.runtimeId) ? ` · ${claudeCopy.tagFull}` : ''} · {item.workspace}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {targets.length === 0 && (
            <p className="rounded-md border border-dashed border-line px-3 py-2 text-[11.5px] text-muted">
              {tz('请先创建不同 Runtime 的空白项目会话。', 'Create a blank session in this project using a different Runtime first.')}
            </p>
          )}

          {targetIsClaude && (
            <div className="flex items-start gap-2 rounded-lg border border-warn/35 bg-warn/10 px-3 py-2 text-[11.5px] leading-relaxed text-warn">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <ClaudeUnverifiedTag />
                <p className="text-fg">{claudeCopy.handoffNotice}</p>
              </div>
            </div>
          )}

          {target && <div className="space-y-2 rounded-lg border border-line bg-bg p-3">
            <label className="block space-y-1 text-[12px] text-fg">
              <span>{tz('当前目标任务', 'Current target task')}</span>
              <textarea value={targetTask} disabled={busy} onChange={(e) => changeInput(() => setTargetTask(e.target.value))}
                placeholder={tz('说明目标 Runtime 需要完成的任务', 'Describe the target runtime task')}
                className="min-h-16 w-full rounded-md border border-line bg-elev p-2" />
            </label>
            <label className="block space-y-1 text-[12px] text-fg">
              <span>{tz('预期交付结果', 'Expected result')}</span>
              <textarea value={expectedResult} disabled={busy} onChange={(e) => changeInput(() => setExpectedResult(e.target.value))}
                placeholder={tz('说明需要交付的结果', 'Describe the expected deliverable')}
                className="min-h-14 w-full rounded-md border border-line bg-elev p-2" />
            </label>
            <label className="flex items-center gap-2 text-[12px] text-fg">
              <span>{tz('目标任务权限', 'Target task permission')}</span>
              <select value={permission} disabled={busy} onChange={(e) => changeInput(() => setPermission(e.target.value as TaskPermission))}
                className="rounded-md border border-line bg-elev px-2 py-1">
                <option value="read-only">{tz('只读', 'Read only')}</option>
                <option value="controlled-edit">{tz('受控编辑', 'Controlled edit')}</option>
              </select>
            </label>
            <TaskPermissionInfo permission={permission} />
          </div>}

          {target && (
            <details className="rounded-lg border border-line bg-bg px-3 py-2">
              <summary className="cursor-pointer select-none text-[12px] font-medium text-fg">
                {tz(`选择分享的项目记忆（可选，已选 ${selected.length} 项）`, `Select project memory to share (optional, ${selected.length} selected)`)}
              </summary>
              <div className="mt-2 space-y-1.5">
                {entries.length === 0 ? (
                  <p className="text-[11.5px] text-subtle">{tz('当前项目暂无可分享的 formal current 记忆。', 'No formal current memory entries available to share.')}</p>
                ) : entries.map((e) => (
                  <label key={e.id} className="flex cursor-pointer items-start gap-2 rounded-md border border-line bg-elev px-2.5 py-1.5 text-[12px] hover:bg-hover">
                    <input
                      type="checkbox"
                      disabled={busy}
                      className="mt-0.5"
                      checked={selected.some((r) => r.id === e.id)}
                      onChange={(event) => {
                        changeInput(() => setSelected(event.target.checked ? [...selected, { id: e.id, revision: e.revision }] : selected.filter((r) => r.id !== e.id)))
                      }}
                    />
                    <span className="rounded-full border border-ok/30 bg-ok/8 px-1.5 py-0 text-[10.5px] tabular-nums text-ok">r{e.revision}</span>
                    <span className="min-w-0 flex-1 break-words text-fg">{e.content}</span>
                  </label>
                ))}
                <p className="text-[11px] text-subtle">
                  {tz('选择受限 OpenCode 记忆后，请先准备目标工作树。未提交的更改可能不会复制。', 'For restricted OpenCode memory, prepare the target worktree first. Uncommitted changes may not be copied.')}
                </p>
              </div>
            </details>
          )}

          <div className="flex items-center justify-end gap-2">
            {needsWorkspace && <Button size="sm" variant="secondary" disabled={busy || !targetTask.trim() || !expectedResult.trim()} onClick={() => void prepareWorkspace()}>
              {tz('准备目标工作树', 'Prepare target worktree')}
            </Button>}
            <Button size="sm" variant="secondary" disabled={!target || !targetTask.trim() || !expectedResult.trim() || busy || needsWorkspace} onClick={() => void preview()}>
              {busy && !brief ? tz('正在生成预览…', 'Generating preview…') : tz('预览交接', 'Preview handoff')}
            </Button>
          </div>

          {brief && (
            <div className="space-y-3 rounded-xl border border-line-strong bg-elev/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                <strong className="text-[12.5px] text-fg">
                  {tz('Handoff Preview · 交接预览', 'Handoff Preview')}
                </strong>
                <span className="rounded-md bg-warn/12 px-2 py-0.5 text-[10.5px] font-medium text-warn">
                  {tz('目标会话需独立审批', 'Target session requires independent approval')}
                </span>
              </div>
              <HandoffBriefPreview brief={brief.brief} />
              <div className="flex items-center justify-end gap-2 border-t border-line pt-2.5">
                <Button size="sm" variant="ghost" disabled={busy} onClick={clear}>{tz('取消', 'Cancel')}</Button>
                <Button size="sm" variant="primary" disabled={busy} onClick={() => void confirm()}>{tz('确认交接', 'Confirm handoff')}</Button>
              </div>
            </div>
          )}

          {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger/10 p-2 text-[12px] text-danger">{error}</p>}
        </div>
      )}
    </section>
  )
}
