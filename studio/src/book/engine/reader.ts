import { CanvasTexture, Color, Group, Matrix4, Mesh, MeshBasicMaterial, Plane, PlaneGeometry, Ray, SRGBColorSpace, Vector3, type MeshStandardMaterial, type Texture, type WebGLRenderer } from 'three'
import { BOOK_CONTENT } from '../content'
import type { DeskBook } from '../deskBook'
import { BOARD_H, BOARD_W, BOOK, HINGE_Z, pageTextureSize } from '../spec'
import { createLeafMaterial, leafGeometry, type LeafUniforms } from './leafMaterial'
import { PAGE_COUNT, describeSpread, loadBookFonts, renderPage } from './pages'
import { createSlabMaterial, slabGeometry, type SlabUniforms } from './slab'

/**
 * The open book: leaves, stacks, page textures and the physics of turning.
 *
 * The book shows one spread at a time. Spread k has leaf k on the left (or the front
 * pastedown, k = 0) and leaf k + 1 on the right (or the back pastedown at the end). Only
 * three sheets are ever real meshes: the top sheet on each side and the one in the air;
 * the rest of each side is a stack whose thickness follows the reader's progress.
 */

type Tier = 'low' | 'medium' | 'high'

export interface ReaderState {
  spread: number
  spreads: number
  /** 1-based page in view on phones (single-page mode) */
  page: number
  pages: number
  single: boolean
  turning: boolean
  canNext: boolean
  canPrev: boolean
  /** Text of the current spread for screen readers. */
  description: string
}

interface Turn {
  dir: 1 | -1
  mode: 'drag' | 'anim' | 'peek'
  t: number
  v: number
  /** where the turn ends if completed */
  goal: number
  /** current destination: goal (complete) or the start (cancel) */
  target: number
  bend: number
  twist: number
  twistTarget: number
  /** programmatic turns follow a timed curve */
  clock: number
  duration: number
  from: number
  /** grab point in page units (u from the hinge, vn 0..1 up the page) */
  grabU: number
  grabV: number
  wobble: number
  wobbleT: number
  /** single-page mode: which page to show once this turn completes */
  focusAfter?: 'left' | 'right'
}

const PI = Math.PI
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const damp = (from: number, to: number, lambda: number, dt: number) => from + (to - from) * (1 - Math.exp(-lambda * dt))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** JS twin of the vertex shader's leafPos (x and z only), used for the cast shadow. */
function leafXZ(u: number, vn: number, T: number, bend: number, twist: number): [number, number] {
  const t = clamp(T + twist * (vn - 0.5) * Math.sin(PI * T), 0, 1)
  const phi = PI * t
  const lim = 2 * Math.min(phi, PI - phi)
  const B = clamp(bend * Math.sin(PI * t), -lim, lim)
  const k = B / BOOK.pageW
  const phi0 = phi - 0.5 * B
  if (Math.abs(k) < 1e-3) return [u * Math.cos(phi0), u * Math.sin(phi0)]
  return [(Math.sin(phi0 + k * u) - Math.sin(phi0)) / k, (Math.cos(phi0) - Math.cos(phi0 + k * u)) / k]
}

interface PageTex {
  tex: CanvasTexture
  ready: boolean
  pending: boolean
}

export interface ReaderOptions {
  desk: DeskBook
  paperNormal: Texture | null
  renderer: WebGLRenderer
  tier: Tier
  reducedMotion: boolean
  /** studio-relative base for fonts */
  fontBase?: string
  /** type scale for the printed pages (see pages.ts) */
  typeScale?: number
  onChange?: () => void
}

export class Reader {
  readonly spreads = BOOK_CONTENT.spreads.length
  readonly leaves = this.spreads - 1
  readonly leafT = BOOK.blockT / Math.max(1, this.leaves)
  spread = 0
  open = 0
  single = false
  focus: 'left' | 'right' = 'left'
  /** horizontal offset of the book (single-page mode), smoothed */
  pan = 0
  reducedMotion: boolean

