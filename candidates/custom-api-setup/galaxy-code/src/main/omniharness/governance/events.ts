import type { NewExecutionEvent } from './taskRepository'

export function hostExecutionEvent(
  operation: string, status: string, metadata: Readonly<Record<string, string | number | boolean | null>> = {},
  filePath: string | null = null
): NewExecutionEvent {
  return { eventType: 'HostExecutionEvent', source: 'host', evidence: 'host-recorded',
    operation, status, filePath, result: null, metadata }
}
