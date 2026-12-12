/**
 * The contents of "Beyond the Screen".
 *
 * This file is the only one to edit to change the book: text, images, captions, the
 * order of chapters and the layout of each page. The engine (book/engine) turns whatever
 * is here into printed pages; it has no knowledge of any particular page.
 *
 * - The book is a list of spreads. Each spread has a left and a right page.
 * - The first left page is printed on the inside of the front cover and the last right
 *   page on the inside of the back cover; every page in between is a turnable leaf.
 * - Add a spread to add two pages; remove one to remove two. The block keeps its
 *   thickness, so the leaves simply get thinner or thicker.
 * - Each page names a `template` (see TEMPLATES in book/engine/pages.ts) and passes it
 *   text and images. `image: { src: 'assets/book/…' }` uses a real picture; a
 *   `placeholder` draws a clearly labelled stand-in until the picture exists.
 *
 * Everything below is temporary Phase 1 content: placeholders only, no real photographs,
 * places, dates or stories.
 */

export type PlaceholderKind =
  | 'landscape'
  | 'travel'
  | 'street'
  | 'render'
  | 'wireframe'
  | 'process'
  | 'ocean'
  | 'experiment'
  | 'cat'
  | 'snow'
  | 'mountain'
  | 'music'
  | 'violin'
  | 'guitar'

export interface ImageRef {
  /** Real image path (relative to the studio, e.g. 'assets/book/lens-01.webp'). */
  src?: string
  /** Drawn stand-in, used when there is no `src` (or while it loads). */
  placeholder?: PlaceholderKind
  /** What the placeholder will become, printed on it so it can't be mistaken for a photo. */
  label?: string
  /** Alternative text for screen readers. */
  alt?: string
  /** Crop focus for `src` images, 0..1 from the left / top (default centre). */
  focus?: [number, number]
}

export interface PageSpec {
  template: TemplateName
  kicker?: string
  title?: string
  text?: string[]
  caption?: string
  images?: ImageRef[]
  /** Short handwritten notes (annotated template). */
  notes?: string[]
  /** Layout variation within a template (e.g. collage arrangement). */
  variant?: number
  /** Hide the page number. */
  noFolio?: boolean
}

export type TemplateName =
  | 'introduction'
  | 'contents'
  | 'fullBleed'
  | 'contactSheet'
  | 'chapterHero'
  | 'compare'
  | 'editorial'
  | 'collage'
  | 'annotated'
  | 'heroImage'
  | 'spreadImage'
  | 'quiet'
  | 'closing'

export interface Spread {
  id: string
  /** Chapter number as printed ('01'…). */
  number: string
  /** Shown in the contents and the chapter menu. */
  title: string
  /** One line for the contents page and screen readers. */
  summary: string
  left: PageSpec
  right: PageSpec
}

