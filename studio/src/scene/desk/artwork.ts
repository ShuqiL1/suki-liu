/**
 * Canvas artwork printed onto desk objects: the computer's interface, the
 * receipt roll, resume cover, book spines, floppy labels and sketch pages.
 * Drawn with the self-hosted fonts once they have loaded.
 */

const MONO = '"DM Mono", ui-monospace, Menlo, monospace'
const SANS = '"DM Sans", system-ui, sans-serif'
const SERIF = '"Instrument Serif", Georgia, serif'

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

/** The retro computer's display: the "Selected Work" system screen. */
export function drawScreen(c?: HTMLCanvasElement): HTMLCanvasElement {
  const [cv, g] = c ? [c, c.getContext('2d')!] : canvas(1024, 768)
  const W = cv.width
  const H = cv.height
  // phosphor-black glass with a faint vignette
  const bg = g.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, H * 0.85)
  bg.addColorStop(0, '#1d1d1a')
  bg.addColorStop(1, '#0d0d0c')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)

  const ink = '#efe8d6'
  const dim = 'rgba(239,232,214,0.45)'
  const orange = '#e0703a'
  const lime = '#c4e24c'
  g.fillStyle = ink
  g.textBaseline = 'alphabetic'

  // top bar
  g.font = `500 22px ${MONO}`
  g.fillText('SL—STUDIO OS', 56, 70)
  g.fillStyle = dim
  g.textAlign = 'right'
  g.fillText('16:42  ·  ALPINE MEADOW', W - 56, 70)
  g.textAlign = 'left'
  g.fillStyle = 'rgba(239,232,214,0.18)'
  g.fillRect(56, 90, W - 112, 2)

  // headline
  g.fillStyle = ink
  g.font = `400 112px ${SERIF}`
  g.fillText('Selected', 56, 236)
  g.font = `italic 400 112px ${SERIF}`
  g.fillText('Work', 470, 236)
  g.fillStyle = orange
  g.beginPath()
  g.arc(735, 158, 12, 0, Math.PI * 2)
  g.fill()

  // project list
  const projects = [
    ['01', 'MotorPlatform', 'B2B SaaS · Automotive'],
    ['02', 'DigiGuard', 'Digital safety'],
    ['03', 'EDI', 'Accessible guidance'],
    ['04', 'Resoil', 'Behaviour change'],
  ]
  let y = 330
  projects.forEach(([n, name, tag], i) => {
    g.fillStyle = 'rgba(239,232,214,0.14)'
    g.fillRect(56, y - 46, W - 112, 1.5)
    g.fillStyle = i === 0 ? orange : dim
    g.font = `500 22px ${MONO}`
    g.fillText(n, 56, y)
    g.fillStyle = ink
    g.font = `400 46px ${SANS}`
    g.fillText(name, 130, y + 4)
    g.fillStyle = dim
    g.font = `400 20px ${MONO}`
    g.textAlign = 'right'
    g.fillText(tag.toUpperCase(), W - 110, y)
    g.fillStyle = i === 0 ? lime : dim
    g.fillText('↗', W - 56, y)
    g.textAlign = 'left'
    y += 92
  })

  // footer
  g.fillStyle = dim
  g.font = `400 20px ${MONO}`
  g.fillText('▸ SELECT A PROJECT TO OPEN ITS CASE STUDY', 56, H - 52)
  g.fillStyle = lime
  g.fillRect(W - 80, H - 70, 24, 24)

  // scanlines + subtle phosphor bloom texture
  g.fillStyle = 'rgba(0,0,0,0.16)'
  for (let sy = 0; sy < H; sy += 3) g.fillRect(0, sy, W, 1)
  return cv
}

/** A receipt from the thermal printer — a nod to Receipt Todo. */
export function drawReceipt(): HTMLCanvasElement {
  const [cv, g] = canvas(256, 768)
  g.fillStyle = '#f6f3ec'
  g.fillRect(0, 0, 256, 768)
  g.fillStyle = '#2b2925'
  g.textAlign = 'center'
  g.font = `500 22px ${MONO}`
  g.fillText('RECEIPT TODO', 128, 52)
  g.font = `400 13px ${MONO}`
  g.fillText('INDIE PRODUCTS · NO. 0042', 128, 76)
  g.fillText('- - - - - - - - - - - - - -', 128, 100)
  g.textAlign = 'left'
  const items = ['[x] Receipt Todo v2.0', '[x] LifeLedger', '[x] Saltmere Garden', '[ ] Next experiment', '[ ] Water the meadow']
  g.font = `400 15px ${MONO}`
  items.forEach((t, i) => g.fillText(t, 26, 140 + i * 34))
  g.textAlign = 'center'
  g.fillText('- - - - - - - - - - - - - -', 128, 330)
  g.font = `500 17px ${MONO}`
  g.fillText('MADE WITH CARE', 128, 366)
  // barcode
  let x = 40
  while (x < 216) {
    const w = 1 + Math.floor(Math.random() * 4)
    g.fillRect(x, 392, w, 58)
    x += w + 1 + Math.floor(Math.random() * 3)
  }
  g.font = `400 12px ${MONO}`
  g.fillText('THANK YOU FOR VISITING', 128, 480)
  // thermal print fade towards the tear edge
  const fade = g.createLinearGradient(0, 520, 0, 768)
  fade.addColorStop(0, 'rgba(246,243,236,0)')
  fade.addColorStop(1, 'rgba(246,243,236,1)')
  g.fillStyle = fade
  g.fillRect(0, 500, 256, 268)
  return cv
}

