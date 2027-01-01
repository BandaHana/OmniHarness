import { lstat, mkdir, open, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'

const systemRoots = ['/System', '/usr/lib', '/usr/libexec', '/usr/bin', '/usr/share/icu', '/bin', '/sbin',
  '/private/etc/ssl', '/private/var/db/dyld', '/Library/Apple', '/Library/Frameworks',
  '/opt/homebrew/Cellar', '/opt/homebrew/opt', '/opt/homebrew/lib', '/usr/local/Cellar', '/usr/local/opt', '/usr/local/lib']

function quote(path: string): string {
  if (!isAbsolute(path) || /[\x00-\x1f\x7f]/.test(path)) throw new Error('Invalid Codex sandbox path.')
  return JSON.stringify(path)
}

/** Only the verified native Codex executable can start. The workspace remains read-only. */
export function codexSandboxProfile(root: string, state: string, executable: string, codexHome: string): string {
  const inside = (parent: string, path: string): boolean => {
    const tail = relative(parent, path)
    return !tail || (tail !== '..' && !tail.startsWith('..' + sep) && !isAbsolute(tail))
  }
  if (root === '/' || state === '/' || codexHome === '/' || inside(root, state) || inside(state, root) ||
      inside(root, codexHome) || inside(codexHome, root) || inside(state, codexHome) || inside(codexHome, state)) {
    throw new Error('Codex sandbox paths overlap.')
  }
  const privateFiles = [join(codexHome, 'auth.json')]
  const ancestors = new Set<string>(['/', '/var'])
  for (const path of [root, state, executable, ...privateFiles, ...systemRoots]) {
    let parent = dirname(path)
    while (parent !== '/') { ancestors.add(parent); parent = dirname(parent) }
  }
  const read = [...systemRoots.map((path) => `(subpath ${quote(path)})`),
    ...[root, state].map((path) => `(subpath ${quote(path)})`),
    ...[...privateFiles, ...ancestors].map((path) => `(literal ${quote(path)})`),
    `(literal ${quote(executable)})`, '(literal "/dev/null")', '(literal "/dev/urandom")', '(literal "/dev/random")',
    '(literal "/private/etc/hosts")', '(literal "/private/etc/resolv.conf")', '(literal "/private/etc/localtime")']
  return ['(version 1)', '(allow default)',
    `(deny process-exec (require-not (literal ${quote(executable)})))`,
    `(deny file-read-data (require-not (require-any ${read.join(' ')})))`,
    `(deny file-read-data (require-any ${[...ancestors].filter((p) => p !== '/').map((p) => `(literal ${quote(p)})`).join(' ')}))`,
    `(deny file-write* (require-not (require-any (subpath ${quote(state)}) (literal "/dev/null"))))`
  ].join('\n')
}

export async function prepareCodexSandbox(binary: string, cwd: string, args: string[]) {
  if (process.platform !== 'darwin') throw new Error('Governed Codex requires the macOS process sandbox.')
  const executable = await realpath(binary)
  const handle = await open(executable, 'r')
  try {
    const magic = Buffer.alloc(4)
    await handle.read(magic, 0, 4, 0)
    if (!['cffaedfe', 'feedfacf', 'cafebabe', 'bebafeca', 'cafebabf', 'bfbafeca'].includes(magic.toString('hex'))) {
      throw new Error('Governed Codex requires a native Mach-O executable. Script launchers cannot be confined safely.')
    }
  } finally { await handle.close() }
  const root = await realpath(cwd)
  const codexHome = await realpath(process.env.CODEX_HOME || join(homedir(), '.codex')).catch(() => join(homedir(), '.codex'))
  const state = await realpath(await mkdtemp(join(tmpdir(), 'omni-codex-')))
  try {
    const profile = codexSandboxProfile(root, state, executable, codexHome)
    const privateHome = join(state, 'codex')
    const temporary = join(state, 'tmp')
    await mkdir(privateHome, { mode: 0o700 })
    await mkdir(temporary, { mode: 0o700 })
    const login = join(codexHome, 'auth.json')
    const info = await lstat(login).catch(() => null)
    if (info?.isFile() && !info.isSymbolicLink()) await symlink(login, join(privateHome, 'auth.json'))
    return { command: '/usr/bin/sandbox-exec', args: ['-p', profile, executable, ...args],
      env: { ...process.env, CODEX_HOME: privateHome, TMPDIR: temporary }, cleanup: () => rm(state, { recursive: true, force: true }) }
  } catch (error) {
    await rm(state, { recursive: true, force: true })
    throw error
  }
}
