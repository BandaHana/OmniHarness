import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProposalDocument } from '@shared/proposals'
import { freezeSnapshot } from '../runtime/capabilityModel'
import { parseProposalDocument } from './proposalModel'
import { writeJsonAtomic } from '../../util'

type Save = (next: ProposalDocument) => Promise<ProposalDocument>

/** One aggregate per chat. The single-instance Main process serializes all reads and updates. */
export class ProposalRepository {
  private readonly locks = new Map<string, Promise<void>>()

  constructor(private readonly root: string | (() => string), private readonly write = writeJsonAtomic) {}

  file(chatId: string): string {
    return join(typeof this.root === 'function' ? this.root() : this.root, createHash('sha256').update(chatId).digest('hex') + '.json')
  }

  async transaction<T>(chatId: string, operation: (current: ProposalDocument | null, save: Save) => T | Promise<T>): Promise<T> {
    const previous = this.locks.get(chatId) ?? Promise.resolve()
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    this.locks.set(chatId, pending)
    await previous
    try {
      const file = this.file(chatId)
      let current: ProposalDocument | null = null
      let raw: string | undefined
      try {
        raw = await readFile(file, 'utf8')
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
      }
      if (raw !== undefined) {
        try {
          current = freezeSnapshot(parseProposalDocument(JSON.parse(raw), chatId))
        } catch (err) {
          throw new Error(`Proposal record is corrupt: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
      return await operation(current, async (next) => {
        const parsed = parseProposalDocument(next, chatId)
        if (current && (parsed.proposal.proposalId !== current.proposal.proposalId ||
            parsed.proposal.projectId !== current.proposal.projectId || parsed.proposal.createdAt !== current.proposal.createdAt ||
            parsed.versions.length < current.versions.length || parsed.approvals.length < current.approvals.length ||
            current.versions.some((entry, i) => JSON.stringify(entry) !== JSON.stringify(parsed.versions[i])) ||
            current.approvals.some((entry, i) => JSON.stringify(entry) !== JSON.stringify(parsed.approvals[i])))) {
          throw new Error('Historical proposal records cannot be overwritten.')
        }
        await this.write(file, parsed)
        current = freezeSnapshot(parsed)
        return current
      })
    } finally {
      release()
      if (this.locks.get(chatId) === pending) this.locks.delete(chatId)
    }
  }

  get(chatId: string): Promise<ProposalDocument | null> {
    return this.transaction(chatId, (current) => current)
  }
}
