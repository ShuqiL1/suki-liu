import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Texture,
  Vector2,
} from 'three'
import { assets } from '../../loading/assets'
import { extendMaterial } from '../shaders/extend'

/**
 * The restrained desk palette from the brief: warm ivory plastic, brushed
 * aluminium, walnut, matte charcoal, translucent acrylic, muted orange and
 * small lime accents, paper and fabric. Maps are attached once loaded.
 */
export function createMaterials() {
  const ivory = new MeshPhysicalMaterial({
    name: 'ivory-plastic',
    color: new Color('#e8e1d2'),
    roughness: 0.46,
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
    sheen: 0.15,
    sheenRoughness: 0.6,
    sheenColor: new Color('#fff6e8'),
  })
  const ivoryDark = ivory.clone()
  ivoryDark.name = 'ivory-plastic-aged'
  ivoryDark.color = new Color('#d9d0bd')

  const charcoal = new MeshStandardMaterial({ name: 'matte-charcoal', color: new Color('#2b2b2c'), roughness: 0.72, metalness: 0.05 })
  const charcoalPlastic = new MeshPhysicalMaterial({
    name: 'charcoal-plastic',
    color: new Color('#303032'),
    roughness: 0.5,
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
  })
  const powderSteel = new MeshStandardMaterial({ name: 'powder-steel', color: new Color('#1f1f20'), roughness: 0.62, metalness: 0.35 })

  const aluminium = new MeshPhysicalMaterial({
    name: 'brushed-aluminium',
    color: new Color('#c8cacc'),
    metalness: 1,
    roughness: 0.34,
    anisotropy: 0.65,
    anisotropyRotation: 0,
  })
  const chrome = new MeshPhysicalMaterial({ name: 'chrome', color: new Color('#d6d8da'), metalness: 1, roughness: 0.1 })

  const walnut = new MeshPhysicalMaterial({
    name: 'walnut',
    color: new Color('#ffffff'),
    roughness: 1,
    clearcoat: 0.22,
    clearcoatRoughness: 0.38,
  })
  const walnutEdge = walnut.clone()
  walnutEdge.name = 'walnut-endgrain'

  const orange = new MeshPhysicalMaterial({
    name: 'muted-orange',
    color: new Color('#d0632c'),
    roughness: 0.42,
    clearcoat: 0.2,
    clearcoatRoughness: 0.35,
  })
  const lime = new MeshPhysicalMaterial({ name: 'lime', color: new Color('#b5cf3c'), roughness: 0.4, clearcoat: 0.25 })
  const limeGlow = new MeshStandardMaterial({
    name: 'lime-led',
    color: new Color('#c9f04a'),
    emissive: new Color('#b7ff3a'),
    emissiveIntensity: 2.2,
    roughness: 0.3,
  })

  // Acrylics are alpha-blended with strong clearcoat reflections rather than using
  // `transmission`: any visible transmissive material makes three.js re-render every
  // opaque object (including the whole meadow) into a refraction buffer each frame.
  const acrylic = new MeshPhysicalMaterial({
    name: 'clear-acrylic',
    color: new Color('#f3f6f4'),
    roughness: 0.1,
    metalness: 0,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    specularIntensity: 1,
  })
  const acrylicFrost = acrylic.clone()
  acrylicFrost.name = 'frosted-acrylic'
  acrylicFrost.roughness = 0.36
  acrylicFrost.opacity = 0.46
  acrylicFrost.clearcoatRoughness = 0.3
  acrylicFrost.color = new Color('#f6f4ee')

  const limeAcrylic = new MeshPhysicalMaterial({
    name: 'lime-acrylic',
    color: new Color('#cde65a'),
    roughness: 0.16,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    emissive: new Color('#5d7a12'),
    emissiveIntensity: 0.18,
  })

  const paper = new MeshPhysicalMaterial({
    name: 'paper',
    color: new Color('#f3efe5'),
    roughness: 0.92,
    sheen: 0.25,
    sheenRoughness: 0.8,
    sheenColor: new Color('#ffffff'),
    side: DoubleSide,
  })
  const ceramic = new MeshPhysicalMaterial({
    name: 'ceramic',
    color: new Color('#ece6da'),
    roughness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.15,
  })
  const rubber = new MeshStandardMaterial({ name: 'rubber', color: new Color('#19191a'), roughness: 0.88 })
  const cable = new MeshPhysicalMaterial({ name: 'cable', color: new Color('#ded8cb'), roughness: 0.55, clearcoat: 0.2 })
  const cableDark = new MeshPhysicalMaterial({ name: 'cable-dark', color: new Color('#222223'), roughness: 0.5, clearcoat: 0.2 })
  // the desktop's anodised body: soft silver, part diffuse so it doesn't mirror the meadow's green
  const silver = new MeshPhysicalMaterial({
    name: 'anodised-silver',
    color: new Color('#dcdddf'),
    metalness: 0.55,
    roughness: 0.36,
  })
  // the desktop's white glass front: bright, glossy, a touch warm so it sits in the afternoon light
  const bezelWhite = new MeshPhysicalMaterial({
    name: 'bezel-white',
    color: new Color('#f2f1ee'),
    roughness: 0.22,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  })
  const glass = new MeshPhysicalMaterial({
    name: 'screen-glass',
    color: new Color('#ffffff'),
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    depthWrite: false,
  })
  const leaf = new MeshPhysicalMaterial({
    name: 'leaf',
    color: new Color('#4c6d33'),
    roughness: 0.52,
    sheen: 0.3,
    sheenColor: new Color('#cfe8a2'),
    side: DoubleSide,
  })
  // leaves sway in the vertex shader, driven by the meadow's shared wind uniforms
  extendMaterial(leaf, {
    key: 'leaf-sway',
    wind: true,
    vertex: {
      begin_vertex: /* glsl */ `$CHUNK
        {
          float h = max(0.0, transformed.y - 0.07);
          float ph = atan(transformed.z, transformed.x) * 3.0 + transformed.y * 25.0;
          float k = pow(h, 1.3) * (1.0 + uGustAmp * 2.5);
          transformed.x += (sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 2.3 + ph * 1.7) * 0.4) * 0.09 * k;
          transformed.z += cos(uTime * 1.3 + ph * 0.6) * 0.06 * k;
        }`,
    },
  })
  const terracotta = new MeshStandardMaterial({ name: 'terracotta', color: new Color('#b06a49'), roughness: 0.92 })
  const soil = new MeshStandardMaterial({ name: 'soil', color: new Color('#3a2d22'), roughness: 1 })
  const disc = new MeshPhysicalMaterial({
    name: 'compact-disc',
    color: new Color('#e9eaee'),
    metalness: 1,
    roughness: 0.12,
    iridescence: 1,
    iridescenceIOR: 1.6,
  })
  disc.iridescenceThicknessMinimum = 240
  disc.iridescenceThicknessMaximum = 680
  const varnish = new MeshPhysicalMaterial({
    name: 'violin-varnish',
    color: new Color('#8d3f17'),
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  })
  const ebony = new MeshPhysicalMaterial({ name: 'ebony', color: new Color('#171412'), roughness: 0.35, clearcoat: 0.4 })
  const graphite = new MeshStandardMaterial({ name: 'graphite', color: new Color('#3a3a3a'), roughness: 0.4, metalness: 0.4 })
  const wood = new MeshStandardMaterial({ name: 'pencil-wood', color: new Color('#d8b98d'), roughness: 0.7 })
  const cork = new MeshStandardMaterial({ name: 'cork', color: new Color('#b48a5e'), roughness: 0.95 })
  const felt = new MeshPhysicalMaterial({ name: 'felt', color: new Color('#3d3f3a'), roughness: 1, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new Color('#8a8a80') })
  const seat = new MeshPhysicalMaterial({ name: 'lacquered-seat', color: new Color('#1d2420'), roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.2 })
  const lampInner = new MeshStandardMaterial({
    name: 'lamp-inner',
    color: new Color('#fff3df'),
    emissive: new Color('#ffd49a'),
    emissiveIntensity: 0,
    roughness: 0.6,
    side: DoubleSide,
  })
  const bulb = new MeshStandardMaterial({ name: 'bulb', color: new Color('#fffaf0'), emissive: new Color('#ffdcaa'), emissiveIntensity: 0, roughness: 0.2 })

  const lib = {
    ivory,
    ivoryDark,
    charcoal,
    charcoalPlastic,
    powderSteel,
    aluminium,
    chrome,
    walnut,
    walnutEdge,
    orange,
    lime,
    limeGlow,
    acrylic,
    acrylicFrost,
    limeAcrylic,
    paper,
    ceramic,
    rubber,
    cable,
    cableDark,
    glass,
    bezelWhite,
    silver,
    leaf,
    terracotta,
    soil,
    disc,
    varnish,
    ebony,
    graphite,
    wood,
    cork,
    felt,
    seat,
    lampInner,
    bulb,
  }
  return lib
}

