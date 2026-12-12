# Beyond the Screen: asset inventory (Phase 2, first pass)

This is an audit of the creative and personal material already in the repository: the
original portfolio on `main`, the current `portfolio-v2` branch, and all Git history.
Every file was opened and looked at; filenames and old alt text were not taken on trust.

**Result:** everything usable lives in the original site's "Beyond Design" section
(`suki_portfolio_assets/beyond-*`) and its About section. Git history holds no other
personal images. The only earlier copies are of the About photos, in a folder deleted
in May 2026, and they are identical.

## Reused in the book

All book images are in `studio/public/assets/book/`. They were converted to WebP
(quality 84) without any metadata (no EXIF, XMP or ICC). Nothing was upscaled,
filtered or retouched. The four snowboarding stills and the guitar still are frames
taken from the original videos, at the videos' own proportions.

| Book file | Source | What it shows | Size (px) | Chapter / layout |
| --- | --- | --- | --- | --- |
| `intro-portrait.webp` | `suki_portfolio_assets/about-real-photo.jpg` | Portrait of Shuqi outdoors, sandstone building behind | 900 × 900 (from 1800²) | 01 Introduction, small print |
| `lens-swan.webp` | `beyond-photography-main.png` | Swan and duck on sparkling water | 1620 × 1080 | 02 Through My Lens, across the spread |
| `lens-street.webp` | `beyond-photography-tertiary.png` | Street of lamps and overhead wires, a snow-capped mountain at the far end | 1080 × 1620 | 02 Through My Lens, full page |
| `lens-flower.webp` | `beyond-photography-secondary.png` | Portrait holding a small yellow flower, blue sky | 1080 × 1620 | 02 Through My Lens, smaller, with a note |
| `worlds-kitchen.webp` | `beyond-3d-main.png` | 3D render: soft kitchen scene with a red panda character | 1328 × 732 | 03 Worlds I Build, chapter opener |
| `worlds-car-blender.webp` | `beyond-3d-secondary-1.png` | Phone photo of Blender: a small orange car on a road of round trees | 700 × 926 | 03 Worlds I Build, print |
| `worlds-render-viewport.webp` | `beyond-3d-secondary-2.png` | Phone photo of Blender: render result of a stylised machine beside its viewport | 654 × 756 | 03 Worlds I Build, print |
| `companion-cat.webp` | `beyond-cat-portrait.png` | White cat in a knitted collar on a cardboard scratcher | 1206 × 1458 | 04 My Little Companion, full page |
| `snow-run.webp` | `beyond-snowboarding-dji.mov`, still at 4.2 s | Snowboarding down a sunny slope, filmed on a selfie stick | 788 × 1400 (from 1508 × 2680) | 05 Chasing Snow, full page |
| `snow-frame-1…3.webp` | same clip, stills at 0.85, 2.85 and 5.5 s | Three moments of the same run | 506 × 900 each | 05 Chasing Snow, film strip |
| `notes-violin.webp` | `beyond-music-violin-landscape.png` | Violin practice against a pale brick wall | 1284 × 684 | 06 Between the Notes, chapter opener |
| `notes-guitar.webp` | `beyond-music-guitar.mp4`, still at 6.3 s | Acoustic guitar, a chord on the neck (face out of frame) | 1280 × 720 | 06 Between the Notes, full width |

The book adds 1.4 MB of images in total. They are fetched only when their spread (or a
neighbouring one) is about to be shown, never with the homepage.

### Words reused (from the original site)

- "When I'm not designing, you'll probably find me exploring 3D, playing music,
  capturing little moments, or finding my way down a snowy mountain." Used as two
  handwritten notes, "capturing little moments" and "Finding my way down a snowy
  mountain."
- "Finding My Rhythm", used as a note under the violin.
- "Little things, big joy.", "Life with My Cat", "Violin & Guitar" and "3D Modelling &
  Creative Experiments", used as the cat chapter's line and as chapter labels.
- Captions only describe what the pictures show, or follow the old alt text. No place
  names, dates, names or stories were added.

## Looked at, not used

