import { join } from 'node:path'
import { store } from '../../store'
import { ExecutionTaskRepository } from '../governance/taskRepository'
import { ProjectMemoryService } from './projectMemoryService'

export const projectMemory = new ProjectMemoryService(
  () => join(store.dataDir, 'omniharness', 'project-memory'),
  (id) => !!store.project(id),
  async (id) => {
    const repo = new ExecutionTaskRepository(() => join(store.dataDir, 'omniharness', 'tasks'))
    return (await repo.get(id)).projectId
  }
)
