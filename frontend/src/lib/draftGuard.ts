export function draftState() {
  const selector = 'dialog[open][data-modal-draft], [data-inline-draft]'
  const states = Array.from(document.querySelectorAll<HTMLElement>(selector),
    node => node.dataset.modalDraft ?? node.dataset.inlineDraft)
  return states.includes('pending') ? 'pending' : states.includes('dirty') ? 'dirty' : 'clean'
}

export function confirmDraftExit(message: string) {
  const state = draftState()
  return state !== 'pending' && (state !== 'dirty' || window.confirm(message))
}
