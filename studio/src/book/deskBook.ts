import { CanvasTexture, Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Texture } from 'three'
import { rbox } from '../scene/desk/geometry'
import type { MaterialLibrary } from '../scene/desk/materials'
import { fabricMaterial } from '../scene/desk/materials'
import { drawBackCover, drawFrontCover, drawSpine } from './cover'
import { BOARD_H, BOARD_W, BOOK, CLOSED_T, EDITION, HINGE_Z } from './spec'

/**
 * "Beyond the Screen" as a physical object: the closed book that stands in the row on the
 * desk. The reading experience takes this same object out of the row and adds its pages
 * (see book/engine), so the book on the desk and the book in the reader's hands are one.
 */
export interface DeskBook {
  /** Sits in the row; carries the lean. */
  slot: Group
  /** The book itself, in book space (see spec.ts). */
  book: Group
  /** Front board, pivoting about the binding line; rotation.y = -angle opens it. */
  front: Group
  /** Plain block shown while the book is closed; the engine swaps in real leaves. */
  block: Mesh
  spine: Mesh
  /** Front and back pastedowns (page 1 and the last page), textured by the engine. */
  pastedownFront: Mesh
  pastedownBack: Mesh
  materials: { cloth: MeshPhysicalMaterial; paperEdge: MeshStandardMaterial; pastedown: MeshStandardMaterial[] }
  /** Repaint the printed cloth once the fonts are available. */
  repaint: () => void
  /** Rest pose in the row (for the hover lift and the return). */
  rest: { y: number; lean: number }
}