| File | Why |
| --- | --- |
| `beyond-cat.jpg` | **Broken.** It is 3.7 KB: an EXIF header with no image data, and no decoder can open it. The original site doesn't reference it (it uses the PNG). |
| `beyond-music-violin.png` | Byte-identical duplicate of `beyond-music-violin-landscape.png` (the one the original page uses). |
| `beyond-snowboarding.mov` | Byte-identical duplicate of `beyond-snowboarding-dji.mov` (the one the original page uses), 13.4 MB each. Both are HEVC, from a DJI Osmo Action 5 Pro; their metadata holds a timecode and a creation time but no GPS. |
| `studio/public/assets/photos/cat.jpg` | Smaller copy (529 × 640) of the cat portrait, used on the desk's easel. |
| `about-real-photo.png`, `about-watercolor.png` | Lower-resolution PNG versions of the two About JPEGs. |
| `about-watercolor.jpg` | Watercolour-style portrait. Not used, because it is unclear whether it is a painting, an illustration or AI-generated. |
| `photo-flow-screen-*`, `problem-step-*`, `design-decision-*`, `digiguard-*`, `edi-*`, `resoil-*`, `project-*` | Professional case-study images, not personal work. |
| Receipt App and LifeLedger material | They have their own case studies, and the book doesn't repeat them. |

## Found during the audit (original site, outside the book)

1. The alt text for `beyond-photography-tertiary.png` on the original page says
   "Portrait in front of a textured wall". The picture is a street scene with a
   mountain.
2. The original page plays the snowboarding clip as an HEVC `.mov` (13.4 MB). HEVC
   only plays where the browser and the device's hardware support it, so on some
   browsers and devices the clip won't play. An H.264 MP4 plays everywhere.
3. About 20 MB of the repository could go without losing anything: the unreferenced
   `beyond-snowboarding.mov` (13.4 MB) and `beyond-music-violin.png` (1.0 MB), the About watercolour in both formats
   (unused by any page), the About photo's PNG (3.5 MB, once the About section points at
   the sharper JPEG it duplicates), and the broken `beyond-cat.jpg`.

None of these were changed here; the book doesn't depend on them.

## Missing material, by chapter

Only what the repository doesn't already have. Each item is optional except Digital
Daydreams, which has nothing yet.

| Chapter | What | Orientation, size | How many |
| --- | --- | --- | --- |
| Digital Daydreams (held back as a draft) | Saltmere: one hero still, plus a few details or states | Hero landscape 16:9, at least 2400 px wide; details 3:2 or 4:5, at least 1400 px on the long side | 1 hero + 2–3 details |
| Digital Daydreams | Other personal interactive experiments (stills or screen captures, not photos of a screen) | Landscape 16:10 or 3:2, at least 1600 px wide | 2–4 |
| Through My Lens | The original camera file of the swan photo; the repo copy is 1620 px and is printed across a 2480 px spread | Landscape 3:2, at least 2480 px wide | 1 |
| Through My Lens | More of your photographs: one or two landscapes for full spreads, and portraits for single pages | Landscape 3:2 at least 2480 px wide; portrait 2:3 or 4:5 at least 1600 px tall | 4–6 |
| Worlds I Build | Renders exported straight from Blender (the two in-progress images are phone photos of a screen, about 700 px) | Any; at least 1600 px on the long side, PNG or high-quality JPG | 2–3 |
| Worlds I Build | A viewport or wireframe screenshot of one of those scenes, for the render-and-wireframe pairing | Same aspect as its render | 1 |
| My Little Companion | More cat photographs | Mix of 4:5 portrait and 3:2 landscape, at least 1500 px on the long side | 3–5 |
| Chasing Snow | A still photograph of the mountains or the slope (the chapter currently uses video stills) | Landscape 3:2, at least 2480 px wide | 1–2 |
| Between the Notes | A still photograph of the violin or guitar (the guitar image is a 720p video frame) | Portrait 4:5 or landscape 3:2, at least 1500 px on the long side | 1–2 |

**Please also check:**

- **Skiing or snowboarding?** The Phase 1 brief said skiing, but all the existing
  material is snowboarding, so the chapter says "Snowboarding".
- **The flower portrait** shows a person whose name isn't given anywhere in the
  portfolio. It is already public on the original site, but check that you're happy to
  keep it in the book.
- **Your portrait on the introduction page** is optional and easy to remove.
- **Place names.** Captions don't name places, because none are given in the
  portfolio. Add them if you'd like.
