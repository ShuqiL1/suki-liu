/**
 * The reading engine, loaded on demand (the first time the pointer rests on the book, or
 * when it is opened): page templates, the bending sheets and the turning physics.
 */
export { Reader, type ReaderState } from './reader'
export { loadBookFonts, describeSpread, PAGE_COUNT } from './pages'
