# Beyond the Screen: the book on the desk

The leaning ivory book at the end of the row on the desk is a real, openable book. Hover
over it and it lifts slightly, with a small "Beyond the Screen" label. Click it, or use
**Creative Lab** in the navigation, and it slides out of the row and turns to face you
while the camera comes closer. The cover then opens. Pages turn under the pointer, by
touch, with the arrow keys or with the controls. **Back**, **Esc** and the browser's
Back button all close the book and put it back in the row.

**Phase 2, first pass:** the book now uses the creative material already in the
portfolio (the "Beyond Design" section of the original site). Every reused file, what it
shows and where it went is listed in **`BOOK-ASSETS.md`**, with the material still
missing. Digital Daydreams has no material yet, so it is kept out of the book as a
draft.

## Changing the content (Phase 2)

All content lives in **one file**: `src/book/content.ts`. You never need to touch the
engine (`src/book/engine/`) to change what the book says or shows.

```ts
{
  id: 'chasing-snow',            // any unique id
  title: 'Chasing Snow',         // contents page, chapter menu, counter
  summary: 'Snowboarding.',
  left:  { template: 'heroImage', size: 0.9,
           images: [{ src: 'assets/book/snow-run.webp', aspect: 788 / 1400, alt: '…' }],
           caption: 'A still from a snowboarding clip.' },
  right: { template: 'contactSheet', kicker: 'Snowboarding', title: 'Chasing Snow', columns: 3,
           images: [ /* three frames, each with src, aspect and alt */ ] },
}
```

You can make these changes:

- **Replace an image:** put the file in `public/assets/book/` and give the image
  `src: 'assets/book/<file>.webp'`, its `aspect` (width ÷ height) and an `alt` text.
  With `aspect` set, templates lay the picture out at its own proportions instead of
  cropping it to a fixed slot. Once `src` is set, the placeholder fields are ignored. If a file fails to load, the labelled placeholder is drawn instead,
  so a missing file is obvious and never shows as a broken image. Use `focus: [x, y]`
  (0–1) to choose which part of a photograph stays in view when it is cropped.
- **Edit text:** change `title`, `kicker`, `text` (one string per paragraph) or
  `caption`. Long text wraps by itself. Keep within the lengths listed below so it fits
  the page.
- **Add, remove or reorder chapters:** add, delete or move entries in `spreads`. The
  contents page, chapter numbers, page numbers, chapter menu, counter ("01 / 08") and
  the number of turnable leaves all follow automatically. The block keeps the same
  thickness, so each leaf just gets thinner or thicker.
- **Give a chapter more than one spread:** add `continued: true` to the spreads that
  follow its first one. They share its number and title, and the contents lists the
  chapter once.
- **Hold a chapter back:** `draft: true` keeps it out of the book (and the contents)
  until its material exists. In the development lab, `?drafts` shows it.
- **Change a layout:** set `template` (see the table below). `variant: 1` switches
  `collage` and `editorial` to their second arrangement.
- **Hide a page number:** `noFolio: true`.

Every page needs a template. The first left page is printed on the inside of the front
cover, and the last right page on the inside of the back cover.

### Templates

| Template | Use | Fields |
| --- | --- | --- |
| `introduction` | Opening page | `kicker`, `title`, `text` (≤ 2 short paragraphs) |
| `contents` | Generated contents list | `title` |
| `fullBleed` | One photograph to the page edges | `images[0]` |
| `spreadImage` | One photograph across both pages; give both pages the same image | `images[0]`; either page may add `kicker`, `title`, `caption`; `tone: 'light'` for white type over a dark picture |
| `heroImage` | One picture at its own proportions, caption beneath | `images[0]`, `caption`, `size` (0–1), `align`, `notes[0]` (handwritten, under the caption) |
| `chapterHero` | Chapter opener: big number, title, image | `kicker`, `title`, `images[0]`, `caption`, `text`, `notes[0]` |
| `editorial` | Image and text; `variant: 1` puts the text first | `kicker`, `title`, `text` (≤ ~280 characters), `images[0]`, `caption` |
| `contactSheet` | A row or grid of frames (a film strip, a contact sheet) | `kicker`, `title`, `text`, `images`, `columns` (default 3), `highlight` (frame to circle in pencil), `caption` |
| `compare` | Render and wireframe side by side, plus three process images | `images[0..4]` (`label`s print under each), `caption` |
| `collage` | Asymmetric arrangement of 3–4 images | `images[0..3]`, `caption`, `variant` |
| `annotated` | Two or three small prints with handwritten notes; `title: ''` leaves the heading out | `kicker`, `title`, `images[0..2]`, `notes[0..2]` (≤ ~18 characters each), `caption` |
| `quiet` | Typography only, generous space | `kicker`, `title`, `text` (a line or two) |
| `closing` | Final page | `text` (one short line per entry) |