  private opts: ReaderOptions
  private desk: DeskBook
  private leftGroup = new Group()
  private leafA: Mesh // left top
  private leafB: Mesh // right top
  private leafC: Mesh // in the air
  private slabR: Mesh
  private slabL: Mesh
  private turn: Turn | null = null
  private queued: 0 | 1 | -1 = 0
  /** spread a chapter jump is heading for */
  private goal: number | null = null
  private textures = new Map<number, PageTex>()
  private blank: CanvasTexture
  private size: [number, number]
  private drawing: Promise<void> = Promise.resolve()
  private dirty = true
  private disposed = false
  private hoverPeek: { dir: 1 | -1; v: number } | null = null
  private press: { x: number; y: number; time: number; side: 'left' | 'right'; u: number; vn: number; started: boolean; swipe: boolean; dir: 1 | -1 } | null = null
  private inv = new Matrix4()
  private plane = new Plane(new Vector3(0, 0, 1), -HINGE_Z)
  private hit = new Vector3()
  private localRay = new Ray()
  private shadow: Mesh
  private fillLevel = 0
  private typeScale = 1
  private pastedownWas: Array<{ color: Color; emissive: Color }> = []

  constructor(opts: ReaderOptions) {
    this.opts = opts
    this.desk = opts.desk
    this.reducedMotion = opts.reducedMotion
    this.typeScale = opts.typeScale ?? 1
    this.size = pageTextureSize(opts.tier)
    const segs: [number, number] = opts.tier === 'low' ? [28, 6] : [56, 12]
    const geo = leafGeometry(segs)
    const mk = () => {
      const m = new Mesh(geo, createLeafMaterial(opts.paperNormal))
      m.frustumCulled = false
      m.renderOrder = 1
      return m
    }
    this.leafA = mk()
    this.leafB = mk()
    this.leafC = mk()
    this.leafC.renderOrder = 2
    this.slabR = new Mesh(slabGeometry(false), createSlabMaterial(1))
    this.slabL = new Mesh(slabGeometry(true), createSlabMaterial(-1))
    this.slabR.frustumCulled = this.slabL.frustumCulled = false
    // the left side turns over with the front cover while the book opens and closes
    this.leftGroup.name = 'left-side'
    this.leftGroup.position.set(0, 0, HINGE_Z)
    this.leafA.position.z = -HINGE_Z
    this.slabL.position.z = -HINGE_Z
    this.leftGroup.add(this.leafA, this.slabL)
    // a plain paper texture stands in until a page has been drawn
    const c = document.createElement('canvas')
    c.width = c.height = 4
    const g = c.getContext('2d')!
    g.fillStyle = '#f6f1e7'
    g.fillRect(0, 0, 4, 4)
    this.blank = new CanvasTexture(c)
    this.blank.colorSpace = SRGBColorSpace
    this.shadow = createShadowPlane()
    for (const m of [this.leafA, this.leafB, this.leafC]) {
      const mat = m.material as MeshStandardMaterial
      mat.map = this.blank
      this.uLeaf(m).uBackMap.value = this.blank
    }
  }

  // ------------------------------------------------------------------ lifecycle

  /** Put the pages into the book (it is still closed) and draw the first pages. */
  attach(spread: number, single: boolean) {
    this.spread = clamp(Math.round(spread), 0, this.spreads - 1)
    this.single = single
    this.focus = 'left'
    this.pan = this.targetPan()
    const book = this.desk.book
    book.add(this.slabR, this.leafB, this.leafC, this.leftGroup, this.shadow)
    this.desk.block.visible = false
    // the pastedowns show printed pages from now on: white base, lit like the leaves
    this.pastedownWas = [this.desk.pastedownFront, this.desk.pastedownBack].map((pd) => {
      const mat = pd.material as MeshStandardMaterial
      const was = { color: mat.color.clone(), emissive: mat.emissive.clone() }
      mat.color.set('#ffffff')
      mat.emissive.set('#ffffff')
      mat.emissiveIntensity = 0
      pd.visible = true
      return was
    })
    this.layout()
    void loadBookFonts(this.opts.fontBase).then(() => this.ensureTextures(true))
  }

  /** Take the pages out again and free every GPU resource the reader created. */
  detach() {
    if (this.disposed) return
    this.disposed = true
    const book = this.desk.book
    book.remove(this.slabR, this.leafB, this.leafC, this.leftGroup, this.shadow)
    this.desk.block.visible = true
    this.desk.front.rotation.y = 0
    this.desk.spine.visible = true
    ;[this.desk.pastedownFront, this.desk.pastedownBack].forEach((pd, i) => {
      const mat = pd.material as MeshStandardMaterial
      pd.visible = false
      mat.map = null
      mat.emissiveMap = null
      mat.emissiveIntensity = 1
      const was = this.pastedownWas[i]
      if (was) {
        mat.color.copy(was.color)
        mat.emissive.copy(was.emissive)
      }
      mat.needsUpdate = true
    })
    this.shadow.geometry.dispose()
    const sm = this.shadow.material as MeshBasicMaterial
    sm.alphaMap?.dispose()
    sm.dispose()
    this.leafA.geometry.dispose()
    for (const m of [this.leafA, this.leafB, this.leafC, this.slabR, this.slabL]) (m.material as MeshStandardMaterial).dispose()
    this.slabR.geometry.dispose()
    this.slabL.geometry.dispose()
    for (const p of this.textures.values()) p.tex.dispose()
    this.textures.clear()
    this.blank.dispose()
  }