export type MaterialLibrary = ReturnType<typeof createMaterials>

/** Materials created by object builders that need maps once textures arrive. */
const lateBinders: Array<() => void> = []

function tiled(tex: Texture | undefined, repeat: number, repeatY = repeat): Texture | null {
  if (!tex) return null
  const t = tex.clone()
  t.repeat.set(repeat, repeatY)
  t.needsUpdate = true
  return t
}

/** Attach the streamed texture maps once the preloader has them. */
export function applyTextureMaps(m: MaterialLibrary): void {
  const t = assets.textures
  m.walnut.map = t.walnutAlbedo ?? null
  m.walnut.roughnessMap = t.walnutRough ?? null
  m.walnut.normalMap = t.walnutNormal ?? null
  m.walnut.normalScale = new Vector2(0.55, 0.55)
  m.walnutEdge.map = tiled(t.walnutAlbedo, 0.15, 2.5)
  m.walnutEdge.normalMap = tiled(t.walnutNormal, 0.15, 2.5)
  m.walnutEdge.roughnessMap = tiled(t.walnutRough, 0.15, 2.5)

  const plasticN = tiled(t.plasticNormal, 6)
  const smudge = tiled(t.smudge, 2)
  for (const mat of [m.ivory, m.ivoryDark, m.orange, m.lime, m.charcoalPlastic, m.ceramic]) {
    mat.normalMap = plasticN
    mat.normalScale = new Vector2(0.12, 0.12)
    mat.roughnessMap = smudge
  }
  m.charcoal.normalMap = plasticN
  m.charcoal.normalScale = new Vector2(0.25, 0.25)
  m.powderSteel.normalMap = plasticN
  m.powderSteel.normalScale = new Vector2(0.3, 0.3)

  m.aluminium.roughnessMap = tiled(t.brushedRough, 3)
  m.aluminium.normalMap = tiled(t.brushedNormal, 3)
  m.aluminium.normalScale = new Vector2(0.2, 0.2)
  m.chrome.roughnessMap = smudge

  m.paper.map = tiled(t.paperAlbedo, 2)
  m.paper.normalMap = tiled(t.paperNormal, 2)
  m.paper.normalScale = new Vector2(0.35, 0.35)
  m.glass.roughnessMap = smudge
  m.acrylic.roughnessMap = smudge
  m.felt.normalMap = tiled(t.fabricNormal, 10)
  m.felt.normalScale = new Vector2(0.6, 0.6)

  for (const bind of lateBinders) bind()
  for (const mat of Object.values(m)) mat.needsUpdate = true
}