/** Fine paper-edge lines across the thickness, fading out before they alias. */
export function paperEdgeMaterial(m?: MaterialLibrary): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ name: 'book-paper-edge', color: new Color(EDITION.paper).multiplyScalar(0.94), roughness: 0.9 })
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vEdgeZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdgeZ = position.z;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEdgeZ;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float pz = vEdgeZ / 0.00055;
        float fw = fwidth(pz);
        float line = 0.5 + 0.5 * sin(pz * 6.2831853);
        float wobble = fract(sin(floor(pz) * 91.7) * 4375.85);
        float k = (0.06 + 0.05 * wobble) * (1.0 - smoothstep(0.35, 0.9, fw));
        diffuseColor.rgb *= 1.0 - k * line;`,
      )
  }
  mat.customProgramCacheKey = () => 'book-paper-edge'
  void m
  return mat
}

function printed(m: MaterialLibrary, cv: HTMLCanvasElement): MeshPhysicalMaterial {
  const tex = new CanvasTexture(cv)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  const mat = fabricMaterial(m, '#ffffff')
  mat.name = 'book-printed-cloth'
  mat.map = tex
  mat.sheenColor = new Color(EDITION.linen).lerp(new Color('#ffffff'), 0.5)
  return mat
}

export function createDeskBook(m: MaterialLibrary): DeskBook {
  const { pageW, pageH, boardT, blockT, hinge } = BOOK
  const cloth = fabricMaterial(m, EDITION.linen)
  cloth.name = 'book-cloth'
  const paperEdge = paperEdgeMaterial(m)

  const book = new Group()
  book.name = 'beyond-the-screen'

  // back board, outside down
  const back = new Mesh(rbox(BOARD_W, BOARD_H, boardT, 0.0011, 2), cloth)
  back.position.set(BOARD_W / 2 - hinge, 0, -boardT / 2)
  const backMat = printed(m, drawBackCover())
  const backArt = new Mesh(new PlaneGeometry(BOARD_W - 0.0012, BOARD_H - 0.0012), backMat)
  backArt.position.set(BOARD_W / 2 - hinge, 0, -boardT - 0.00015)
  backArt.rotation.y = Math.PI

  // front board: a group whose origin is on the binding line
  const front = new Group()
  front.name = 'front-board'
  front.position.set(0, 0, HINGE_Z)
  const frontZ = blockT - HINGE_Z
  const frontBoard = new Mesh(rbox(BOARD_W, BOARD_H, boardT, 0.0011, 2), cloth)
  frontBoard.position.set(BOARD_W / 2 - hinge, 0, frontZ + boardT / 2)
  const coverMat = printed(m, drawFrontCover())
  const coverArt = new Mesh(new PlaneGeometry(BOARD_W - 0.0012, BOARD_H - 0.0012), coverMat)
  coverArt.name = 'cover-art'
  coverArt.position.set(BOARD_W / 2 - hinge, 0, frontZ + boardT + 0.00015)

  // pastedowns: the first and last pages, glued to the boards
  const pdGeo = new PlaneGeometry(pageW, pageH)
  pdGeo.translate(pageW / 2, 0, 0)
  const pdMat = () => new MeshStandardMaterial({ name: 'book-pastedown', color: EDITION.paper, roughness: 0.9 })
  // the front pastedown faces the block while closed (and the reader once the board turns
  // over), so its texture runs from the fore-edge to the hinge, like every left-hand page
  const pdFrontGeo = new PlaneGeometry(pageW, pageH).rotateY(Math.PI).translate(pageW / 2, 0, 0)
  const pastedownFront = new Mesh(pdFrontGeo, pdMat())
  pastedownFront.name = 'pastedown-front'
  pastedownFront.position.set(0.0006, 0, frontZ - 0.00012)
  const pastedownBack = new Mesh(pdGeo, pdMat())
  pastedownBack.name = 'pastedown-back'
  pastedownBack.position.set(0.0006, 0, 0.00012)
  front.add(frontBoard, coverArt, pastedownFront)

  // the closed block (the engine replaces it with leaves when the book opens)
  const block = new Mesh(rbox(pageW - 0.001, pageH, blockT - 0.0004, 0.0006, 1), paperEdge)
  block.name = 'book-block'
  block.position.set(pageW / 2 + 0.0008, 0, blockT / 2)

  // spine strip, facing away from the hinge
  const spineMat = printed(m, drawSpine())
  const spine = new Mesh(new PlaneGeometry(CLOSED_T + 0.0008, BOARD_H), spineMat)
  spine.name = 'spine'
  spine.rotation.y = -Math.PI / 2
  spine.position.set(-hinge - 0.0003, 0, blockT / 2)

  // the pastedowns are only seen with the book open (the reader shows them): no draw calls on the desk
  pastedownFront.visible = false
  pastedownBack.visible = false
  book.add(back, backArt, front, pastedownBack, block, spine)
  // Everything casts a shadow on the desk; only the spine and the page block take shadows.
  // The boards, covers and pastedowns are seen up close once the book is open, far from
  // where the desk's shadow map is sharp, so they are lit without it.
  book.traverse((o) => {
    const mesh = o as Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = mesh === spine || mesh === block
    }
  })

  // in the row: standing upright, spine to the visitor, leaning like the book it replaces
  const slot = new Group()
  slot.name = 'book-slot'
  slot.userData.keepSeparate = true
  // book x (spine → fore-edge) runs into the shelf (-z), its z (back → front) along +x
  book.rotation.y = Math.PI / 2
  // spine flush with the other books' spines (z = 0.085 in the row)
  book.position.set(-blockT / 2, BOARD_H / 2, 0.085 - hinge - 0.0003)
  slot.add(book)

  const repaint = () => {
    const remap = (mat: MeshPhysicalMaterial, cv: HTMLCanvasElement) => {
      const tex = mat.map as CanvasTexture
      tex.image = cv
      tex.needsUpdate = true
    }
    // the printed materials themselves: the meshes may be wearing the loader's clay
    remap(coverMat, drawFrontCover())
    remap(backMat, drawBackCover())
    remap(spineMat, drawSpine())
  }

  return {
    slot,
    book,
    front,
    block,
    spine,
    pastedownFront,
    pastedownBack,
    materials: { cloth, paperEdge, pastedown: [pastedownFront.material as MeshStandardMaterial, pastedownBack.material as MeshStandardMaterial] },
    repaint,
    rest: { y: 0, lean: -0.22 },
  }
}

/** Handles shared between the scene (which builds the desk) and the reading experience. */
export const bookLink = {
  desk: null as DeskBook | null,
  /** paper fibre normal map, for the pages */
  paperNormal: null as Texture | null,
}