  // ------------------------------------------------------------------ state

  get state(): ReaderState {
    const t = this.turn
    const busy = !!t && t.mode !== 'peek'
    // once a sheet has landed the new spread is the one being read, while it settles
    const landed = !!t && t.mode === 'anim' && t.clock === -2 && t.target === t.goal
    const spread = this.spread + (landed ? t!.dir : 0)
    const focus = landed && this.single ? (t!.focusAfter ?? (t!.dir === 1 ? 'left' : 'right')) : this.focus
    return {
      spread,
      spreads: this.spreads,
      page: spread * 2 + (focus === 'left' ? 1 : 2),
      pages: PAGE_COUNT,
      single: this.single,
      turning: busy && !landed,
      canNext: this.single ? !(spread === this.spreads - 1 && focus === 'right') : spread < this.spreads - 1,
      canPrev: this.single ? !(spread === 0 && focus === 'left') : spread > 0,
      description: describeSpread(spread),
    }
  }

  setSingle(single: boolean) {
    if (single === this.single) return
    this.single = single
    if (!single) this.focus = 'left'
    this.dirty = true
    this.opts.onChange?.()
  }

  /** 0 = closed, 1 = fully open. */
  setOpen(p: number) {
    this.open = clamp(p, 0, 1)
    this.dirty = true
  }

  /** Re-print the pages at another type scale (e.g. after rotating a tablet into single-page reading). */
  setTypeScale(ts: number) {
    if (Math.abs(ts - this.typeScale) < 0.01) return
    this.typeScale = ts
    for (const [p, e] of this.textures) {
      if (e.pending) continue
      e.tex.dispose()
      this.textures.delete(p)
    }
    this.changed()
  }

  /** A soft, even light on the paper while reading (keeps pages bright whatever the scene's sun does). */
  setFill(f: number) {
    if (Math.abs(f - this.fillLevel) < 1e-4) return
    this.fillLevel = f
    this.dirty = true
  }

  private uLeaf(m: Mesh): LeafUniforms {
    return (m.material as MeshStandardMaterial & { userData: { uniforms: LeafUniforms } }).userData.uniforms
  }

  private uSlab(m: Mesh): SlabUniforms {
    return (m.material as MeshStandardMaterial & { userData: { uniforms: SlabUniforms } }).userData.uniforms
  }

  // ------------------------------------------------------------------ textures

  private page(p: number): Texture {
    const e = this.textures.get(p)
    return e && e.ready ? e.tex : this.blank
  }

  /** Draw the current spread first, then its neighbours; free pages that are far away. */
  private ensureTextures(urgent = false) {
    const k = this.spread
    const wanted = [k * 2 + 1, k * 2 + 2]
    for (const s of [k + 1, k - 1]) if (s >= 0 && s < this.spreads) wanted.push(s * 2 + 1, s * 2 + 2)
    const keep = new Set(wanted)
    for (const [p, e] of this.textures) {
      if (!keep.has(p) && !e.pending) {
        e.tex.dispose()
        this.textures.delete(p)
      }
    }
    for (const p of wanted) {
      if (this.textures.has(p)) continue
      const cv = document.createElement('canvas')
      const tex = new CanvasTexture(cv)
      tex.colorSpace = SRGBColorSpace
      tex.anisotropy = Math.min(8, this.opts.renderer.capabilities.getMaxAnisotropy())
      const entry: PageTex = { tex, ready: false, pending: true }
      this.textures.set(p, entry)
      const first = p === wanted[0] || p === wanted[1]
      const scale = this.typeScale
      const run = () =>
        renderPage(p, this.size[0], this.size[1], cv, scale).then(() => {
          entry.pending = false
          if (this.disposed) return
          if (scale !== this.typeScale) {
            // printed for a layout that has since changed: print it again
            tex.dispose()
            if (this.textures.get(p) === entry) this.textures.delete(p)
            this.ensureTextures(true)
            return
          }
          tex.needsUpdate = true
          this.opts.renderer.initTexture(tex)
          // the pixels now live on the GPU; the canvas copy is not needed again
          cv.width = cv.height = 1
          entry.ready = true
          this.dirty = true
          this.opts.onChange?.()
        })
      // one page at a time, so a turn never waits behind a burst of drawing
      this.drawing = this.drawing.then(() => (urgent && first ? run() : new Promise<void>((res) => idle(() => run().then(res)))))
    }
  }

