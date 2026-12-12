/**
 * Physical dimensions of "Beyond the Screen", in metres, shared by the closed book on the
 * desk and the reading book, so the two are the same object.
 *
 * Book space: the spine hinge is the y axis (x = 0), pages extend to +x when they lie on
 * the right, y is up the page (centred), z is out of the book towards the reader; z = 0 is
 * the inner surface of the back board.
 */
export const BOOK = {
  pageW: 0.176,
  pageH: 0.222,
  /** board thickness */
  boardT: 0.0026,
  /** boards overhang the pages at the head, tail and fore-edge */
  overhang: 0.0035,
  /** boards start this far behind the hinge line */
  hinge: 0.0022,
  /** text block thickness (all leaves) */
  blockT: 0.019,
  /** sheets between the covers; each carries two pages */
  leaves: 7,
  /** gutter: distance over which a page rises out of the binding */
  gutter: 0.034,
}

export const BOARD_W = BOOK.pageW + BOOK.overhang + BOOK.hinge
export const BOARD_H = BOOK.pageH + 2 * BOOK.overhang
/** Thickness of one leaf in the stack (visual, not the paper's real caliper). */
export const LEAF_T = BOOK.blockT / BOOK.leaves
/** Height of the binding line: every leaf and both covers turn about it. */
export const HINGE_Z = BOOK.blockT / 2
export const CLOSED_T = BOOK.blockT + 2 * BOOK.boardT

/** Page texture size for a quality tier (aspect = page aspect). */
export function pageTextureSize(tier: 'low' | 'medium' | 'high'): [number, number] {
  const h = tier === 'low' ? 1024 : 1536
  return [Math.round((h * BOOK.pageW) / BOOK.pageH), h]
}

/** Colours of the edition: oatmeal linen, warm off-white paper, soft charcoal ink. */
export const EDITION = {
  linen: '#e6dece',
  linenDeep: '#d8cdb8',
  paper: '#f6f1e7',
  ink: '#2c2925',
  inkSoft: '#6d665c',
}
