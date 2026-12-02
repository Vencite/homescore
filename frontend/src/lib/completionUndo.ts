import { getApiUser } from './api'

/** Undo targets the exact saved completion, and only for the account that saved it. */
export function completionUndo(id: string, actor: string | undefined, remove: (id: string) => Promise<unknown>, undone: () => void) {
  return async () => {
    if (getApiUser() !== actor) return true
    await remove(id)
    undone()
    return true
  }
}