  // ------------------------------------------------------------------ navigation

  next() {
    this.goal = null
    if (this.turn && this.turn.mode !== 'peek') {
      if (this.turn.target === this.turn.goal) this.queued = 1
      return
    }
    if (this.single && this.focus === 'left') {
      this.focus = 'right'
      this.changed()
      return
    }
    if (this.spread >= this.spreads - 1) return
    this.startAnim(1)
  }

  prev() {
    this.goal = null
    if (this.turn && this.turn.mode !== 'peek') {
      if (this.turn.target === this.turn.goal) this.queued = -1
      return
    }
    if (this.single && this.focus === 'right') {
      this.focus = 'left'
      this.changed()
      return
    }
    if (this.spread <= 0) return
    this.startAnim(-1)
  }

  /** Jump to a spread (chapter list): the pages in between riffle past quickly. */
  goTo(spread: number) {
    const s = clamp(Math.round(spread), 0, this.spreads - 1)
    if (this.turn && this.turn.mode !== 'peek') return
    if (this.turn) this.turn = null
    if (s === this.spread) {
      if (this.single && this.focus !== 'left') {
        this.focus = 'left'
        this.changed()
      }
      return
    }
    if (this.reducedMotion) {
      this.spread = s
      this.focus = 'left'
      this.changed()
      return
    }
    this.goal = s
    this.startAnim(s > this.spread ? 1 : -1)
  }

  private changed() {
    this.dirty = true
    this.ensureTextures(true)
    this.opts.onChange?.()
  }

  private newTurn(dir: 1 | -1, mode: Turn['mode']): Turn {
    return {
      dir,
      mode,
      t: dir === 1 ? 0 : 1,
      v: 0,
      goal: dir === 1 ? 1 : 0,
      target: dir === 1 ? 1 : 0,
      bend: 0,
      twist: 0,
      twistTarget: 0,
      clock: 0,
      duration: 0.95,
      from: dir === 1 ? 0 : 1,
      grabU: BOOK.pageW,
      grabV: 0.18,
      wobble: 0,
      wobbleT: 0,
    }
  }

  private startAnim(dir: 1 | -1) {
    if (this.reducedMotion) {
      // no sweeping motion: the spread changes in place
      this.spread += dir
      if (this.single) this.focus = dir === 1 ? 'left' : 'right'
      this.changed()
      return
    }
    const t = this.turn && this.turn.mode === 'peek' && this.turn.dir === dir ? this.turn : this.newTurn(dir, 'anim')
    t.mode = 'anim'
    t.from = t.t
    t.clock = 0
    t.target = t.goal
    const riffle = this.goal !== null ? Math.abs(this.goal - this.spread) : 0
    t.duration = riffle > 1 ? 0.42 : riffle === 1 ? 0.7 : 0.95
    // a hand reaches for the lower corner, so the bottom of the sheet leads slightly
    t.twistTarget = -0.34 * dir
    if (this.single) t.focusAfter = this.goal !== null ? 'left' : dir === 1 ? 'left' : 'right'
    this.turn = t
    this.ensureTextures(true)
    this.opts.onChange?.()
  }

  private finishTurn(completed: boolean) {
    const t = this.turn!
    this.turn = null
    if (completed) {
      this.spread += t.dir
      if (this.single) this.focus = t.focusAfter ?? (t.dir === 1 ? 'left' : 'right')
    }
    this.changed()
    if (this.goal !== null) {
      if (completed && this.goal !== this.spread) {
        this.startAnim(this.goal > this.spread ? 1 : -1)
        return
      }
      this.goal = null
    }
    const q = this.queued
    this.queued = 0
    if (q === 1) this.next()
    else if (q === -1) this.prev()
  }

  // ------------------------------------------------------------------ input

  /** Pointer position on the book (book space), from a world-space ray. */
  pick(ray: Ray): { x: number; y: number } | null {
    this.inv.copy(this.desk.book.matrixWorld).invert()
    this.localRay.copy(ray).applyMatrix4(this.inv)
    if (!this.localRay.intersectPlane(this.plane, this.hit)) return null
    return { x: this.hit.x, y: this.hit.y }
  }

