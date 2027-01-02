#!/usr/bin/env python3
"""Builds Pokébell's pictures: the songbook sheet and the wide/icon art.

Pulls Kanto official artwork from the PokeAPI sprites repository (cached in
$POKEBELL_ART_CACHE or the system temp dir), then writes:
  library/pokebell/img/kith.webp          15x10 grid, 128px cells, national dex order
  web/art/pokebell-wide.webp              1800x1080 banner
  web/art/pokebell-icon.webp              384x384 icon

Needs Python 3 with Pillow (WebP support).
"""
import concurrent.futures
import math
import os
import sys
import tempfile
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
N = 150
URL = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/%d.png'
CACHE = Path(os.environ.get('POKEBELL_ART_CACHE') or Path(tempfile.gettempdir()) / 'pokebell-art')
CACHE.mkdir(parents=True, exist_ok=True)


def fetch(n):
    p = CACHE / f'{n}.png'
    if not p.exists() or p.stat().st_size < 1000:
        req = urllib.request.Request(URL % n, headers={'User-Agent': 'pokebell-art/1'})
        with urllib.request.urlopen(req, timeout=60) as r, open(p, 'wb') as f:
            f.write(r.read())
    return p


def fit(im, size, pad=0):
    """Shrink a transparent sprite so it fits a size x size box, centred."""
    box = size - pad * 2
    im = im.convert('RGBA')
    im.thumbnail((box, box), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


def sheet(paths):
    W = 128 * 15
    H = 128 * 10
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for i, p in enumerate(paths):
        with Image.open(p) as im:
            tile = fit(im, 128, 2)
        out.alpha_composite(tile, ((i % 15) * 128, (i // 15) * 128))
    dest = ROOT / 'library/pokebell/img/kith.webp'
    out.save(dest, 'WEBP', quality=88, method=6)
    print(f'wrote {dest} ({dest.stat().st_size // 1024}k)')


def gradient(w, h, top, bottom):
    """Vertical gradient with a soft sun glow."""
    im = Image.new('RGB', (w, h))
    px = im.load()
    for y in range(h):
        t = y / (h - 1)
        t = t ** 1.15
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = c
    return im


def hills(d, w, h, base, amp, colour, phase=0.0, steps=90):
    pts = [(0, h)]
    for i in range(steps + 1):
        x = w * i / steps
        y = base - amp * (0.55 + 0.3 * math.sin(i / steps * math.pi * 2.1 + phase) + 0.15 * math.sin(i / steps * math.pi * 5 + phase * 2))
        pts.append((x, y))
    pts.append((w, h))
    d.polygon(pts, fill=colour)


def tower(d, x, ground, h, w, colour):
    d.polygon([(x - w / 2, ground), (x + w / 2, ground), (x + w / 2.4, ground - h), (x - w / 2.4, ground - h)], fill=colour)
    d.rectangle([x - w / 2.7, ground - h - w * 1.2, x + w / 2.7, ground - h], fill=colour)
    d.polygon([(x - w / 2.1, ground - h - w * 1.2), (x, ground - h - w * 2.5), (x + w / 2.1, ground - h - w * 1.2)], fill=colour)
    d.ellipse([x - w * .16, ground - h * .72, x + w * .16, ground - h * .72 + w * .32], fill=(255, 244, 210))


def paste_shadow(base, art, xy, y_off=0):
    sh = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    d.ellipse([xy[0] + art.width * .16, xy[1] + art.height * .82 + y_off,
               xy[0] + art.width * .84, xy[1] + art.height * .97 + y_off + 14], fill=(40, 55, 35, 110))
    base.alpha_composite(sh.filter(ImageFilter.GaussianBlur(12)))
    base.alpha_composite(art, xy)


def wide(paths):
    W, H = 1800, 1080
    bg = gradient(W, H, (253, 241, 207), (182, 219, 224)).convert('RGBA')
    d = ImageDraw.Draw(bg)
    sun = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sun)
    ds.ellipse([W * .61, 80, W * .61 + 260, 80 + 260], fill=(255, 237, 178, 230))
    bg.alpha_composite(sun.filter(ImageFilter.GaussianBlur(38)))
    hills(d, W, H, 700, 120, (120, 171, 151), phase=0.4)
    tower(d, 1390, 690, 320, 74, (63, 107, 104))
    hills(d, W, H, 790, 105, (95, 150, 112), phase=2.1)
    hills(d, W, H, 920, 95, (66, 121, 83), phase=4.0)
    d = ImageDraw.Draw(bg)
    for k in range(26):
        x = 70 + k * 71 + (k % 3) * 11
        d.ellipse([x, 952 + (k % 4) * 9, x + 8, 959 + (k % 4) * 9], fill=(246, 232, 170, 210))
    lead = [1, 4, 7, 25, 133]
    spots = [(90, 392), (410, 286), (735, 300), (1010, 380), (1265, 470)]
    for n, (x, y) in zip(lead, spots):
        with Image.open(paths[n - 1]) as im:
            art = im.convert('RGBA')
        size = 520 if n in (1, 4, 7) else 440
        art.thumbnail((size, size), Image.LANCZOS)
        if n == 25:
            art = fit(art, 430)
            art.thumbnail((430, 430), Image.LANCZOS)
        paste_shadow(bg, art, (x, y), y_off=0)
    dest = ROOT / 'web/art/pokebell-wide.webp'
    bg.convert('RGB').save(dest, 'WEBP', quality=88, method=6)
    print(f'wrote {dest} ({dest.stat().st_size // 1024}k)')


def icon(paths):
    S = 384
    bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(bg)
    for y in range(S):
        t = y / (S - 1)
        c = (int(226 + (188 - 226) * t), int(74 + (105 - 74) * t), int(80 + (146 - 80) * t))
        d.line([(0, y), (S, y)], fill=c)
    d.ellipse([-70, 190, 210, 470], fill=(255, 250, 233, 58))
    d.ellipse([210, -40, 430, 180], fill=(255, 250, 233, 44))
    with Image.open(paths[24]) as im:
        art = im.convert('RGBA')
    art.thumbnail((338, 338), Image.LANCZOS)
    paste_shadow(bg, art, ((S - art.width) // 2, (S - art.height) // 2 + 8))
    dest = ROOT / 'web/art/pokebell-icon.webp'
    bg.convert('RGB').save(dest, 'WEBP', quality=90, method=6)
    print(f'wrote {dest} ({dest.stat().st_size // 1024}k)')


def main():
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        paths = list(ex.map(fetch, range(1, N + 1)))
    sheet(paths)
    wide(paths)
    icon(paths)


if __name__ == '__main__':
    main()
