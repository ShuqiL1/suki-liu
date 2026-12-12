"""
Prepare the resume for the studio's reader from the original PDF.

    python3 studio/tools/build_resume.py            (from the repository root)

Source (single source of truth, unchanged): suki_portfolio_assets/suki-resume-2026.pdf
Output, in studio/public/assets/resume/:
  page-N.svg          each page as vector artwork (text drawn as outlines): sharp at any zoom
  resume.json         page sizes, the text of every line with its position (an invisible,
                      selectable and searchable text layer over the artwork), and the PDF's links
  page-1-thumb.webp   a small picture of page 1 for the sheet lying on the desk

Nothing is retyped or reflowed: the artwork, text and links all come from the PDF itself.
Re-run this after replacing the PDF. Needs PyMuPDF (pip install pymupdf) and Pillow.
"""
import io
import json
import os
import re
import sys

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PDF = os.path.join(ROOT, 'suki_portfolio_assets', 'suki-resume-2026.pdf')
OUT = os.path.join(ROOT, 'studio', 'public', 'assets', 'resume')


def main():
    os.makedirs(OUT, exist_ok=True)
    doc = pymupdf.open(PDF)
    pages = []
    for i, page in enumerate(doc):
        n = i + 1
        w, h = page.rect.width, page.rect.height
        svg = page.get_svg_image(text_as_path=True)
        svg = re.sub(r'<\?xml[^>]*>\s*', '', svg)  # served as a file: keep it minimal
        with open(os.path.join(OUT, f'page-{n}.svg'), 'w', encoding='utf-8') as f:
            f.write(svg)

        # lines of text, in reading order, with their boxes (PDF points, origin top-left)
        lines = {}
        for x0, y0, x1, y1, word, b, l, _ in page.get_text('words', sort=True):
            key = (b, l)
            if key not in lines:
                lines[key] = {'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1, 'words': []}
            ln = lines[key]
            ln['x0'] = min(ln['x0'], x0)
            ln['y0'] = min(ln['y0'], y0)
            ln['x1'] = max(ln['x1'], x1)
            ln['y1'] = max(ln['y1'], y1)
            ln['words'].append(word)
        text = []
        for ln in lines.values():
            text.append({
                'x': round(ln['x0'], 2),
                'y': round(ln['y0'], 2),
                'w': round(ln['x1'] - ln['x0'], 2),
                'h': round(ln['y1'] - ln['y0'], 2),
                't': ' '.join(ln['words']),
            })

        links = []
        for link in page.get_links():
            uri = link.get('uri')
            if not uri or not re.match(r'^(https?:|mailto:)', uri):
                continue  # only web and e-mail links; nothing executable
            r = link['from']
            links.append({'x': round(r.x0, 2), 'y': round(r.y0, 2), 'w': round(r.width, 2), 'h': round(r.height, 2), 'href': uri})

        pages.append({'n': n, 'width': w, 'height': h, 'svg': f'assets/resume/page-{n}.svg', 'lines': text, 'links': links})

        if n == 1:
            pix = page.get_pixmap(dpi=96, alpha=False)
            im = Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGB')
            im = im.resize((512, round(512 * h / w)), Image.LANCZOS)
            im.save(os.path.join(OUT, 'page-1-thumb.webp'), 'WEBP', quality=86, method=6)

    data = {
        'source': 'suki_portfolio_assets/suki-resume-2026.pdf',
        'pdf': 'suki_portfolio_assets/suki-resume-2026.pdf',
        'pages': pages,
    }
    with open(os.path.join(OUT, 'resume.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    for name in sorted(os.listdir(OUT)):
        print(f'{name:24s} {os.path.getsize(os.path.join(OUT, name)) / 1024:7.1f} KB')


if __name__ == '__main__':
    sys.exit(main())