  private sideAt(x: number): 'left' | 'right' | null {
    if (x > 0 && x < BOOK.pageW + 0.01) return 'right'
    if (x < 0 && x > -BOOK.pageW - 0.01) return 'left'
    return null
  }

  /** Hover: the outer corners lift slightly to invite a turn (desktop only). */
  hover(p: { x: number; y: number } | null) {
    if (this.single || this.press || this.reducedMotion || this.open < 1) return
    let peek: { dir: 1 | -1; v: number } | null = null
    if (p && Math.abs(p.y) < BOOK.pageH / 2 + 0.006) {
      const vn = p.y / BOOK.pageH + 0.5
      const corner = vn > 0.8 || vn < 0.2
      if (corner && p.x > BOOK.pageW * 0.74 && p.x < BOOK.pageW + 0.012 && this.spread < this.spreads - 1) peek = { dir: 1, v: vn }
      if (corner && p.x < -BOOK.pageW * 0.74 && p.x > -BOOK.pageW - 0.012 && this.spread > 0) peek = { dir: -1, v: vn }
    }
    this.hoverPeek = peek
    if (peek && !this.turn) {
      const t = this.newTurn(peek.dir, 'peek')
      t.grabV = peek.v
      this.turn = t
      this.ensureTextures()
    }
    if (this.turn?.mode === 'peek') {
      const t = this.turn
      if (peek && peek.dir === t.dir) {
        t.target = t.dir === 1 ? 0.045 : 0.955
        t.grabV = peek.v
        t.twistTarget = 1.5 * (peek.v - 0.5) * t.dir
      } else t.target = t.dir === 1 ? 0 : 1
      this.dirty = true
    }
  }

  /** Cursor hint for the integration: grab over a page that can turn. */
  cursorAt(p: { x: number; y: number } | null): 'grab' | 'grabbing' | '' {
    if (this.press?.started) return 'grabbing'
    if (!p || Math.abs(p.y) > BOOK.pageH / 2) return ''
    const side = this.sideAt(p.x)
    if (side === 'right' && this.state.canNext) return 'grab'
    if (side === 'left' && this.state.canPrev) return 'grab'
    return ''
  }

  pointerDown(p: { x: number; y: number } | null, screenX: number, screenY: number): boolean {
    if (!p || this.open < 1 || Math.abs(p.y) > BOOK.pageH / 2 + 0.01) return false
    if (this.turn && this.turn.mode === 'anim') {
      // a sheet that has already landed can be let go of at once; one in flight cannot be caught
      if (this.turn.clock !== -2) return false
      this.queued = 0
      this.finishTurn(this.turn.target === this.turn.goal)
    }
    const side = this.sideAt(p.x)
    if (!side) return false
    this.press = { x: screenX, y: screenY, time: performance.now(), side, u: Math.abs(p.x), vn: clamp(p.y / BOOK.pageH + 0.5, 0, 1), started: false, swipe: false, dir: side === 'right' ? 1 : -1 }
    return true
  }

  pointerMove(p: { x: number; y: number } | null, screenX: number, screenY: number, pagePixels: number) {
    const pr = this.press
    if (!pr || !p) return
    const dx = screenX - pr.x
    const dy = screenY - pr.y
    if (!pr.started) {
      if (Math.hypot(dx, dy) < 6) return
      pr.started = true
      const dir: 1 | -1 = pr.side === 'right' ? 1 : -1
      // single-page: dragging away from the spine only moves between the two visible pages
      const towardSpine = pr.side === 'right' ? dx < 0 : dx > 0
      if (this.single && !towardSpine) {
        pr.swipe = true
        return
      }
      const can = dir === 1 ? this.spread < this.spreads - 1 : this.spread > 0
      if (!can || this.reducedMotion) {
        pr.swipe = true
        return
      }
      const t = this.turn && this.turn.mode === 'peek' && this.turn.dir === dir ? this.turn : this.newTurn(dir, 'drag')
      t.mode = 'drag'
      t.grabU = Math.max(BOOK.pageW * 0.45, pr.u)
      t.grabV = pr.vn
      t.target = t.goal
      this.turn = t
      this.ensureTextures(true)
      this.opts.onChange?.()
    }
    const t = this.turn
    if (!t || t.mode !== 'drag' || pr.swipe) return
    // where the grabbed point is now, as a turn angle
    let tt: number
    if (this.single) {
      const travel = (t.dir === 1 ? -dx : dx) / Math.max(1, pagePixels * 0.95)
      tt = clamp(travel, 0, 1)
      tt = t.dir === 1 ? tt : 1 - tt
    } else tt = Math.acos(clamp(p.x / t.grabU, -1, 1)) / PI
    t.from = tt
    const vn = clamp(p.y / BOOK.pageH + 0.5, -0.2, 1.2)
    t.twistTarget = clamp(1.3 * (t.grabV - 0.5) * t.dir + 1.4 * (vn - t.grabV) * t.dir, -0.9, 0.9)
    this.dirty = true
  }

