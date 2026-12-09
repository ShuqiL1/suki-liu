# Performance

Notes from the optimisation pass that followed Phase 1. They cover how the
scene is rendered, what was measured, and the budgets Phase 2 should keep.

## How it was measured

- `?perf` shows a HUD (fps, frame time, draw calls, triangles, texture memory).
  `window.__perf.report()` returns the full report: frame stats per phase, long
  tasks, React render counts, `gl.info`, GPU timer queries where available, and
  per-step loading timings.
- `?perf&profile` adds per-pass timing. It calls `gl.finish` around each pass,
  so use it only for diagnosis.
- The automated runs used headless Chrome with **SwiftShader, which is
  software WebGL**. Absolute frame rates there are 10–50× slower than on any
  real GPU. Compare the ratios, draw calls, triangles and stalls, not the fps.
  Check real hardware with the `?perf` HUD, or press **Shift+P** inside the
  Claude preview, where the URL can't be edited.
- Both builds were production builds measured with the same harness:
  `perfrun.mjs` (full flow plus 8 s of mouse movement) and `profrun.mjs`
  (finished scene, per-pass). Visual parity was checked with `?freeze=20` so
  wind and clouds match frame for frame.

## Before → after

Low tier, 960×540, full opening sequence (the tier software GL is given):

| | Before | After |
| --- | --- | --- |
| Loading frame time, median | 133 ms | **16.8 ms** |
| Loading frame rate | 3.8 fps | **21.7 fps** |
| Worst stall during loading | 6,266 ms | **750 ms** |
| Main-thread long tasks during loading | 43 (12.1 s) | **22 (3.4 s)** |
| Reveal starts at | 12.5 s | **6.2 s** |
| Explore reached at | 19.3 s | **12.4 s** |
| Explore frame time, median | 1,883 ms | **500 ms** (3.8×) |
| Explore frame-time jitter | 48 ms | **15 ms** |
| Draw calls | 770 | **207** |
| Triangles | 1.68 M | **0.53 M** |
| Overlay React renders | 43 | **4** |
| Shader programs compiled after loading | some | **0** |

High tier, finished scene (`?debug=scene`, frozen time):

| | Before | After |
| --- | --- | --- |
| Frame time, median | 9,066 ms | **1,117 ms** (8.1×) |
| Draw calls | 797 | **363** |
| Triangles | 6.02 M | **2.02 M** |
| Loading frame time, median | 583 ms | **16.7 ms** |

## Bottlenecks and fixes

**Camera feel**
- The parallax was one slow filter (63% of a mouse move after 452 ms, 90%
  after 1,047 ms), which read as lag. It is now two cascaded, frame-rate
  independent filters: 271 ms and 496 ms for the same points, starting from
  zero velocity, so the camera eases into a move instead of lurching.
- GSAP ran on its own ticker, separate from R3F's frame. The opening timeline
  is now paused and advanced inside the render loop with the same clamped
  delta, so animation and rendering never drift. A hitch slows the film for
  one frame instead of making it jump.
- Poses are cached per aspect ratio. The pointer handler only writes a target.
  Nothing in the frame loop allocates or touches React state.
- Drei's `PerformanceMonitor` flip-flopped the pixel ratio. Every flip resized
  the canvas and every post-processing buffer, which is a visible hitch. It is
  replaced by `AdaptiveResolution`, which never acts during the intro and uses
  hysteresis, a revert-and-lock rule, and a cap on the number of changes.
  The composer now also resizes when only the pixel ratio changes.

**Render cost**
- Transmission materials (the acrylics) made three.js render the opaque scene
  a second time every frame, which is where most of the 6 M triangles came
  from. They are now physically shaded alpha-blended acrylics.
- About 250 desk meshes became a few dozen: static geometry is merged per
  material.
- Grass, flowers and trees are built in a worker and split into spatial
  chunks, so frustum culling discards what is off screen. Grass density is
  unchanged.
- The rings beyond the sun's shadow frustum skip shadow lookups (they could
  never be shadowed). Shadow maps re-render only when something that casts
  changes: an object appearing, or the birds crossing the desk.
- The sky draws last, so its cloud shader runs only on visible sky pixels.
  Value noise for wind and terrain grain uses a hash-lattice texture (one
  fetch instead of four hashes). The sky keeps the exact original noise.
- Leaf sway and sketch flutter moved from CPU per frame into vertex shaders.

**Loading and transition**
- The loader ran the whole post-processing stack (AO, bloom, SMAA, the full
  scene) just to draw ASCII. It now renders the clay desk at about two pixels
  per character cell, analyses each cell once, and composites glyphs. That is
  three cheap draws.
- `mesh.clone()` deep-copies `userData` through JSON. Because the final
  materials were stored there, every clone serialised whole materials,
  texture images included, as data URLs. That took 3.2 s on the main thread.
  The warm-up meshes are now built directly (2 ms).
- Texture decoding uses `createImageBitmap`, off the main thread. The HDRI is
  decoded and prefiltered on the GPU.
- GPU preparation is spread over the loading frames, one step per frame:
  textures, image-based light, shaders (`compileAsync`), vertex buffers in
  batches, the desk-mask variants and the post stack. Loading progress counts
  this work, so 100% means really ready.
- Shadow maps are baked during the still 100% hold, so the reveal's first
  frame does no first-time work.
- The loader text is written straight to the DOM from a ref. It no longer
  re-renders React every frame.
- At the handoff, the reveal's glyph density is matched to the clay loader
  and eased to the graded image over 1.1 s. The ASCII no longer pops from
  light strokes to dense `@` when the lit scene takes over.

## Budgets for Phase 2

- Loading stage: loader only. No composer, no meadow, under 120 draw calls.
- Explore, high tier: under 400 draw calls and about 2.5 M triangles at 1080p.
- No shader may compile after `prepared` (`?perf` → `snapshots`).
- No React state changes per frame, and no allocations in `useFrame`.
- New interactive objects join the merge buckets, or are instanced. Avoid
  transmission and per-object lights.

## What software GL cannot show

Long tasks that remain in software GL are almost entirely the GPU process
catching up on rasterisation; the JavaScript in them is under 10 ms. On a
real GPU they are frame-sized. Frame pacing and input feel still need a check
on real hardware: open the page with `?perf` (or press Shift+P in the preview)
and watch the HUD's p95 and "frames >33 ms" while moving the mouse.

The artifact viewer check runs with WebGL disabled, so it could only confirm
the no-WebGL fallback page, which renders cleanly there.
