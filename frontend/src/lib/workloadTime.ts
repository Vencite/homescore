export function workloadTimeState({ tasks, unknown }: { tasks: number; unknown: number }) {
  if (!tasks) return 'empty'
  if (unknown >= tasks) return 'unknown'
  if (unknown > 0) return 'partial'
  return 'complete'
}