  pointerUp(screenX: number, screenY: number): 'next' | 'prev' | null {
    const pr = this.press
    this.press = null
    if (!pr) return null
    const t = this.turn
    if (!pr.started) {
      // a click on the outer part of a page turns it
      const quick = performance.now() - pr.time < 450
      if (quick && pr.u > BOOK.pageW * 0.5) {
        if (pr.side === 'right') {
          this.next()
          return 'next'
        }
        this.prev()
        return 'prev'
      }
      return null
    }
    if (pr.swipe) {
      const dx = screenX - pr.x
      if (Math.abs(dx) > 40) {
        if (dx < 0) this.next()
        else this.prev()
        return dx < 0 ? 'next' : 'prev'
      }
      return null
    }
    if (!t || t.mode !== 'drag') return null
    // forgiving: a little over a third of the way (the sheet is well up by then), or any
    // flick onwards; let go earlier, or pull back, and it settles where it was
    const progress = t.dir === 1 ? t.t : 1 - t.t
    const speed = t.v * t.dir
    const complete = (progress > 0.38 && speed > -0.6) || (progress > 0.1 && speed > 0.8)
    t.mode = 'anim'
    t.target = complete ? t.goal : t.dir === 1 ? 0 : 1
    t.clock = -1 // spring
    if (complete && this.single) t.focusAfter = t.dir === 1 ? 'left' : 'right'
    void screenY
    this.opts.onChange?.()
    return complete ? (t.dir === 1 ? 'next' : 'prev') : null
  }

  /** Esc / Back during a turn: settle it quickly in whichever direction it is going. */
  settle() {
    const t = this.turn
    if (!t) return
    if (t.mode === 'peek' || t.mode === 'drag') {
      t.target = t.mode === 'peek' ? (t.dir === 1 ? 0 : 1) : t.target
      t.mode = 'anim'
      t.clock = -1
    }
    this.queued = 0
  }

  get busy() {
    return !!this.turn
  }

  /** Hold a turn at a fixed pose (development stills only). */
  debugPose(dir: 1 | -1, t: number, bend: number, twist: number) {
    const turn = this.newTurn(dir, 'peek')
    turn.t = t
    turn.bend = bend
    turn.twist = twist
    this.turn = turn
    this.ensureTextures(true)
    this.layout()
  }

  // ------------------------------------------------------------------ frame

  /** Advance the animation; returns true while anything is moving (keep rendering). */
  update(dt: number): boolean {
    let moving = false
    dt = Math.min(dt, 0.1)
    if (this.turn) {
      moving = true
      // small fixed steps keep the springs stable on slow frames
      const n = Math.max(1, Math.ceil(dt / (1 / 120)))
      for (let i = 0; i < n && this.turn; i++) this.step(dt / n)
    }
    const pan = this.targetPan()
    if (Math.abs(pan - this.pan) > 1e-5) {
      this.pan = this.reducedMotion ? pan : damp(this.pan, pan, 7, dt)
      if (Math.abs(pan - this.pan) < 1e-5) this.pan = pan
      moving = true
    }
    if (moving || this.dirty) {
      this.layout()
      this.dirty = false
      return true
    }
    return false
  }

