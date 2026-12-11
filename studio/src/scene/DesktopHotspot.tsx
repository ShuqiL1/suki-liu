import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Box3, Vector3 } from 'three'
import { canEnter, requestEnter } from '../gallery/controller'
import { oceanClock } from '../gallery/ocean'
import { galleryScreen, galleryView } from '../gallery/screen'
import { studio } from '../state/store'
import { hoverHint } from '../ui/Overlay'
import type { DeskRig } from './desk/Desk'

let warmedAt = -1e9
function setHover(on: boolean) {
  if (studio.get().hoverComputer === on) return
  studio.set({ hoverComputer: on })
  document.body.style.cursor = on ? 'pointer' : ''
  // a click is likely: bring the hand-off picture up to date in idle time, so the click
  // itself only repaints the few dots that moved since
  const now = performance.now()
  if (on && now - warmedAt > 1500) {
    warmedAt = now
    const run = () => galleryScreen.draw('hi', oceanClock.now(), galleryView.scroll)
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 500 })
    else setTimeout(run, 60)
  }
}

/**
 * The computer as a target: an invisible box around it. Hovering shows a pointer, a small
 * cue by the cursor and a slight lift in screen brightness (see the director); a click
 * flies the camera into the screen. Only active at rest on the homepage.
 */
export function DesktopHotspot({ rig }: { rig: DeskRig }) {
  const { center, size } = useMemo(() => {
    rig.computer.updateWorldMatrix(true, true)
    const box = new Box3().setFromObject(rig.computer)
    return { center: box.getCenter(new Vector3()), size: box.getSize(new Vector3()).addScalar(0.02) }
  }, [rig])

  // leaving the homepage (or the scene) always clears the hover state
  useEffect(() => {
    const unsubscribe = studio.subscribe(() => {
      if (studio.get().view !== 'scene') setHover(false)
    })
    return () => {
      unsubscribe()
    }
  }, [])
  useEffect(() => () => setHover(false), [])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const ok = canEnter()
    setHover(ok)
    if (ok) hoverHint.move(e.nativeEvent.clientX, e.nativeEvent.clientY)
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (!canEnter()) return
    setHover(false)
    requestEnter()
  }

  return (
    <mesh position={center} visible={false} onPointerMove={onMove} onPointerOut={() => setHover(false)} onClick={onClick}>
      <boxGeometry args={[size.x, size.y, size.z]} />
      <meshBasicMaterial />
    </mesh>
  )
}
