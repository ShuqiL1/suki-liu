import { useEffect, useRef, useState } from 'react'
import { useStudio } from '../state/store'
import { CHAPTERS, SPREADS } from './content'
import { bookCommands, requestClose, useBookUI } from './controller'

const pad = (n: number) => String(n).padStart(2, '0')

let lastInput: 'key' | 'pointer' = 'pointer'
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (lastInput = 'key'), true)
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true)
}

/**
 * The few controls around the open book: back to the studio, previous and next, where you
 * are, and a short chapter list. Everything else is the book itself.
 */
export function BookUI() {
  const phase = useStudio((s) => s.book)
  const visible = useBookUI((s) => s.visible)
  const veil = useBookUI((s) => s.veil)
  const spread = useBookUI((s) => s.spread)
  const spreads = useBookUI((s) => s.spreads)
  const page = useBookUI((s) => s.page)
  const pages = useBookUI((s) => s.pages)
  const single = useBookUI((s) => s.single)
  const canNext = useBookUI((s) => s.canNext)
  const canPrev = useBookUI((s) => s.canPrev)
  const description = useBookUI((s) => s.description)
  const [menu, setMenu] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  const open = phase !== 'closed'

  // reading: no page scroll, no text selection while a page is dragged
  useEffect(() => {
    document.body.classList.toggle('is-reading', open)
    return () => document.body.classList.remove('is-reading')
  }, [open])

  // focus moves into the book's controls; the focus ring shows only for keyboard users
  useEffect(() => {
    if (visible) back.current?.focus({ preventScroll: true, focusVisible: lastInput === 'key' } as FocusOptions)
    else setMenu(false)
  }, [visible])

  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target as HTMLElement | null
      if (target && target.closest('.book-menu') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return
      switch (e.key) {
        case 'ArrowRight':
        case 'PageDown':
          bookCommands.next()
          break
        case 'ArrowLeft':
        case 'PageUp':
          bookCommands.prev()
          break
        case 'Home':
          bookCommands.goTo(0)
          break
        case 'End':
          bookCommands.goTo(spreads - 1)
          break
        case 'Escape':
          if (menu) setMenu(false)
          else requestClose()
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, menu, spreads])

  const chapter = CHAPTERS[SPREADS[spread]?.chapter ?? 0]
  const counter = single ? `${pad(page)} / ${pad(pages)}` : `${pad(spread + 1)} / ${pad(spreads)}`

  return (
    <>
      <div className={`book-veil ${veil ? 'is-on' : ''}`} aria-hidden="true" />
      <div className={`book-ui ${visible ? 'is-visible' : ''}`} aria-hidden={!visible}>
        <button ref={back} type="button" className="book-back" onClick={() => requestClose()} tabIndex={visible ? 0 : -1} aria-label="Close the book and return to the studio">
          <span aria-hidden="true">←</span> Studio
        </button>

        <div className="book-nav" role="group" aria-label="Pages">
          <button type="button" className="book-arrow" onClick={() => bookCommands.prev()} disabled={!canPrev} tabIndex={visible ? 0 : -1} aria-label={single ? 'Previous page' : 'Previous spread'}>
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            className="book-count"
            onClick={() => setMenu((m) => !m)}
            tabIndex={visible ? 0 : -1}
            aria-expanded={menu}
            aria-controls="book-chapters"
            aria-label={`${single ? `Page ${page} of ${pages}` : `Spread ${spread + 1} of ${spreads}`}, ${chapter?.title ?? ''}. Show chapters`}
          >
            <span className="book-count-n">{counter}</span>
            <span className="book-count-title">{chapter?.title}</span>
          </button>
          <button type="button" className="book-arrow" onClick={() => bookCommands.next()} disabled={!canNext} tabIndex={visible ? 0 : -1} aria-label={single ? 'Next page' : 'Next spread'}>
            <span aria-hidden="true">›</span>
          </button>

          <ol id="book-chapters" className={`book-menu ${menu ? 'is-open' : ''}`} aria-label="Chapters" hidden={!menu}>
            {CHAPTERS.map((ch, i) => (
              <li key={ch.number}>
                <button
                  type="button"
                  aria-current={i === (SPREADS[spread]?.chapter ?? 0) ? 'page' : undefined}
                  onClick={() => {
                    setMenu(false)
                    bookCommands.goTo(ch.spread)
                  }}
                >
                  <span className="n">{ch.number}</span> {ch.title}
                </button>
              </li>
            ))}
          </ol>
        </div>

        <p className="sr-only" aria-live="polite">
          {visible ? description : ''}
        </p>
      </div>
    </>
  )
}
