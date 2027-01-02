import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { run } from '../../../src/main/util'
import { readTaskReview } from '../../../src/main/services/review'

let root: string, base: string
async function git(...args: string[]) {
  const result = await run('git', args, { cwd: root })
  if (result.code) throw Error(result.stderr)
  return result.stdout.trim()
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'luna-review-'))
  await git('init')
  await writeFile(join(root, 'tracked.txt'), 'original\n')
  await git('add', 'tracked.txt')
  await git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'base')
  base = await git('rev-parse', 'HEAD')
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })
describe('task Git review evidence', () => {
  it('keeps tracked and untracked changes distinct without attributing either to the task', async () => {
    await writeFile(join(root, 'tracked.txt'), 'modified\n')
    await writeFile(join(root, 'new.txt'), 'new\n')
    const review = await readTaskReview(root, base)
    expect(review.isRepo).toBe(true)
    expect(review.diffs).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: join(root, 'tracked.txt'), gitSource: 'tracked' }),
      expect.objectContaining({ path: join(root, 'new.txt'), gitSource: 'untracked' })
    ]))
  })
})
