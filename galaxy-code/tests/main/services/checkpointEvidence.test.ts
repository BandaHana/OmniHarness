import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const state = vi.hoisted(() => ({ data: '' }))
vi.mock('electron', () => ({ app: { getPath: () => state.data } }))
import { checkpointEvidence, snapshot } from '../../../src/main/services/checkpoints'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'luna-checkpoint-'))
  state.data = join(root, 'data')
  await mkdir(join(root, 'workspace'))
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
describe('checkpoint evidence from persisted manifests', () => {
  it('reads actual saved hashes and preserves unknown missing entries', async () => {
    const workspace = join(root, 'workspace')
    await writeFile(join(workspace, 'a.ts'), 'first')
    await writeFile(join(workspace, 'stable.ts'), 'stable')
    const before = (await snapshot('test-chat', workspace, true))!
    await writeFile(join(workspace, 'a.ts'), 'second')
    await writeFile(join(workspace, 'new.ts'), 'new')
    const after = (await snapshot('test-chat', workspace, true))!
    const rows = await checkpointEvidence('test-chat', before, after, ['a.ts', 'stable.ts', 'new.ts', 'missing.ts'])
    expect(rows[0].before).not.toBe(rows[0].after)
    expect(rows[1].before).toBe(rows[1].after)
    expect(rows[2].before).toBeNull()
    expect(rows[2].after).toMatch(/^[a-f0-9]{40}$/)
    expect(rows[3]).toEqual({ path: 'missing.ts', before: null, after: null })
    await expect(checkpointEvidence('../other', before, after, [])).rejects.toThrow()
    await expect(checkpointEvidence('test-chat', '../escape', after, [])).rejects.toThrow()
  })
})
