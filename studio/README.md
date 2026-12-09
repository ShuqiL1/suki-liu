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
    desk/                 materials, geometry helpers, artwork, objects, reveal rig
    fx/                   post stack (N8AO, bloom, AgX, grade, SMAA) + intro effect
  ui/Overlay.tsx          loader text, skip, identity, navigation
tools/generate_textures.py  procedural PBR maps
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

## Deploying to GitHub Pages (later, after testing)

The build uses `base: './'`, so it works at any path. Nothing is published
yet. Two safe options:

- **Preview path.** Copy `studio/dist` into a `studio/` folder on the Pages branch.
  The live homepage stays as it is, and the new one is served at
  `https://<user>.github.io/suki-liu/studio/`.
- **Switch over (Phase 3).** Move the current `index.html` to a legacy path, add
  hash deep links for the case studies, and serve the studio build as the
  root. A GitHub Actions workflow would build `studio/` on push.

The navigation currently links to the existing site (`../index.html#…`).
Set `VITE_LEGACY_BASE` if the studio is served from somewhere else.

See `ASSETS.md` for every asset source and licence.
