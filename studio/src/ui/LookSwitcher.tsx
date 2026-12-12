import { isAway } from '../state/experience'
import { useStudio } from '../state/store'
import { LOOK, LOOKS, type LookId } from '../scene/look'

/** Preview only (VITE_LOOK_SWITCHER=1, or ?looks): compare the lighting variations. */
export const LOOK_SWITCHER = import.meta.env.VITE_LOOK_SWITCHER === '1' || new URLSearchParams(location.search).has('looks')

const ORDER: LookId[] = ['original', 'a', 'b', 'c']
const SHORT: Record<LookId, string> = { original: 'Original', a: 'A', b: 'B', c: 'C' }

function go(id: LookId) {
  if (id === LOOK.id) return
  const q = new URLSearchParams(location.search)
  q.set('light', id)
  q.set('skipintro', '')
  // each look bakes its own sun into the distant terrain, so the page loads again
  location.search = q.toString().replace(/=(&|$)/g, '$1')
}

export function LookSwitcher() {
  const away = useStudio((s) => isAway(s) || s.contact)
  const explore = useStudio((s) => s.phase === 'explore')
  if (!LOOK_SWITCHER) return null
  return (
    <div className={`look-switcher ${explore && !away ? 'is-visible' : ''}`} role="group" aria-label="Lighting variation (preview only)">
      <span className="look-switcher-label">Lighting</span>
      {ORDER.map((id) => (
        <button key={id} type="button" aria-pressed={id === LOOK.id} title={LOOKS[id].label} onClick={() => go(id)}>
          {SHORT[id]}
        </button>
      ))}
    </div>
  )
}