export function drawResumeCover(): HTMLCanvasElement {
  const [cv, g] = canvas(768, 1024)
  g.fillStyle = '#f5f2ea'
  g.fillRect(0, 0, 768, 1024)
  g.fillStyle = '#2b2925'
  g.font = `400 21px ${MONO}`
  g.fillText('CURRICULUM VITAE — 2026', 64, 92)
  g.fillRect(64, 112, 640, 2)
  g.font = `400 120px ${SERIF}`
  g.fillText('Shuqi', 64, 300)
  g.font = `italic 400 120px ${SERIF}`
  g.fillText('Liu', 64, 410)
  g.font = `400 26px ${SANS}`
  g.fillStyle = '#55524c'
  g.fillText('Product Designer & Creative Developer', 64, 480)
  // body copy as fine grey rules
  g.fillStyle = 'rgba(43,41,37,0.28)'
  for (let i = 0; i < 16; i++) {
    const w = 380 + ((i * 97) % 260)
    g.fillRect(64, 580 + i * 22, w, 6)
  }
  g.fillStyle = '#d0632c'
  g.fillRect(64, 920, 46, 46)
  g.fillStyle = '#2b2925'
  g.font = `400 18px ${MONO}`
  g.fillText('SYDNEY, AUSTRALIA', 132, 950)
  return cv
}

export function drawSpine(title: string, bg: string, fg: string, w = 128, h = 1024, serif = false): HTMLCanvasElement {
  const [cv, g] = canvas(w, h)
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.save()
  g.translate(w / 2 + 10, h - 70)
  g.rotate(-Math.PI / 2)
  g.fillStyle = fg
  g.font = serif ? `400 54px ${SERIF}` : `500 34px ${SANS}`
  g.fillText(title, 0, 0)
  g.restore()
  g.fillStyle = fg
  g.globalAlpha = 0.85
  g.fillRect(w / 2 - 14, 40, 28, 4)
  return cv
}

export function drawCover(title: string, sub: string, bg: string, fg: string): HTMLCanvasElement {
  const [cv, g] = canvas(512, 720)
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 720)
  g.fillStyle = fg
  g.font = `400 66px ${SERIF}`
  g.fillText(title, 44, 140)
  g.font = `400 20px ${MONO}`
  g.fillText(sub, 46, 186)
  g.globalAlpha = 0.9
  g.beginPath()
  g.arc(380, 560, 70, 0, Math.PI * 2)
  g.lineWidth = 3
  g.strokeStyle = fg
  g.stroke()
  return cv
}

export function drawFloppyLabel(title: string, accent: string): HTMLCanvasElement {
  const [cv, g] = canvas(512, 256)
  g.fillStyle = '#f2eee4'
  g.fillRect(0, 0, 512, 256)
  g.fillStyle = accent
  g.fillRect(0, 0, 512, 40)
  g.fillStyle = '#2b2925'
  g.font = `500 44px ${SANS}`
  g.fillText(title, 26, 116)
  g.font = `400 22px ${MONO}`
  g.fillStyle = '#6b665d'
  g.fillText('CREATIVE LAB · 3.5" HD', 28, 168)
  g.strokeStyle = 'rgba(43,41,37,0.25)'
  for (let i = 0; i < 2; i++) {
    g.beginPath()
    g.moveTo(28, 200 + i * 26)
    g.lineTo(484, 200 + i * 26)
    g.stroke()
  }
  return cv
}

/** Loose sketch sheet: wireframes and a mountain study in graphite. */
export function drawSketch(): HTMLCanvasElement {
  const [cv, g] = canvas(768, 1024)
  g.fillStyle = '#f4f1e8'
  g.fillRect(0, 0, 768, 1024)
  g.strokeStyle = 'rgba(60,58,54,0.55)'
  g.lineWidth = 2
  // device wireframes
  for (let i = 0; i < 3; i++) {
    const x = 70 + i * 220
    g.strokeRect(x, 90, 170, 300)
    g.strokeRect(x + 14, 120, 142, 60)
    for (let k = 0; k < 5; k++) g.strokeRect(x + 14, 200 + k * 34, 142 - (k % 2) * 40, 18)
  }
  // arrows between screens
  g.beginPath()
  g.moveTo(245, 240)
  g.lineTo(285, 240)
  g.moveTo(465, 240)
  g.lineTo(505, 240)
  g.stroke()
  // mountain study
  g.lineWidth = 2.4
  g.beginPath()
  g.moveTo(60, 820)
  const peaks = [
    [160, 650],
    [240, 720],
    [330, 590],
    [420, 700],
    [520, 620],
    [610, 740],
    [700, 690],
  ]
  for (const [x, y] of peaks) g.lineTo(x, y)
  g.stroke()
  g.lineWidth = 1
  for (let i = 0; i < 60; i++) {
    const x = 120 + Math.random() * 520
    const y = 700 + Math.random() * 100
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + 18, y + 26)
    g.stroke()
  }
  g.font = `italic 400 40px ${SERIF}`
  g.fillStyle = 'rgba(50,48,44,0.8)'
  g.fillText('a studio in the middle of nowhere', 70, 920)
  return cv
}

export function drawNotebookCover(): HTMLCanvasElement {
  const [cv, g] = canvas(512, 720)
  g.fillStyle = '#d4682f'
  g.fillRect(0, 0, 512, 720)
  g.fillStyle = 'rgba(255,255,255,0.08)'
  for (let i = 0; i < 4000; i++) g.fillRect(Math.random() * 512, Math.random() * 720, 1, 1)
  g.fillStyle = '#f4efe4'
  g.fillRect(56, 80, 260, 84)
  g.fillStyle = '#2b2925'
  g.font = `400 40px ${SERIF}`
  g.fillText('Notes', 76, 134)
  g.font = `400 16px ${MONO}`
  g.fillText('ABOUT · 2026', 196, 132)
  return cv
}
