/**
 * Whether the visitor last used the keyboard or a pointer. Focus moved by script shows
 * its ring only for keyboard users, so a mouse click never leaves a stray outline.
 */
let last: 'key' | 'pointer' = 'pointer'
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (last = 'key'), true)
  window.addEventListener('pointerdown', () => (last = 'pointer'), true)
}

export function focusQuietly(el: HTMLElement | null | undefined) {
  el?.focus({ preventScroll: true, focusVisible: last === 'key' } as FocusOptions)
}
