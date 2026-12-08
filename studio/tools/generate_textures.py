"""Generate the procedural PBR texture maps used by the studio scene.

Everything here is authored from noise, so the output is original work with
no third-party licence attached. Run from the studio/ folder:

    python3 tools/generate_textures.py

Maps are written to public/assets/textures as WebP. Normal maps use the
OpenGL convention (+Y up) that three.js expects.
"""
from __future__ import annotations

import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "textures")
RNG = np.random.default_rng(20261208)


# ---------------------------------------------------------------------------
# noise helpers
# ---------------------------------------------------------------------------

def spectral_noise(h: int, w: int, beta: float = 2.0, aniso: tuple[float, float] = (1.0, 1.0),
                   lo: float = 0.0, hi: float = 1e9) -> np.ndarray:
    """Tileable 1/f^beta noise via FFT filtering.

    aniso=(ax, ay) weights the frequency axes: ax > 1 suppresses variation along x,
    so the noise is stretched into long streaks along x.
    """
    white = RNG.standard_normal((h, w))
    fy = np.fft.fftfreq(h)[:, None] * h * aniso[1]
    fx = np.fft.fftfreq(w)[None, :] * w * aniso[0]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    amp = 1.0 / np.power(f, beta / 2.0)
    amp[(f < lo) | (f > hi)] = 0.0
    amp[0, 0] = 0.0
    n = np.real(np.fft.ifft2(np.fft.fft2(white) * amp))
    n -= n.mean()
    n /= (np.abs(n).max() + 1e-9)
    return n  # roughly -1..1


def normalize01(a: np.ndarray) -> np.ndarray:
    a = a - a.min()
    return a / (a.max() + 1e-9)


