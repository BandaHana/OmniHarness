import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export const RESTRICTED_SANDBOX = '/usr/bin/sandbox-exec'
export const restrictedSandboxSupported = process.platform === 'darwin'

function inside(root: string, path: string): boolean {
  const tail = relative(root, path)
  return tail === '' || (tail !== '..' && !tail.startsWith('..' + sep) && !isAbsolute(tail))
}

/** SBPL strings must never contain control characters or unescaped quotes. */
function quote(path: string): string {
  if (!isAbsolute(path) || /[\x00-\x1f\x7f]/.test(path)) throw new Error('Invalid restricted sandbox path.')
  return JSON.stringify(path)
}

const SYSTEM_READ_ROOTS = [
  '/System', '/usr/lib', '/usr/libexec', '/usr/bin', '/usr/share/icu', '/bin', '/sbin', '/private/etc/ssl',
  '/private/var/db/dyld',
  '/Library/Apple', '/Library/Frameworks', '/opt/homebrew/Cellar', '/opt/homebrew/opt',
  '/opt/homebrew/bin', '/opt/homebrew/lib', '/usr/local/Cellar', '/usr/local/opt', '/usr/local/lib'
]

/**
 * The sandbox is inherited by children. Only the workspace and private runtime state
 * are writable. Explicit exclusions take precedence even when a protected path is
 * nested in an otherwise readable system installation directory.
 */
export function restrictedSandboxProfile(input: {
  root: string
  state: string
  executable: string
  source?: string
  worktreesParent?: string
  governed?: boolean
}): string {
  const { root, state, executable, source, worktreesParent } = input
  for (const path of [root, state, executable, source, worktreesParent]) if (path) quote(path)
  if (root === '/' || state === '/' || inside(root, state) || inside(state, root) ||
      (source && (inside(source, root) || inside(root, source) || inside(source, state) || inside(state, source))) ||
      (worktreesParent && (!inside(worktreesParent, root) || root === worktreesParent))) {
    throw new Error('Restricted sandbox paths overlap.')
  }
  const read = [...SYSTEM_READ_ROOTS.map((path) => `(subpath ${quote(path)})`),
    ...['/dev/null', '/dev/urandom', '/dev/random', '/private/etc/hosts', '/private/etc/resolv.conf',
      '/private/etc/localtime', '/private/etc/services', '/private/etc/protocols'].map((path) => `(literal ${quote(path)})`),
    `(literal ${quote(executable)})`, `(subpath ${quote(root)})`, `(subpath ${quote(state)})`]
  // Darwin probes ancestor directories while resolving executable and data paths.
  // Permit metadata traversal without allowing directory contents to be read.
  const ancestors = new Set<string>(['/', '/var'])
  for (const path of [root, state, executable, ...SYSTEM_READ_ROOTS]) {
    let parent = dirname(path)
    while (parent !== '/') {
      ancestors.add(parent)
      parent = dirname(parent)
    }
  }
  read.push(...[...ancestors].map((path) => `(literal ${quote(path)})`))
  const write = [`(subpath ${quote(root)})`, `(subpath ${quote(state)})`, '(literal "/dev/null")']
  const excludes = [
    ...['.git', 'opencode.json', 'opencode.jsonc'].map((name) => `(literal ${quote(join(root, name))})`),
    ...['.opencode', '.agents', '.claude'].map((name) => `(subpath ${quote(join(root, name))})`),
    ...(source ? [`(subpath ${quote(source)})`] : []),
    ...(worktreesParent ? [`(require-all (subpath ${quote(worktreesParent)}) (require-not (subpath ${quote(root)})))`] : [])]
  return [
    '(version 1)', '(allow default)',
    `(deny file-read* (require-not (require-any ${read.join(' ')})))`,
    `(deny file-read-data (require-any ${[...ancestors].filter((path) => path !== '/').map((path) => `(literal ${quote(path)})`).join(' ')}))`,
    `(deny file-write* (require-not (require-any ${write.join(' ')})))`,
    ...(input.governed ? [
      `(deny file-write* (subpath ${quote(root)}))`,
      `(deny process-exec (require-not (literal ${quote(executable)})))`
    ] : []),
    `(deny file-write* (require-any (subpath ${quote(join(state, 'config'))}) (subpath ${quote(join(state, 'home'))})))`,
    `(deny file-read* file-write* (require-any ${excludes.join(' ')}))`
  ].join('\n')
}

