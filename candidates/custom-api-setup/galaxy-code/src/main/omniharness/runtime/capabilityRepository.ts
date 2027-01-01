import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { RUNTIME_IDS } from '@shared/omniharness'
import type { CapabilitySnapshot } from '@shared/omniharness'
import { fingerprint, freezeSnapshot } from './capabilityModel'
import { writeJsonAtomic } from '../../util'

/** A full immutable snapshot with a checksum covering routes, configuration and evidence. */
export class CapabilityRepository {
  private tail: Promise<unknown> = Promise.resolve()
  constructor(private readonly root: () => string) {}

  file(id: string): string { return join(this.root(), z.uuid().parse(id) + '.json') }

  async get(id: string): Promise<CapabilitySnapshot> {
    const record = JSON.parse(await readFile(this.file(id), 'utf8'))
    const snapshot = record.snapshot as CapabilitySnapshot
    if (record.schemaVersion !== 1 || !snapshot || snapshot.capabilitySnapshotId !== id ||
        fingerprint(snapshot) !== record.checksum ||
        !RUNTIME_IDS.includes(snapshot.runtimeId) ||
        fingerprint({ runtimeId: snapshot.runtimeId, implementationVersion: snapshot.implementationVersion,
          policyVersion: snapshot.policyVersion, hostConfiguration: snapshot.hostConfiguration, protocolReport: snapshot.protocolReport }) !== snapshot.configurationFingerprint ||
        !Array.isArray(snapshot.evidence) || !['fileReadCapability', 'fileWriteCapability', 'hostApprovalCapability', 'externalToolControl',
          'eventReportingCapability', 'sessionResumeCapability', 'workspaceIsolationCapability'].every((key) => Array.isArray(snapshot[key as keyof CapabilitySnapshot]))) {
      throw new Error('Capability snapshot failed integrity validation.')
    }
    return freezeSnapshot(snapshot)
  }

  save(snapshot: CapabilitySnapshot): Promise<void> {
    const result = this.tail.then(async () => {
      try {
        const previous = await this.get(snapshot.capabilitySnapshotId)
        if (fingerprint(previous) !== fingerprint(snapshot)) throw new Error('Historical capability snapshot cannot be overwritten.')
        return
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
      }
      await writeJsonAtomic(this.file(snapshot.capabilitySnapshotId), { schemaVersion: 1, checksum: fingerprint(snapshot), snapshot })
    })
    this.tail = result.catch(() => {})
    return result
  }
}