def height_to_normal(height: np.ndarray, strength: float) -> np.ndarray:
    """Tileable central differences -> OpenGL tangent-space normal map (uint8)."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    nx = -dx * strength
    ny = dy * strength  # image rows grow downward; flip for +Y up
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / length, ny / length, nz / length], axis=-1)
    return ((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)


def save(name: str, arr: np.ndarray, quality: int = 88) -> None:
    os.makedirs(OUT, exist_ok=True)
    if arr.dtype != np.uint8:
        arr = (np.clip(arr, 0, 1) * 255).astype(np.uint8)
    img = Image.fromarray(arr)
    path = os.path.join(OUT, name)
    img.save(path, "WEBP", quality=quality, method=6)
    print(f"{name:32s} {img.size[0]}x{img.size[1]}  {os.path.getsize(path) / 1024:7.1f} KB")


def srgb(c: tuple[float, float, float]) -> np.ndarray:
    return np.array(c, dtype=np.float64)


# ---------------------------------------------------------------------------
# Walnut tabletop (glued boards, oiled finish)
# ---------------------------------------------------------------------------

def walnut(w: int = 2048, h: int = 1024) -> None:
    v = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    u = np.ones((h, 1)) * np.linspace(0, 1, w)[None, :]

    # four glued boards of slightly different widths
    edges = np.array([0.0, 0.27, 0.51, 0.76, 1.0])
    board = np.digitize(v, edges[1:-1])
    albedo = np.zeros((h, w, 3))
    height = np.zeros((h, w))
    rough = np.zeros((h, w))

    warp_lo = spectral_noise(h, w, beta=3.4, aniso=(5.0, 1.0))
    pores = spectral_noise(h, w, beta=0.9, aniso=(30.0, 1.0), lo=40)
    fine = spectral_noise(h, w, beta=1.4, aniso=(14.0, 1.0), lo=10)
    streaks = spectral_noise(h, w, beta=2.4, aniso=(8.0, 1.0))
    blotch = spectral_noise(h, w, beta=3.6)

    light = srgb((0.6, 0.44, 0.3))
    dark = srgb((0.34, 0.225, 0.14))

    for b in range(4):
        m = board == b
        seed = RNG.uniform(0, 10)
        ring_freq = RNG.uniform(24, 34)
        # plain-sawn cathedral arches on two boards, straight grain on others
        if b in (1, 3):
            centre = RNG.uniform(0.25, 0.75)
            arch = np.abs(u - centre) * RNG.uniform(0.9, 1.4)
            r = (v - edges[b]) * ring_freq + (arch ** 2) * 14 + warp_lo * 1.2 + seed
        else:
            r = (v - edges[b]) * ring_freq + warp_lo * 1.1 + u * RNG.uniform(-0.8, 0.8) + seed
        s = r - np.floor(r)
        late = np.power(np.clip(1 - s, 0, 1), 5.0)  # sharp latewood line, soft earlywood fade
        tone = RNG.uniform(-0.06, 0.06)
        mix = np.clip(0.34 + 0.2 * late + 0.12 * blotch + 0.1 * fine + 0.2 * streaks + tone, 0, 1)
        col = light[None, None, :] * (1 - mix[..., None]) + dark[None, None, :] * mix[..., None]
        albedo[m] = col[m]
        height[m] = (0.35 * late + 0.15 * fine)[m]
        rough[m] = (0.42 + 0.08 * late)[m]

    pore_mask = np.clip((pores - 0.35) * 3.0, 0, 1)
    albedo *= (1 - 0.35 * pore_mask)[..., None]
    height -= 0.6 * pore_mask
    rough += 0.18 * pore_mask

    # glue seams
    for e in edges[1:-1]:
        d = np.abs(v - e)
        seam = np.exp(-(d * h / 1.2) ** 2)
        albedo *= (1 - 0.45 * seam)[..., None]
        height -= 0.8 * seam

    # gentle wear / wipe marks on the finish
    wipe = spectral_noise(h, w, beta=2.6, aniso=(2.0, 1.0))
    rough += 0.06 * wipe

    save("walnut_albedo.webp", albedo, 90)
    save("walnut_rough.webp", np.repeat(np.clip(rough, 0.25, 0.85)[..., None], 3, axis=2), 86)
    save("walnut_normal.webp", height_to_normal(normalize01(height) * 6.0, 1.0), 92)


# ---------------------------------------------------------------------------
# Generic tileable maps
# ---------------------------------------------------------------------------

def paper(n: int = 1024) -> None:
    fibres = spectral_noise(n, n, beta=1.1, aniso=(1.0, 1.0), lo=20)
    cloud = spectral_noise(n, n, beta=3.0)
    tone = 0.93 + 0.025 * cloud + 0.012 * fibres
    albedo = np.stack([tone * 0.995, tone * 0.985, tone * 0.955], axis=-1)
    save("paper_albedo.webp", albedo, 90)
    save("paper_normal.webp", height_to_normal(fibres * 0.5 + cloud * 0.6, 3.0), 90)


def smudges(n: int = 1024) -> None:
    """Roughness modulation: fingerprints, wipes and micro scratches (G channel)."""
    base = np.full((n, n), 0.82)
    blotch = spectral_noise(n, n, beta=3.4)
    base += 0.10 * blotch
    # fingerprint-ish ridged patches
    yy, xx = np.mgrid[0:n, 0:n]
    for _ in range(14):
        cx, cy = RNG.uniform(0, n, 2)
        rx, ry = RNG.uniform(18, 42), RNG.uniform(26, 56)
        ang = RNG.uniform(0, np.pi)
        dx = (xx - cx + n / 2) % n - n / 2
        dy = (yy - cy + n / 2) % n - n / 2
        x2 = dx * np.cos(ang) + dy * np.sin(ang)
        y2 = -dx * np.sin(ang) + dy * np.cos(ang)
        d = np.sqrt((x2 / rx) ** 2 + (y2 / ry) ** 2)
        ridges = 0.5 + 0.5 * np.sin(d * 34)
        mask = np.clip(1 - d, 0, 1) ** 0.7
        base -= 0.16 * mask * ridges
    # micro scratches
    for _ in range(220):
        x0, y0 = RNG.uniform(0, n, 2)
        ang = RNG.uniform(0, np.pi)
        length = RNG.uniform(20, 160)
        t = np.linspace(0, length, int(length))
        xs = ((x0 + np.cos(ang) * t) % n).astype(int)
        ys = ((y0 + np.sin(ang) * t) % n).astype(int)
        base[ys, xs] += RNG.uniform(0.06, 0.16)
    base = np.clip(base, 0.45, 1.0)
    save("smudge_rough.webp", np.repeat(base[..., None], 3, axis=2), 88)


def brushed(n: int = 1024) -> None:
    streak = spectral_noise(n, n, beta=1.0, aniso=(60.0, 1.0), lo=30)
    tone = 0.86 + 0.10 * streak
    save("brushed_rough.webp", np.repeat(np.clip(tone, 0, 1)[..., None], 3, axis=2), 88)
    save("brushed_normal.webp", height_to_normal(streak, 1.2), 90)


def plastic(n: int = 512) -> None:
    peel = spectral_noise(n, n, beta=1.6, lo=24)
    save("plastic_normal.webp", height_to_normal(peel, 0.9), 90)


def fabric(n: int = 512) -> None:
    yy, xx = np.mgrid[0:n, 0:n] / n
    k = 64
    warp = np.sin(xx * np.pi * 2 * k) * np.cos(yy * np.pi * k)
    weft = np.sin(yy * np.pi * 2 * k) * np.cos(xx * np.pi * k + np.pi / 2)
    fuzz = spectral_noise(n, n, beta=1.2, lo=40)
    hgt = 0.5 * warp + 0.5 * weft + 0.35 * fuzz
    save("fabric_normal.webp", height_to_normal(hgt, 2.2), 90)
    tone = 0.92 + 0.05 * hgt + 0.04 * spectral_noise(n, n, beta=3.0)
    save("fabric_ao.webp", np.repeat(np.clip(tone, 0, 1)[..., None], 3, axis=2), 86)


if __name__ == "__main__":
    walnut()
    paper()
    smudges()
    brushed()
    plastic()
    fabric()