/**
 * Keep runtime state stable for this worktree. Do not import general user
 * configuration or credentials.
 */
export async function prepareRestrictedLaunch(input: {
  command: string
  args: string[]
  root: string
  state: string
  source?: string
  worktreesParent?: string
  config: string
  governed?: boolean
}): Promise<{ command: string; args: string[]; env: NodeJS.ProcessEnv }> {
  if (!restrictedSandboxSupported) throw new Error('Restricted OpenCode requires the macOS process sandbox.')
  const root = await realpath(input.root)
  const executable = await realpath(input.command)
  await mkdir(dirname(input.state), { recursive: true, mode: 0o700 })
  const parent = await realpath(dirname(input.state))
  if (parent !== resolve(dirname(input.state))) throw new Error('Restricted runtime state parent changed.')
  const state = join(parent, input.state.split(sep).at(-1)!)
  // Validate the policy before creating any state.
  const profile = restrictedSandboxProfile({ root, state, executable, source: input.source, worktreesParent: input.worktreesParent, governed: input.governed })
  let created = false
  try {
    await mkdir(state, { mode: 0o700 })
    created = true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    const stat = await lstat(state)
    if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.() ||
        await realpath(state) !== state) throw new Error('Restricted runtime state changed.')
  }
  // Never inherit OpenCode server/config overrides, shell startup hooks, or
  // credentials from unrelated providers. A private XDG namespace prevents
  // connecting to an existing shared OpenCode service.
  const env: NodeJS.ProcessEnv = {
    PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    HOME: join(state, 'home'), TMPDIR: join(state, 'tmp'),
    XDG_CONFIG_HOME: join(state, 'config'), XDG_DATA_HOME: join(state, 'data'),
    XDG_CACHE_HOME: join(state, 'cache'), XDG_STATE_HOME: join(state, 'state'),
    XDG_RUNTIME_DIR: join(state, 'run'),
    OPENCODE_CONFIG_CONTENT: input.config, OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_DISABLE_DEFAULT_PLUGINS: '1', OPENCODE_PURE: '1',
    OPENCODE_DISABLE_CLAUDE_CODE: '1', OPENCODE_DISABLE_AUTOUPDATE: '1'
  }
  // Initialize directories before starting the child. Existing state is never
  // followed by host writes, since the runtime may have changed its contents.
  if (created) {
    for (const path of ['home', 'tmp', 'config', 'data', 'cache', 'state', 'run']) {
      await mkdir(resolve(state, path), { recursive: true, mode: 0o700 })
    }
    const configDir = join(state, 'config', 'opencode')
    await mkdir(configDir, { mode: 0o700 })
    // OpenCode V2 otherwise starts a shared service on a fixed port. Keep
    // execution in the private process tree, including when other clients run.
    await writeFile(join(configDir, 'service.json'), '{"disabled":true}', { mode: 0o600, flag: 'wx' })
    await writeFile(join(configDir, 'opencode.json'), input.config, { mode: 0o600, flag: 'wx' })
  }
  // A previous launch may have failed partway through initialization. Never
  // repair or follow paths in state that the runtime could have modified.
  const configDir = join(state, 'config', 'opencode')
  if (await realpath(configDir) !== configDir) throw new Error('Restricted runtime configuration changed.')
  for (const [name, expected] of [['service.json', '{"disabled":true}'], ['opencode.json', input.config]]) {
    const file = await open(join(configDir, name), constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const stat = await file.stat()
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 65536 || await file.readFile('utf8') !== expected) {
        throw new Error('Restricted runtime configuration changed.')
      }
    } finally {
      await file.close()
    }
  }
  return { command: RESTRICTED_SANDBOX, args: ['-p', profile, executable, ...input.args], env }
}
