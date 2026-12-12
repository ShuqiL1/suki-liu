# Studio: immersive homepage (portfolio v2)

*A Creative Studio in the Middle of Nowhere.* A real-time 3D workspace stands
in an alpine meadow under snow-covered peaks. This folder holds the new homepage.
It is a self-contained Vite + React + TypeScript app. The live site at the
repo root (`index.html`, `home-*.js/css`, `suki_portfolio_assets/`) is untouched.

**Status: Phase 1 (core visual experience).** This phase covers the meadow and mountains, the
workspace and its materials, lighting, grass and wind, the ASCII loader, the
ASCII-to-3D transition and the camera flight. Object interactions, the
case-study integration and the mobile and fallback polish are Phases 2 and 3.

## Run it

```bash
cd studio
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs studio/dist with relative URLs
npm run preview    # serves the production build
```

## The opening sequence

1. **ASCII loading (0–100%).** The real desk geometry is rendered in clay and turned
   into monospaced glyphs (`. : - = + * # % @`) by a luminance post-process
   (`src/scene/fx/IntroEffect.ts`). It also draws stroke glyphs (`- / | \`)
   along silhouettes and creases. A separate depth pass of the workspace
   tells desk pixels from meadow pixels. Objects are revealed bottom-up as
   real progress crosses their thresholds (`src/scene/desk/Desk.tsx`):
   - 0–20%: the desk frame appears as a faint outline.
   - 20–45%: the riser, monitor and chair.
   - 45–75%: the keyboard, books, lamp, printer, notebook, media and accessories.
   - 75–100%: the full glyph ramp, which shows shading and depth.
2. **ASCII to 3D.** The camera and geometry stay the same. The glyphs pick up the
   scene's colour, then each cell resolves into a colour block and then the
   textured, lit image. The paper haze then clears outward from the desk,
   revealing the grass, the forest, the mountains and the sky.
3. **Camera flight.** GSAP drives one eased parameter. The camera moves through
   the scene from the elevated 45° three-quarter view to the seated front
   view. Distance changes in log space and height settles late.

There is a **Skip intro** button, and Esc does the same. After one viewing, the
session goes straight to the seated view with a short dissolve
(`sessionStorage: studio.introSeen`). `prefers-reduced-motion` also skips the
flight.

### How progress is measured

`src/loading/assets.ts` streams every critical file with `fetch` and counts
bytes as they arrive. The total comes from a build-time size manifest
(`virtual:asset-sizes`), so it works without `Content-Length`. The terrain
build runs in a Web Worker and counts as a weighted task. The displayed
percentage eases toward the real one but never runs ahead of it. Over a fast
connection the ASCII stage still takes about 3.4 s to play out, so the sequence
can be read. Over a slow connection it follows the real bytes.

## The computer and the work gallery

Clicking the desktop (or **Work** in the navigation) flies the camera into its screen
and hands over to a native HTML gallery: the four case studies as identical browser-style
windows (16:10 covers, framed per project without distortion) in two staggered columns
(one column under 760 px), over a slowly moving halftone ocean.
**← Back**, Escape or the browser's Back button reverses the trip.

- **One layout, two renderings.** `gallery/layout.ts` places every window; the HTML page
  and the monitor's canvas picture (`gallery/screen.ts`) both read it, so the screen shows
  exactly what the page will show, for this viewport and scroll position.
- **Exact hand-off.** The camera ends at the distance where the 16:9 display just covers
  the viewport. Near the end, `fx/ScreenComposite.ts` blends the display region to its raw
  texture (no tone mapping, grade, vignette or grain), so the last 3D frame matches the
  page; the page then fades in over it. The hand-off picture is drawn at the scene's pixel
  density so its halftone dots land texel-for-pixel. Measured difference at the swap:
  about 4/255 mean, 88% of pixels within 8 levels (the rest is sub-pixel dot edges).
- **3D pauses** while the gallery is open (frameloop `never`, canvas hidden) and resumes,
  parked at the screen, before the page fades out on the way back.
- **Ocean.** `gallery/ocean.ts`: warped diagonal swells and a gentle ripple, every time
  term a whole number of cycles per 240 s loop, drawn as a halftone — dots on a diagonal
  grid, 16 sizes, the field sampled every 16 px and interpolated per dot. Each dot sprite
  carries its own paper-coloured diamond cell, so one draw repaints a dot; only dots whose
  size changed are repainted (about 2% per update), at most 8 times a second.
- **History.** Entering adds `#work`; a case-study link opens
  `../index.html?from=studio#<case>`; the main site's hook opens that case study and its
  *Back to work* button returns here, where `#work` restores the gallery at the same
  scroll position while the scene loads behind it.
- **Reduced motion:** no camera flight; the gallery crossfades in and out, the ocean holds still.

## The book: Beyond the Screen

The leaning ivory book at the end of the row on the desk (or **Creative Lab** in the
navigation) opens a personal creative archive. The book slides out of the row, turns to
face the visitor and opens. Its pages bend and turn under the pointer, by touch or with
the keys. **Back**, Escape or the browser's Back button closes it and puts it back.
See **`BOOK.md`** for how it works and how to change its content (a single file,
`src/book/content.ts`), plus recommended image sizes.

## The resume: the paper stack

The loose papers left of the keyboard are the resume. The top sheet is page 1 of the PDF; the
sketch sheet that was already there lies under it. Hovering lifts the top sheet a few
millimetres and shows **Resume**; a click (or **Resume** in the navigation) picks it up. The
camera comes over to the stack, the sheet lifts by its near edge and turns to face the camera,
and comes forward until it covers exactly the rectangle where the reader will show page 1, as
the desk defocuses (about 2.2 s). The reader then fades in over it. **← Back**, Escape or the
browser's Back button plays the same journey backwards and puts the sheet back on the stack.

- **The document is the PDF.** `tools/build_resume.py` (PyMuPDF, build time only) turns
  `../suki_portfolio_assets/suki-resume-2026.pdf` into one vector SVG per page (the PDF's own
  glyph outlines, sharp at any zoom), `resume.json` (page sizes and the PDF's text, line by
  line) and a small page-1 picture for the desk sheet. The reader lays the PDF text invisibly
  over the artwork, so it can be selected, copied and found with Ctrl+F. No PDF library
  ships to the browser. **Download PDF** links the original file itself.
- **Seamless hand-off.** `resume/doc.ts` `readerLayout()` decides where the reader puts page 1;
  `ResumeStage` poses the camera and the sheet from the same numbers, and brightens the sheet
  (emissive fill, measured through AgX) so it arrives at the reader's paper tone. On the way
  back the sheet starts from wherever page 1 is on screen (scrolled or zoomed).
- **While reading** the canvas renders only on demand: the blurred desk is one still picture
  (`scene/backdrop.ts`, shared with the book).
- **Regenerate** after replacing the PDF:
  `pip install pymupdf && python3 tools/build_resume.py` (writes `public/assets/resume/`).

## Contact

**Contact** in the navigation opens a frosted-glass panel over the live scene (CSS
`backdrop-filter`, an opaque fallback where unsupported). The camera holds still. Close
button, Escape, a click outside or the browser's Back button closes it and gives focus back
to **Contact**. The details are the original site's (`index.html`, "Get in touch").

## One interaction model

`state/experience.ts` names the experiences (home, work, resume, archive, contact; only one
at a time) and `homeIsIdle()` is the single guard every trigger checks. Each object and its
navigation item call the **same** function: computer and **Work** → `requestEnter`, paper
stack and **Resume** → `requestResume`, book and **Creative Lab** → `requestOpen`, **Contact**
→ `requestContact`. `state/router.ts` gives each its address (`#work`, `#resume`,
`#beyond-the-screen`, `#contact`): opening pushes one entry, closing from the interface steps
back once (a second Back/Escape during the journey is ignored), the browser's Back closes
what is open, Forward re-opens it, and a link with the hash opens it on arrival. A request
made while another experience is still closing is not queued; the address is followed once
the homepage is at rest.

## Lighting looks (under evaluation)

`src/scene/look.ts` holds the homepage lighting as one set of numbers: sun (elevation, azimuth,
colour, strength), sky fill (HDRI + hemisphere), cloud shadows, haze, grade and grass response.
`original` is the lighting before the refinement; **A** natural afternoon, **B** editorial
sunlight, **C** cinematic late afternoon are the variations. Choose with `?light=a|b|c|original`
(`?looks` adds a small switcher); the build default is `VITE_LOOK` (unset = `original`).

- **Cloud shadows** are one world-space mask (`sunlightGLSL` in `shaders/common.ts`) applied to the
  sun's light in every environment material (terrain, grass, flowers, trees), evaluated per
  vertex: large slow patches across the valley, medium ones on the meadow, a sunlit clearing the
  desk always stands in, a swathe of sun reaching back from it (widening with distance, because
  from the visitor's seat the grass "around" the desk is 8-40 m behind it), and a cloud edge over
  the near foreground. It drifts with the wind at 0.12 m/s; the desk is never shaded.
- The distant terrain's baked shadows follow the look's sun (passed to the terrain worker).
- The bloom threshold follows the sun's strength, so sunlit chrome doesn't glow.

## Structure

```
src/
  config.ts               quality tiers, sun, palette, desk dimensions
  state/store.ts          tiny external store (phase, progress, flags)
  loading/assets.ts       byte-accurate preloader + asset cache
  scene/
    Experience.tsx        scene graph
    IntroDirector.tsx     phases, GSAP timeline, camera poses, desk depth mask
    Lighting.tsx          sun + shadows, sky fill, gusts, slow light changes
    shaders/              shared wind field, aerial perspective, material patching
    env/                  sky, terrain (+worker), conifer impostors, grass, flowers, birds, pollen
    DesktopHotspot.tsx    hover / click target on the computer
    desk/                 materials, geometry helpers, artwork, objects, reveal rig
    fx/                   post stack (N8AO, bloom, AgX, grade, SMAA) + intro effect + screen composite
  gallery/                projects, shared layout, ASCII ocean, monitor picture, HTML gallery, controller
  book/                   Beyond the Screen: content.ts (the book), engine/ (pages, turning; lazy chunk),
                          the desk book, transition (BookStage), controls (BookUI) — see BOOK.md
  resume/                 the paper stack: controller, doc (data + layout), ResumeStage (3D), ResumeViewer (reader)
  contact/                the frosted-glass panel and its controller
  state/                  store, experience model (one at a time), router (history), frames (wake the canvas)
  ui/Overlay.tsx          loader text, skip, identity, navigation, hover cue
tools/generate_textures.py  procedural PBR maps
tools/build_resume.py       resume PDF → vector pages + text layer + desk thumbnail
```

## Quality tiers and performance

`detectQuality()` picks a tier. Touch screens and small screens get `low`.
Mobile and software GPUs also get `low`. Integrated Intel graphics get
`medium`, and everything else gets `high`. The tier sets grass counts (three
LOD rings), tree count, terrain resolution, shadow map size, AO and bloom.
The pixel ratio starts at the tier's comfortable value, so the opening sequence
never pays for a canvas resize. Once the scene is at rest, `AdaptiveResolution`
reads frame times and steps it up (to the old ceiling) or down, with hysteresis so
it never flip-flops. See `PERFORMANCE.md` for the render architecture, budgets
and the before/after measurements.

URL overrides for testing:

| Param | Effect |
| --- | --- |
| `?quality=low\|medium\|high` | force a tier |
| `?dpr=1` | force the pixel ratio |
| `?skipintro` | behave as if the intro was already seen |
| `?debug=scene` | jump to the finished scene (`&cam=overview` keeps the loading camera) |
| `?debug=ascii&p=0.45` | freeze the loader at a given progress |
| `?debug=transition&t=2.4` | freeze the opening timeline at t seconds |
| `&cam=close` / `&cam=sky` | debug camera on the workspace / the sky (with `debug=scene`) |
| `?birdt=22.75` | pin the bird flyover clock (22.75 puts the bird shadows on the desk) |
| `?nolag` | follow wall-clock time even on very slow (software GL) machines, for automated checks |
| `?freeze=20` | pin wind, gusts and cloud drift at t seconds, for like-for-like screenshots |
| `?perf` | frame-time / draw-call HUD; `window.__perf.report()` returns the full report |
| `Shift+P` | toggle the same HUD where the URL can't be edited (e.g. the Claude preview); replays the full intro |
| `?perf&profile` | adds per-pass GPU timing (inserts `gl.finish`, so only for diagnosis) |
| `?debug=scene&zoom=0.6` | freeze the camera part-way into the screen (0 = desk, 1 = screen fills the view) |
| `?light=a\|b\|c\|original` | lighting look (`&looks` shows the comparison switcher) |
| `#work` | open straight into the gallery (what Back from a case study does) |
| `#resume` / `#beyond-the-screen` / `#contact` | open the resume, the book or the contact panel once the scene is at rest |

## Deploying to GitHub Pages (later, after testing)

The build uses `base: './'`, so it works at any path. Nothing is published
yet. Two safe options:

- **Preview path.** Copy `studio/dist` into a `studio/` folder on the Pages branch.
  The live homepage stays as it is, and the new one is served at
  `https://<user>.github.io/suki-liu/studio/`.
- **Switch over (Phase 3).** Move the current `index.html` to a legacy path and serve
  the studio build as the root (the case-study deep links are already in place).
  A GitHub Actions workflow would build `studio/` on push.

The navigation currently links to the existing site (`../index.html#…`).
Set `VITE_LEGACY_BASE` if the studio is served from somewhere else.

See `ASSETS.md` for every asset source and licence.
