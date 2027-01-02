import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { isAbsolute, join, resolve, delimiter } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { CoreLaunch } from './jsonRpcClient'

const execute = promisify(execFile)

export function supportsPython(version: string): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[a-z0-9.]+)?$/i.exec(version)
  return !!match && (Number(match[1]) > 3 || Number(match[1]) === 3 && Number(match[2]) >= 10)
}

async function usable(command: string): Promise<boolean> {
  try {
    await access(command, constants.X_OK)
    const { stdout } = await execute(command, ['--version'], { timeout: 2000, maxBuffer: 4096 })
    return supportsPython(stdout.trim().replace(/^Python /, ''))
  } catch { return false }
}

/** Only the trusted app checkout supplies the Python module and cwd. */
export async function resolveCoreLaunch(appPath: string, env: NodeJS.ProcessEnv = process.env): Promise<CoreLaunch> {
  const core = resolve(appPath, 'python')
  const source = join(core, 'src')
  await access(join(source, 'omniharness', '__main__.py')).catch(() => {
    throw new Error('OmniHarness Python Core source is missing. Run the desktop app from the project checkout.')
  })
  const override = env.OMNIHARNESS_PYTHON
  if (override && !isAbsolute(override)) throw new Error('OMNIHARNESS_PYTHON must be an absolute Python executable path.')
  // Keep existing repository-level virtual environments working after the move.
  const venvs = [core, resolve(appPath, '..')].map((dir) => process.platform === 'win32'
    ? join(dir, '.venv', 'Scripts', 'python.exe')
    : join(dir, '.venv', 'bin', 'python'))
  const names = process.platform === 'win32' ? ['python.exe', 'python3.exe'] : ['python3', 'python3.14', 'python3.13', 'python3.12', 'python3.11', 'python3.10']
  const candidates = override ? [override] : [...venvs, ...names.flatMap((name) =>
    (env.PATH ?? '').split(delimiter).filter(isAbsolute).map((dir) => join(dir, name)))]
  for (const command of new Set(candidates)) {
    if (await usable(command)) return { command, args: ['-E', '-s', '-u', '-m', 'omniharness'], cwd: source }
  }
  throw new Error('Python 3.10+ was not found. Set OMNIHARNESS_PYTHON to an absolute Python executable or create the project .venv.')
}