export const BOOK_CONTENT: { title: string; subtitle: string; author: string; spreads: Spread[] } = {
  title: 'Beyond the Screen',
  subtitle: 'A collection of things I make, love and explore.',
  author: 'Shuqi Liu',
  spreads: [
    {
      id: 'introduction',
      number: '01',
      title: 'Introduction',
      summary: 'A short introduction and the contents.',
      left: {
        template: 'introduction',
        kicker: 'Introduction',
        title: 'Beyond the Screen',
        text: [
          'Beyond the interfaces and systems I design, I enjoy exploring different ways of creating, observing and experiencing the world.',
          'This is a small collection of things that inspire me, things I make for curiosity, and moments I want to remember.',
        ],
      },
      right: { template: 'contents', title: 'Contents' },
    },
    {
      id: 'through-my-lens',
      number: '02',
      title: 'Through My Lens',
      summary: 'Photography and travel.',
      left: { template: 'fullBleed', images: [{ placeholder: 'landscape', label: 'Landscape photograph · portrait crop' }] },
      right: {
        template: 'contactSheet',
        kicker: 'Photography & travel',
        title: 'Through My Lens',
        caption: 'Contact sheet: twelve frames, selection to come.',
        images: [
          { placeholder: 'landscape', label: 'Frame 01' },
          { placeholder: 'travel', label: 'Frame 02' },
          { placeholder: 'street', label: 'Frame 03' },
          { placeholder: 'landscape', label: 'Frame 04' },
          { placeholder: 'street', label: 'Frame 05' },
          { placeholder: 'travel', label: 'Frame 06' },
          { placeholder: 'travel', label: 'Frame 07' },
          { placeholder: 'landscape', label: 'Frame 08' },
          { placeholder: 'street', label: 'Frame 09' },
          { placeholder: 'landscape', label: 'Frame 10' },
          { placeholder: 'travel', label: 'Frame 11' },
          { placeholder: 'street', label: 'Frame 12' },
        ],
      },
    },
    {
      id: 'worlds-i-build',
      number: '03',
      title: 'Worlds I Build',
      summary: '3D modelling and rendering.',
      left: {
        template: 'chapterHero',
        kicker: '3D modelling & rendering',
        title: 'Worlds I Build',
        images: [{ placeholder: 'render', label: 'Final render' }],
        caption: 'Final render, to come.',
      },
      right: {
        template: 'compare',
        images: [
          { placeholder: 'render', label: 'Render' },
          { placeholder: 'wireframe', label: 'Wireframe' },
          { placeholder: 'process', label: 'Process 01' },
          { placeholder: 'process', label: 'Process 02' },
          { placeholder: 'process', label: 'Process 03' },
        ],
        caption: 'Render and wireframe of the same scene, with process studies.',
      },
    },
    {
      id: 'digital-daydreams',
      number: '04',
      title: 'Digital Daydreams',
      summary: 'Experimental digital experiences and creative development.',
      left: {
        template: 'editorial',
        kicker: 'Experiments & creative development',
        title: 'Digital Daydreams',
        text: ['Experimental digital experiences and creative development.', 'Space reserved for Saltmere and other personal interactive experiments.'],
        images: [{ placeholder: 'ocean', label: 'Reserved · Saltmere' }],
        caption: 'Saltmere, to come.',
      },
      right: {
        template: 'collage',
        variant: 0,
        images: [
          { placeholder: 'experiment', label: 'Experiment' },
          { placeholder: 'ocean', label: 'Experiment' },
          { placeholder: 'experiment', label: 'Experiment' },
          { placeholder: 'process', label: 'Sketch' },
        ],
        caption: 'Interactive experiments, to come.',
      },
    },
    {
      id: 'my-little-companion',
      number: '05',
      title: 'My Little Companion',
      summary: 'Photographs and stories about my cat.',
      left: {
        template: 'annotated',
        kicker: 'Photographs & stories',
        title: 'My Little Companion',
        images: [
          { placeholder: 'cat', label: 'Photograph' },
          { placeholder: 'cat', label: 'Photograph' },
          { placeholder: 'cat', label: 'Photograph' },
        ],
        notes: ['a note to come', 'story to come', 'caption here'],
      },
      right: { template: 'heroImage', images: [{ placeholder: 'cat', label: 'Portrait photograph' }], caption: 'Photograph to come.' },
    },
    {
      id: 'chasing-snow',
      number: '06',
      title: 'Chasing Snow',
      summary: 'Skiing, mountains and outdoor experiences.',
      left: { template: 'spreadImage', variant: 0, images: [{ placeholder: 'snow', label: 'Mountain photograph · across the spread' }] },
      right: {
        template: 'spreadImage',
        variant: 1,
        kicker: 'Skiing, mountains & outdoors',
        title: 'Chasing Snow',
        images: [{ placeholder: 'snow', label: 'Mountain photograph · across the spread' }],
      },
    },
    {
      id: 'between-the-notes',
      number: '07',
      title: 'Between the Notes',
      summary: 'Music, violin, guitar and other musical interests.',
      left: {
        template: 'editorial',
        variant: 1,
        kicker: 'Music',
        title: 'Between the Notes',
        text: ['Music, violin, guitar and other musical interests.'],
        images: [{ placeholder: 'violin', label: 'Violin photograph' }],
        caption: 'Photograph to come.',
      },
      right: {
        template: 'collage',
        variant: 1,
        images: [
          { placeholder: 'guitar', label: 'Guitar photograph' },
          { placeholder: 'music', label: 'Score or recording' },
          { placeholder: 'violin', label: 'Detail' },
        ],
        caption: 'Recordings and photographs, to come.',
      },
    },
    {
      id: 'to-be-continued',
      number: '08',
      title: 'To Be Continued',
      summary: 'Always curious. Always creating.',
      left: { template: 'quiet', title: 'To be continued' },
      right: { template: 'closing', text: ['Always curious.', 'Always creating.'], noFolio: true },
    },
  ],
}