  private step(dt: number) {
    const t = this.turn!
    const prev = t.t
    if (t.mode === 'drag') {
      t.t = damp(t.t, t.from, 30, dt)
      t.v = (t.t - prev) / dt
    } else if (t.mode === 'anim' && t.clock >= 0) {
      // a timed turn: lift, sweep, settle
      t.clock += dt
      const x = clamp(t.clock / t.duration, 0, 1)
      const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
      t.t = t.from + (t.target - t.from) * (0.12 * x + 0.88 * e)
      t.v = (t.t - prev) / dt
      if (x >= 1) this.land(t, 0.05)
    } else if (t.clock !== -2) {
      // a spring towards the target, after a release or for a corner peek
      const omega = t.mode === 'peek' ? 16 : 10.5
      const zeta = t.mode === 'peek' ? 0.95 : 0.82
      t.v += (omega * omega * (t.target - t.t) - 2 * zeta * omega * t.v) * dt
      t.t += t.v * dt
      if (t.mode === 'anim' && (t.t >= 1 || t.t <= 0)) this.land(t, Math.min(0.06, Math.abs(t.v) * 0.02))
      else t.t = clamp(t.t, 0, 1)
    }
    // the bend: a hand pulls the edge ahead; air holds it back as the sheet falls
    const motion = clamp(t.v, -4, 4)
    const hold = t.mode === 'drag' ? 0.55 * t.dir : 0
    const bendTarget = this.reducedMotion ? 0 : clamp(hold + 0.34 * motion, -1.2, 1.2)
    t.bend = damp(t.bend, bendTarget, 10, dt)
    t.twist = damp(t.twist, t.twistTarget, 8, dt)
    if (t.mode === 'anim') t.twistTarget *= Math.exp(-1.2 * dt)
    if (t.wobble > 0) {
      t.wobbleT += dt
      if (t.wobbleT > 0.45) t.wobble = 0
    }
    const settled = t.clock === -2 && t.wobble === 0 && Math.abs(t.bend) < 0.02
    if (t.mode === 'anim' && settled) this.finishTurn(t.target === t.goal)
    else if (t.mode === 'peek' && !this.hoverPeek && Math.abs(t.target - t.t) < 0.002 && Math.abs(t.v) < 0.05) {
      this.turn = null
      this.dirty = true
    }
  }

  /** The sheet comes to rest on a stack: it bounces once, very slightly. */
  private land(t: Turn, bounce: number) {
    t.t = t.target
    t.v = 0
    t.clock = -2
    // riffling past pages on the way to a chapter: no bounce, straight on to the next sheet
    const riffling = this.goal !== null && t.target === t.goal && this.goal !== this.spread + t.dir
    t.wobble = this.reducedMotion || riffling ? 0 : bounce
    t.wobbleT = 0
  }

  /** Book offset that centres the spread, or the page in view on a phone. */
  targetPan(): number {
    if (!this.single) return 0
    const t = this.turn
    // during a programmatic turn the view follows the sheet to the page it lands on
    const f = t && t.mode === 'anim' && t.target === t.goal && t.focusAfter ? t.focusAfter : this.focus
    return f === 'left' ? BOOK.pageW / 2 : -BOOK.pageW / 2
  }