/** A paper material carrying printed artwork (canvas), sharing the fibre maps. */
export function printedMaterial(m: MaterialLibrary, canvas: HTMLCanvasElement, opts: { roughness?: number; emissive?: number } = {}) {
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  const mat = new MeshPhysicalMaterial({
    name: 'printed',
    map: tex,
    roughness: opts.roughness ?? 0.9,
    normalScale: new Vector2(0.3, 0.3),
    sheen: 0.2,
    sheenRoughness: 0.8,
  })
  lateBinders.push(() => {
    mat.normalMap = m.paper.normalMap
    mat.needsUpdate = true
  })
  if (opts.emissive) {
    mat.emissiveMap = tex
    mat.emissive = new Color('#ffffff')
    mat.emissiveIntensity = opts.emissive
  }
  return mat
}

export function fabricMaterial(m: MaterialLibrary, color: string) {
  const mat = new MeshPhysicalMaterial({
    name: 'book-cloth',
    color: new Color(color),
    roughness: 0.85,
    sheen: 0.6,
    sheenRoughness: 0.6,
    sheenColor: new Color(color).lerp(new Color('#ffffff'), 0.4),
    normalScale: new Vector2(0.45, 0.45),
  })
  lateBinders.push(() => {
    mat.normalMap = m.felt.normalMap
    mat.needsUpdate = true
  })
  return mat
}