To add a new layout, write a function in `TEMPLATES` (`src/book/engine/pages.ts`) and add
its name to `TemplateName` in `content.ts`. Templates draw onto a page that is 1000 units
wide (about 1261 tall), so they work at any resolution.

### Recommended assets

Pages are printed into textures of **1218 × 1536 px** (812 × 1024 on low-power devices).
A photograph only needs to cover its slot at that size. Anything larger is downscaled and
only costs download time.

| Slot | Export at (px) | Aspect |
| --- | --- | --- |
| `fullBleed` page | 1240 × 1560 | 0.79 (portrait) |
| `spreadImage` (both pages) | 2480 × 1560 | 1.59 |
| `heroImage`, `chapterHero` main image | 1000–1240 on the long side | any; shown whole when `aspect` is set |
| `editorial` main image | 1000–1240 wide | any; cropped to the slot (use `focus`) |
| `collage` / `annotated` prints | 500–700 on the long side | any |
| `contactSheet` frames | 400 × 270 | 3:2 |
| `compare` render / wireframe | 600 × 730 | ≈ 0.82 |

- **Format:** WebP, quality 80–85, sRGB. Most files will be 80–350 KB.
- **Where:** `public/assets/book/`. These files are fetched only when their page is
  about to be shown (the current spread and its neighbours), never with the homepage.
- **Privacy:** check that every photograph is cleared for public use before it goes in
  this folder. Remove location and camera metadata (EXIF, which may include GPS
  coordinates) before committing. For example: `exiftool -all= file.webp`, or export
  without metadata.

### Video and interactive pieces (later)

The engine prints each page into a texture, so a page cannot hold live HTML. The planned
way to add video is a template that prints a poster frame with a ▶ mark. The page then
plays its clip in a small player laid over the book while that spread is open, or swaps
the page texture for a `VideoTexture` while it plays. Saltmere and other interactive work
can link out the same way. The `Digital Daydreams` spread already reserves space for this.

## How it works

| Part | File | Role |
| --- | --- | --- |
| Content | `src/book/content.ts` | The book: spreads, pages, templates, images, text |
| Templates | `src/book/engine/pages.ts`, `placeholders.ts` | Print a page spec onto a canvas |
| Engine | `src/book/engine/reader.ts` | Sheets, stacks, page textures, turning physics, pointer and keys |
| Page shaders | `src/book/engine/leafMaterial.ts`, `slab.ts` | The bending sheet (curl, twist, gutter curve, cast shadow) and the page block |
| The physical book | `src/book/deskBook.ts`, `cover.ts`, `spec.ts` | The book in the row: linen boards, printed cover and spine, dimensions |
| Transition | `src/book/BookStage.tsx` | Hover, camera flight, taking the book out, opening, the defocused backdrop, putting it back |
| Controls | `src/book/BookUI.tsx`, `controller.ts` | Back, previous/next, counter, chapter list, history (`#beyond-the-screen`), reading position |

- **One book, one renderer.** The book you click is the same 3D object you read. It is
  never swapped for an HTML overlay, so the hand-off has no seam.
- **Turning.** Each sheet is a mesh bent in the vertex shader. Its turn angle varies
  down the page (twist), and it curls along a circular arc (bend). Both follow the
  pointer while dragging. On release the sheet springs back or completes the turn, using
  a forgiving threshold and the release velocity. The front and back of a sheet show
  different textures, so the reverse side is never mirrored.
- **Only three sheets are real meshes:** the top sheet on each side and the one in the
  air. The rest of each side is a stack whose height follows your progress through the
  book.
- **Reading backdrop.** When the camera arrives, the scene is rendered once without the
  book and blurred. That picture replaces the desk and meadow, which are hidden.
  Ambient occlusion is switched off, and frames are drawn only while something moves.
  On closing, the live scene returns before the camera leaves.
- **Loading.** The engine (about 37 KB) is a separate chunk. It loads the first time
  the pointer rests on the book, or when the book is opened. Page textures are printed
  only for the current spread and its neighbours, and are freed when you move on. All
  textures, geometry and render targets are disposed when the book is put back.
- **Phones, and tablets held upright,** read one page at a time when a page in a
  spread would be narrower than about 400 px. Text is printed larger there, so it stays
  readable.
- **Reduced motion:** the flight is replaced by a short paper-coloured fade, and pages
  change without sweeping.

## Development lab

`npm run dev`, then open `/lab/book.html`. It shows the book on its own, for checking
content and turns, and is not part of the site build. Useful URL parameters:

- `?spread=3`: open at spread 4.
- `?single`: phone layout.
- `?ts=1.45`: phone-size type.
- `?t=0.4&bend=0.6&twist=-0.3`: hold a turn at that point.

In the console, `await lab.page(5)` returns page 5 as an image.