  /** Assign sheets, textures and stack heights for the current state. */
  private layout() {
    const k = this.spread
    const L = this.leaves
    const T = this.leafT
    const EPS = 0.0004
    const turn = this.turn
    const openK = smooth(0, 1, this.open)
    // covers: the front board and everything on the left turn over together
    this.desk.front.rotation.y = -PI * this.open
    this.leftGroup.rotation.y = PI - PI * this.open
    this.desk.spine.visible = this.open < 0.08
    const setMap = (mesh: Mesh, p: number) => {
      const mat = mesh.material as MeshStandardMaterial
      const tex = this.page(p)
      if (mat.map !== tex) {
        mat.map = tex
        mat.emissiveMap = tex
        mat.needsUpdate = true
      }
      mat.emissiveIntensity = this.fillLevel
    }
    setMap(this.desk.pastedownFront, 1)
    setMap(this.desk.pastedownBack, PAGE_COUNT)

    const uA = this.uLeaf(this.leafA)
    const uB = this.uLeaf(this.leafB)
    const uC = this.uLeaf(this.leafC)
    for (const u of [uA, uB, uC]) {
      u.uOpen.value = openK
      u.uFill.value = this.fillLevel
    }
    ;(this.shadow.material as MeshBasicMaterial).opacity = 0.7 * openK
    this.shadow.visible = openK > 0.01
    const setMaps = (m: Mesh, front: number, back: number) => {
      ;(m.material as MeshStandardMaterial).map = this.page(front)
      this.uLeaf(m).uBackMap.value = this.page(back)
    }

    // leaves under each top sheet (fractional while a sheet is leaving or landing)
    let nR = L - k
    let nL = k
    let capR = Infinity
    let capL = Infinity
    let shadow: { e0: number; e1: number; str: number; soft: number } | null = null
    if (turn) {
      const tt = clamp(turn.t, 0, 1)
      const forward = turn.dir === 1
      const j = forward ? k + 1 : k
      setMaps(this.leafC, 2 * j, 2 * j + 1)
      const restR = (forward ? L - k : L - k + 1) * T
      const restL = (forward ? k + 1 : k) * T
      // a small bounce where the sheet lands
      const s = turn.wobbleT
      const b = turn.wobble > 0 ? turn.wobble * Math.exp(-7 * s) * Math.abs(Math.sin(15 * s)) : 0
      const shown = tt > 0.5 ? tt - b : tt + b
      uC.uT.value = shown
      uC.uRestR.value = restR
      uC.uRestL.value = restL
      uC.uBend.value = turn.bend
      uC.uTwist.value = turn.twist
      this.leafC.visible = true
      // the stack a sheet leaves sinks as it lifts; the one it lands on rises to meet it
      const lift = smooth(0, 0.14, forward ? shown : 1 - shown)
      const land = smooth(0.86, 1, forward ? shown : 1 - shown)
      if (forward) {
        nR = L - k - lift
        nL = k + land
      } else {
        nL = k - lift
        nR = L - k + land
      }
      // never level with the moving sheet, so the two never fight for the same depth
      capR = restR - EPS
      capL = restL - EPS
      // the sheet's silhouette on the pages below, for its cast shadow
      const edge = (vn: number) => {
        let best = 0
        for (let i = 2; i <= 8; i++) {
          const [x] = leafXZ((BOOK.pageW * i) / 8, vn, shown, turn.bend, turn.twist)
          if (Math.abs(x) > Math.abs(best)) best = x
        }
        return best
      }
      const height = Math.sin(PI * shown)
      shadow = { e0: edge(0), e1: edge(1), str: 0.38 * (1 - 0.5 * height), soft: 0.004 + 0.05 * height }
    } else this.leafC.visible = false

    const zR = Math.min(Math.max(0, nR) * T, capR)
    const zL = Math.min(Math.max(0, nL) * T, capL)
    // top sheets
    const rightLeaf = turn && turn.dir === 1 ? k + 2 : k + 1
    const leftLeaf = turn && turn.dir === -1 ? k - 1 : k
    this.leafB.visible = rightLeaf <= L
    if (this.leafB.visible) {
      setMaps(this.leafB, 2 * rightLeaf, 2 * rightLeaf + 1)
      uB.uT.value = 0
      uB.uBend.value = 0
      uB.uTwist.value = 0
      uB.uRestR.value = zR
    }
    this.leafA.visible = leftLeaf >= 1
    if (this.leafA.visible) {
      setMaps(this.leafA, 2 * leftLeaf, 2 * leftLeaf + 1)
      uA.uT.value = 1
      uA.uBend.value = 0
      uA.uTwist.value = 0
      uA.uRestL.value = zL
    }
    const sR = this.uSlab(this.slabR)
    const sL = this.uSlab(this.slabL)
    sR.uThick.value = zR
    sL.uThick.value = zL
    sR.uOpen.value = sL.uOpen.value = openK
    sR.uFill.value = sL.uFill.value = this.fillLevel
    this.slabR.visible = zR > 0.0003
    this.slabL.visible = zL > 0.0003
    for (const u of [uA, uB, sR, sL]) {
      if (shadow) {
        u.uShadowEdge.value.set(shadow.e0, shadow.e1)
        u.uShadowStr.value = shadow.str
        u.uShadowSoft.value = shadow.soft
      } else u.uShadowStr.value = 0
    }
    uC.uShadowStr.value = 0
  }
}

/** A soft ambient shadow beneath the open book, as if it rested just above a surface. */
function createShadowPlane(): Mesh {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, c.width, c.height)
  g.filter = 'blur(14px)'
  g.fillStyle = '#fff'
  // the book's footprint, inset by the blur; darker towards the foot of the pages
  const grad = g.createLinearGradient(0, 30, 0, 140)
  grad.addColorStop(0, 'rgba(255,255,255,0.55)')
  grad.addColorStop(1, '#fff')
  g.fillStyle = grad
  g.fillRect(40, 30, c.width - 80, c.height - 62)
  const tex = new CanvasTexture(c)
  const w = 2 * BOARD_W * 1.32
  const h = BOARD_H * 1.5
  const mat = new MeshBasicMaterial({ color: '#2a2219', alphaMap: tex, transparent: true, opacity: 0, depthWrite: false })
  const mesh = new Mesh(new PlaneGeometry(w, h), mat)
  mesh.name = 'book-shadow'
  mesh.position.set(0.004, -0.012, -BOOK.boardT - 0.006)
  mesh.renderOrder = -1
  mesh.visible = false
  return mesh
}

const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn, 30))
