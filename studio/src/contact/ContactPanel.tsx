import { useEffect, useRef, useState } from 'react'
import { RESUME_PDF } from '../config'
import { useStudio } from '../state/store'
import { focusQuietly } from '../ui/inputModality'
import { requestContactClose } from './controller'

/**
 * Contact details exactly as the original portfolio gives them (index.html, "Get in touch"):
 * the introduction, the email address, the LinkedIn profile and the resume PDF.
 */
const EMAIL = 'liushuqi12@gmail.com'
const LINKEDIN = 'https://www.linkedin.com/in/shuqi-l-216a8a260/'
const INTRO = 'Open to graduate opportunities in UI/UX, product design, and digital experience design across Australia. Say hello.'

/** Element to give focus back to when the panel closes (the CONTACT navigation item). */
export const contactReturn = { el: null as HTMLElement | null }

const OPEN_MS = 340

/**
 * A pane of frosted glass over the meadow: no new page, no camera movement, no dark
 * overlay. Close button, Escape, a click outside it, or the browser's Back button.
 */
export function ContactPanel() {
  const open = useStudio((s) => s.contact)
  const reduced = useStudio((s) => s.reducedMotion)
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const panel = useRef<HTMLElement>(null)
  const wasOpen = useRef(open)

  // mount, then show on the next frame so the change is a transition; hide, then unmount
  useEffect(() => {
    if (open) {
      setMounted(true)
      setCopied('idle')
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(raf)
    }
    setShown(false)
    const t = window.setTimeout(() => setMounted(false), reduced ? 180 : OPEN_MS)
    return () => window.clearTimeout(t)
  }, [open, reduced])

  // closing gives focus back to where it came from (the CONTACT navigation item)
  useEffect(() => {
    if (wasOpen.current && !open) focusQuietly(contactReturn.el)
    wasOpen.current = open
  }, [open])

  useEffect(() => {
    if (shown) panel.current?.focus({ preventScroll: true })
  }, [shown])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        requestContactClose()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>('a[href], button'))
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      const at = document.activeElement
      if (!panel.current.contains(at)) {
        e.preventDefault()
        first.focus()
      } else if (e.shiftKey && (at === first || at === panel.current)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && at === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL)
      setCopied('done')
    } catch {
      setCopied('failed') // no clipboard access (insecure context, permissions): the address is still selectable
    }
  }

  if (!mounted) return null

  return (
    <div
      className={`contact-layer ${shown ? 'is-open' : ''}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) requestContactClose()
      }}
    >
      <section ref={panel} className="contact-panel" role="dialog" aria-modal="true" aria-labelledby="contact-title" aria-describedby="contact-intro" tabIndex={-1}>
        <p className="contact-kicker">Get in touch</p>
        <h2 id="contact-title" className="contact-title">
          Let’s connect.
        </h2>
        <p id="contact-intro" className="contact-intro">
          {INTRO}
        </p>
        <ul className="contact-list">
          <li>
            <span className="contact-label">Email</span>
            <a className="contact-value" href={`mailto:${EMAIL}`}>
              {EMAIL}
            </a>
            <button type="button" className="contact-copy" onClick={copy} aria-label={`Copy email address ${EMAIL}`}>
              {copied === 'done' ? 'Copied' : copied === 'failed' ? 'Select it' : 'Copy'}
            </button>
          </li>
          <li>
            <span className="contact-label">LinkedIn</span>
            <a className="contact-value" href={LINKEDIN} target="_blank" rel="noopener noreferrer">
              linkedin.com/in/shuqi-l-216a8a260
              <span className="contact-ext" aria-hidden="true">
                ↗
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
          <li>
            <span className="contact-label">Resume</span>
            <a className="contact-value" href={RESUME_PDF} target="_blank" rel="noopener noreferrer">
              View PDF
              <span className="contact-ext" aria-hidden="true">
                ↗
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        </ul>
        <p className="sr-only" role="status" aria-live="polite">
          {copied === 'done' ? 'Email address copied.' : copied === 'failed' ? 'Couldn’t copy — select the address instead.' : ''}
        </p>
        <button type="button" className="contact-close" onClick={() => requestContactClose()} aria-label="Close contact">
          <span aria-hidden="true">×</span>
        </button>
      </section>
    </div>
  )
}
