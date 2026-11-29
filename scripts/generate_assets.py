#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate brand-consistent demo imagery for 茶韵山林.

Run from the repository root:
    python scripts/generate_assets.py

Outputs:
  server/public/images/products/*.jpg      product covers + detail shots
  server/public/images/categories/*.png    category tiles
  server/public/images/banners/*.jpg       home banners
  server/public/images/logo.png            brand seal
  server/public/images/placeholder.jpg     image fallback
  miniprogram/images/tabbar/*.png          tabBar icons (81x81)
  miniprogram/images/logo.png              local brand seal
  miniprogram/images/placeholder.png       local image fallback
"""

from __future__ import annotations

import json
import math
import os
import random
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "scripts" / "asset-manifest.json").read_text(encoding="utf-8"))

FONT_REGULAR = r"C:\Windows\Fonts\msyh.ttc"
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"

CREAM = (247, 243, 236)
INK = (31, 42, 36)
GOLD = (176, 141, 87)


def font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REGULAR, size)


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t: float):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size, stops) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size, stops[0])
    draw = ImageDraw.Draw(img)
    colors = [hex_rgb(c) for c in stops]
    segments = len(colors) - 1
    for y in range(h):
        pos = y / max(1, h - 1) * segments
        idx = min(segments - 1, int(pos))
        t = pos - idx
        draw.line([(0, y), (w, y)], fill=mix(colors[idx], colors[idx + 1], t))
    return img


def overlay(base: Image.Image, painter) -> Image.Image:
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    painter(layer)
    return Image.alpha_composite(base.convert("RGBA"), layer)


def soft_noise(base: Image.Image, amount: int = 900, seed: int = 7) -> Image.Image:
    rng = random.Random(seed)
    w, h = base.size
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for _ in range(amount):
        x, y = rng.randrange(w), rng.randrange(h)
        r = rng.choice((0, 0, 1, 1, 2))
        alpha = rng.randrange(6, 22)
        draw.ellipse((x - r, y - r, x + r, y + r), fill=(255, 248, 230, alpha))
    return Image.alpha_composite(base.convert("RGBA"), layer)


def draw_text(draw, xy, text, size, fill, bold=True, anchor="la", spacing=0):
    f = font(size, bold)
    draw.text(xy, text, font=f, fill=fill, anchor=anchor, spacing=spacing)
    return f


def text_width(draw, text, size, bold=True) -> int:
    box = draw.textbbox((0, 0), text, font=font(size, bold))
    return box[2] - box[0]


def fit_font(draw, text, max_width, start, minimum=18, bold=True):
    size = start
    while size > minimum and text_width(draw, text, size, bold) > max_width:
        size -= 2
    return size


def wrap_chars(text: str, max_chars: int):
    return [text[i : i + max_chars] for i in range(0, len(text), max_chars)]


def rounded_mask(size, radius):
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return mask


def mountain_band(layer, w, h, base_y, amp, color, seed=1, peaks=6):
    rng = random.Random(seed)
    points = [(-40, h + 40), (-40, base_y)]
    step = (w + 80) / peaks
    for i in range(peaks + 1):
        x = -40 + i * step
        y = base_y - rng.randrange(0, amp)
        points.append((x, y))
        if i < peaks:
            points.append((x + step / 2, base_y - rng.randrange(0, int(amp * 0.55))))
    points.append((w + 40, h + 40))
    ImageDraw.Draw(layer).polygon(points, fill=color)


def draw_seal(draw, cx, cy, r, char_color=GOLD, ring=GOLD, bg=(18, 32, 24, 235)):
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=bg)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=ring, width=max(2, r // 14))
    draw_text(draw, (cx, cy + 1), "茶", int(r * 0.9), char_color, True, "mm")


def vessel(layer, kind: str, cx: int, cy: int, size: int, accent, dark_bg):
    d = ImageDraw.Draw(layer)
    gold = accent + (235,) if len(accent) == 3 else accent
    shadow = (8, 14, 10, 90)
    body = (232, 218, 188, 245) if not dark_bg else (236, 222, 194, 245)
    body_dark = (200, 178, 138, 255)
    deep = (24, 38, 29, 255)

    # soft shadow / platform
    d.ellipse((cx - size * 0.42, cy + size * 0.30, cx + size * 0.42, cy + size * 0.44), fill=shadow)

    if kind == "cake":
        r = size * 0.38
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=body_dark)
        r2 = r * 0.93
        d.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), fill=body)
        for k in range(5):
            rr = r2 * (0.24 + k * 0.14)
            d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(150, 124, 84, 120), width=2)
        d.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), outline=gold, width=max(4, size // 55))
        # embossed label
        lw, lh = size * 0.36, size * 0.24
        d.rounded_rectangle((cx - lw / 2, cy - lh / 2, cx + lw / 2, cy + lh / 2), radius=8,
                            fill=(62, 86, 64, 235), outline=gold, width=2)
        draw_text(d, (cx, cy - lh * 0.12), "古树", int(lh * 0.40), (238, 224, 190, 255), True, "mm")
        draw_text(d, (cx, cy + lh * 0.27), "纯料", int(lh * 0.20), (216, 194, 144, 255), False, "mm")
        # paper wrap folds
        for ang in range(-160, 20, 20):
            a = math.radians(ang)
            x1, y1 = cx + math.cos(a) * r2 * 0.72, cy + math.sin(a) * r2 * 0.72
            x2, y2 = cx + math.cos(a) * r2 * 0.97, cy + math.sin(a) * r2 * 0.97
            d.line((x1, y1, x2, y2), fill=(96, 78, 52, 60), width=1)

    elif kind in ("canister", "tin"):
        w = size * (0.42 if kind == "canister" else 0.50)
        hgt = size * (0.62 if kind == "canister" else 0.40)
        x1, x2 = cx - w / 2, cx + w / 2
        y1, y2 = cy - hgt / 2, cy + hgt / 2
        d.rounded_rectangle((x1, y1, x2, y2), radius=size * 0.06, fill=body_dark)
        d.rounded_rectangle((x1 + 6, y1 + 6, x2 - 6, y2 - 6), radius=size * 0.05, fill=body)
        # lid
        lid_h = size * 0.11
        d.rounded_rectangle((x1 - w * 0.03, y1 - lid_h, x2 + w * 0.03, y1 + lid_h * 0.35),
                            radius=lid_h * 0.45, fill=body_dark)
        d.rounded_rectangle((x1 - w * 0.03 + 4, y1 - lid_h + 4, x2 + w * 0.03 - 4, y1 + lid_h * 0.35 - 4),
                            radius=lid_h * 0.35, fill=(244, 232, 208, 255))
        # band
        d.rounded_rectangle((x1, cy - hgt * 0.12, x2, cy + hgt * 0.12), radius=4, fill=(58, 84, 62, 240))
        d.line((x1, cy - hgt * 0.16, x2, cy - hgt * 0.16), fill=gold, width=2)
        d.line((x1, cy + hgt * 0.16, x2, cy + hgt * 0.16), fill=gold, width=2)
        draw_text(d, (cx, cy + 2), "茶", int(hgt * 0.20), (238, 224, 190, 255), True, "mm")
        draw_text(d, (cx, cy + hgt * 0.28), "古树", int(hgt * 0.09), (216, 194, 144, 255), False, "mm")
        # shine
        d.line((x1 + w * 0.16, y1 + hgt * 0.18, x1 + w * 0.16, y2 - hgt * 0.16), fill=(255, 252, 244, 90), width=5)

    elif kind == "teapot":
        rw, rh = size * 0.30, size * 0.24
        d.ellipse((cx - rw, cy - rh, cx + rw, cy + rh), fill=body_dark)
        d.ellipse((cx - rw + 7, cy - rh + 7, cx + rw - 7, cy + rh - 7), fill=body)
        # spout
        d.polygon([(cx + rw * 0.75, cy - rh * 0.18), (cx + rw * 1.55, cy - rh * 0.72),
                   (cx + rw * 1.48, cy - rh * 0.48), (cx + rw * 0.92, cy + rh * 0.05)], fill=body_dark)
        # handle
        d.arc((cx - rw * 1.55, cy - rh * 0.9, cx - rw * 0.45, cy + rh * 0.9), 105, 255,
              fill=body_dark, width=max(10, size // 30))
        # lid + knob
        d.ellipse((cx - rw * 0.50, cy - rh * 1.14, cx + rw * 0.50, cy - rh * 0.80), fill=body_dark)
        d.ellipse((cx - rw * 0.12, cy - rh * 1.24, cx + rw * 0.12, cy - rh * 1.02), fill=gold)
        d.arc((cx - rw, cy - rh * 0.4, cx + rw, cy + rh * 0.75), 20, 160, fill=(255, 252, 244, 80),
              width=max(4, size // 70))
        draw_text(d, (cx, cy + rh * 0.18), "茶", int(rh * 0.34), (70, 92, 70, 255), True, "mm")

    elif kind == "cup":
        top_w, bot_w = size * 0.34, size * 0.22
        top_y, bot_y = cy - size * 0.16, cy + size * 0.12
        d.polygon([(cx - top_w, top_y), (cx + top_w, top_y), (cx + bot_w, bot_y), (cx - bot_w, bot_y)],
                  fill=body)
        d.ellipse((cx - top_w, top_y - size * 0.055, cx + top_w, top_y + size * 0.055), fill=body_dark)
        d.ellipse((cx - top_w + 6, top_y - size * 0.045, cx + top_w - 6, top_y + size * 0.045),
                  fill=(94, 116, 90, 255))
        d.ellipse((cx - size * 0.34, bot_y - size * 0.02, cx + size * 0.34, bot_y + size * 0.10), fill=body_dark)
        d.ellipse((cx - size * 0.30, bot_y - size * 0.03, cx + size * 0.30, bot_y + size * 0.065),
                  fill=(226, 212, 184, 255))
        d.line((cx - top_w * 0.75, top_y + 18, cx - bot_w * 0.7, bot_y - 18), fill=(255, 252, 244, 90), width=4)
        draw_text(d, (cx, top_y + size * 0.005), "茶", int(size * 0.10), (240, 230, 206, 255), True, "mm")

    elif kind == "gift":
        w, hgt = size * 0.62, size * 0.42
        x1, y1 = cx - w / 2, cy - hgt / 2
        x2, y2 = cx + w / 2, cy + hgt / 2
        d.rounded_rectangle((x1, y1, x2, y2), radius=size * 0.03, fill=(74, 36, 28, 250))
        d.rounded_rectangle((x1 + 7, y1 + 7, x2 - 7, y2 - 7), radius=size * 0.025, fill=(112, 54, 40, 255))
        lid_h = hgt * 0.30
        d.rectangle((x1 - w * 0.04, y1 - lid_h, x2 + w * 0.04, y1 + 6), fill=(138, 68, 48, 255))
        d.line((x1 - w * 0.04, y1 - lid_h, x2 + w * 0.04, y1 - lid_h), fill=gold, width=3)
        d.rectangle((cx - w * 0.055, y1 - lid_h, cx + w * 0.055, y2), fill=(202, 166, 104, 240))
        d.rectangle((cx - w * 0.055, y1 + 6, cx + w * 0.055, y2), fill=(184, 146, 86, 240))
        d.line((x1 + 14, y2 - 12, x2 - 14, y2 - 12), fill=gold, width=2)
        # paper label sits over the ribbon
        d.rounded_rectangle((x1 + 20, cy - hgt * 0.03, x2 - 20, cy + hgt * 0.30), radius=8,
                            fill=(58, 28, 22, 238), outline=gold, width=1)
        draw_text(d, (cx, cy + hgt * 0.07), "茶韵山林", int(hgt * 0.13), (246, 232, 202, 255), True, "mm")
        draw_text(d, (cx, cy + hgt * 0.21), "古树茶礼", int(hgt * 0.085), (222, 196, 148, 255), False, "mm")


def product_cover(product, category, out_path):
    palette = category["palette"]
    accent = hex_rgb(category["accent"])
    dark_bg = category["dark"]
    img = gradient((900, 900), palette)
    img = soft_noise(img, 1100, seed=zlib.crc32(product["slug"].encode()) & 0xFFFF)

    def paint(layer):
        d = ImageDraw.Draw(layer)
        # large translucent glow
        d.ellipse((-160, -220, 620, 560), fill=(255, 244, 218, 26))
        d.ellipse((520, 40, 1100, 620), fill=(255, 244, 218, 18))
        # fine rings
        for r in (150, 230, 310, 390):
            d.ellipse((440 - r, 420 - r, 440 + r, 420 + r), outline=accent + (18,), width=2)
        mountain_band(layer, 900, 900, 690, 130, (12, 30, 22, 100), seed=4, peaks=5)
        mountain_band(layer, 900, 900, 760, 90, (12, 30, 22, 130), seed=9, peaks=4)
        # category chip
        chip_text = f"{category['name']} · 古树"
        chip_font = font(24, False)
        tw = d.textbbox((0, 0), chip_text, font=chip_font)[2]
        d.rounded_rectangle((56, 46, 56 + tw + 46, 96), radius=25, fill=(12, 28, 20, 120), outline=accent + (120,), width=1)
        d.text((56 + 23, 71), chip_text, font=chip_font, fill=(240, 228, 200, 235), anchor="lm")
        # brand top right
        brand_color = (240, 228, 200, 210) if dark_bg else (36, 58, 44, 215)
        d.text((838, 72), "茶韵山林", font=font(30, False), fill=brand_color, anchor="rm")
        # vessel
        vessel(layer, product["vessel"], 430, 430, 380, accent, dark_bg)
        # vertical short name
        text_color = (247, 238, 216, 245) if dark_bg else (31, 52, 40, 245)
        name_chars = list(product["short"])
        start_y = 250 - max(0, len(name_chars) - 4) * 20
        for i, ch in enumerate(name_chars):
            d.text((778, start_y + i * 78), ch, font=font(62), fill=text_color, anchor="mm")
        d.line((820, 250, 820, 250 + len(name_chars) * 78 - 20), fill=accent + (180,), width=2)
        # bottom info
        d.line((56, 786, 620, 786), fill=accent + (110,), width=2)
        d.text((56, 810), product["note"], font=font(26, False), fill=(238, 226, 198, 210), anchor="la")
        d.text((56, 850), "云南 · 古树纯料", font=font(22, False), fill=(224, 208, 176, 180), anchor="la")
        draw_seal(d, 806, 826, 42, accent, accent, bg=(14, 30, 21, 230))

    img = overlay(img, paint)
    img.convert("RGB").save(out_path, quality=88, optimize=True)


def product_detail(product, category, out_path):
    palette = category["palette"]
    accent = hex_rgb(category["accent"])
    dark_bg = category["dark"]
    img = gradient((900, 900), [palette[1], palette[0], palette[1]])
    img = soft_noise(img, 1200, seed=(zlib.crc32(product["slug"].encode()) >> 4) & 0xFFFF)

    def paint(layer):
        d = ImageDraw.Draw(layer)
        for i in range(6):
            r = 220 + i * 78
            d.ellipse((450 - r, 380 - r, 450 + r, 380 + r), outline=accent + (20 + i * 5,), width=2)
        # leaves
        for cx, cy, ang, scale, alpha in ((190, 640, -30, 1.0, 50), (700, 700, 28, 1.25, 38), (730, 210, 70, 0.8, 30)):
            leaf = Image.new("RGBA", (360, 180), (0, 0, 0, 0))
            ld = ImageDraw.Draw(leaf)
            ld.ellipse((10, 20, 340, 150), fill=(210, 226, 190, alpha))
            ld.line((30, 90, 320, 90), fill=(230, 240, 210, alpha + 20), width=2)
            leaf = leaf.rotate(ang, expand=True)
            layer.alpha_composite(leaf, (int(cx - leaf.width / 2), int(cy - leaf.height / 2)))
        mountain_band(layer, 900, 900, 780, 110, (10, 26, 18, 90), seed=12, peaks=4)
        text_color = (247, 238, 216, 245) if dark_bg else (31, 52, 40, 245)
        d.text((450, 352), "一 山 一 味", font=font(70), fill=text_color, anchor="mm")
        d.line((280, 430, 620, 430), fill=accent + (150,), width=2)
        d.text((450, 470), "古树纯料 · 山野气韵", font=font(30, False), fill=(232, 218, 186, 210), anchor="mm")
        d.text((450, 760), product["name"], font=font(38), fill=text_color, anchor="mm")
        d.text((450, 812), "茶韵山林 · 云南", font=font(24, False), fill=(224, 208, 176, 190), anchor="mm")
        draw_seal(d, 450, 660, 46, accent, accent, bg=(12, 28, 20, 120))

    overlay(img, paint).convert("RGB").save(out_path, quality=88, optimize=True)


def banner(item, out_path):
    palette = item["palette"]
    accent = hex_rgb(item["accent"])
    img = gradient((1500, 700), palette)
    img = soft_noise(img, 1400, seed=zlib.crc32(item["slug"].encode()) & 0xFFFF)

    def paint(layer):
        d = ImageDraw.Draw(layer)
        # sun / glow
        d.ellipse((1010, 90, 1330, 410), fill=(255, 236, 194, 34))
        d.ellipse((1080, 160, 1260, 340), fill=accent + (60,))
        # layered mountains
        mountain_band(layer, 1500, 700, 470, 170, (10, 26, 18, 120), seed=21, peaks=7)
        mountain_band(layer, 1500, 700, 540, 120, (8, 22, 15, 160), seed=33, peaks=6)
        mountain_band(layer, 1500, 700, 610, 80, (6, 18, 12, 200), seed=44, peaks=5)
        if item["scene"] == "gift":
            vessel(layer, "gift", 1140, 400, 320, accent, True)
        elif item["scene"] == "sun":
            vessel(layer, "canister", 1145, 415, 300, accent, True)
        else:
            d.ellipse((1110, 300, 1260, 450), outline=accent + (150,), width=3)
            draw_seal(d, 1185, 375, 64, accent, accent, bg=(10, 26, 18, 170))
        # The banner image is artwork only. Title / subtitle are rendered by
        # the mini program (and editable in the admin), so baking text here
        # would duplicate it on the home page.
        # A soft left wash keeps overlaid copy legible.
        left_wash = Image.new("RGBA", (1500, 700), (0, 0, 0, 0))
        wash = ImageDraw.Draw(left_wash)
        for x in range(0, 900, 4):
            alpha = int(96 * (1 - x / 900))
            wash.rectangle((x, 0, x + 4, 700), fill=(8, 20, 13, alpha))
        layer.alpha_composite(left_wash)
        # subtle vignette
        d.rectangle((0, 640, 1500, 700), fill=(5, 16, 10, 60))

    overlay(img, paint).convert("RGB").save(out_path, quality=88, optimize=True)


def category_tile(category, out_path):
    size = 320
    palette = category["palette"]
    accent = hex_rgb(category["accent"])
    is_dark = category["dark"]
    img = gradient((size, size), [palette[0], palette[1], palette[2]]).convert("RGBA")
    img = soft_noise(img, 400, seed=zlib.crc32(category["slug"].encode()) & 0xFFFF)

    # Corner highlights are alpha-composited onto a separate layer. Drawing
    # them straight onto the tile would overwrite the pixel alpha and punch
    # near-transparent holes in the corners, which made the cream glyph
    # disappear over the cream page background.
    def paint(layer):
        d = ImageDraw.Draw(layer)
        d.ellipse((150, -70, 380, 160), fill=accent + (30,))
        d.ellipse((-100, 180, 150, 430), fill=(255, 244, 218, 20))

    img = overlay(img, paint)

    # Soft radial scrim behind the glyph so it stays high-contrast even where
    # the gradient is at its lightest. The category name is rendered as text
    # under the tile by the mini program, so the artwork carries only the
    # glyph (no baked caption to duplicate or blur at 92rpx).
    scrim = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shade = (8, 20, 14) if is_dark else (255, 252, 244)
    ImageDraw.Draw(scrim).ellipse((14, 14, 306, 306), fill=shade + (72 if is_dark else 128,))
    img = Image.alpha_composite(img, scrim.filter(ImageFilter.GaussianBlur(44)))

    text_color = (248, 240, 221, 255) if is_dark else (29, 49, 38, 255)

    def ink(layer):
        d = ImageDraw.Draw(layer)
        d.text((160, 160), category["char"], font=font(112), fill=text_color, anchor="mm")
        d.rounded_rectangle((6, 6, size - 6, size - 6), radius=44, outline=accent + (150,), width=2)

    img = overlay(img, ink)
    img.putalpha(rounded_mask((size, size), 44))
    img.resize((160, 160), Image.LANCZOS).save(out_path, optimize=True)


def draw_tab_icon(kind: str, active: bool, out_path):
    s = 324
    color = (35, 64, 46, 255) if active else (139, 131, 119, 255)
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def p(v):
        return v * 4

    w = 20
    if kind == "home":
        d.line([(p(12), p(38)), (p(40.5), p(14)), (p(69), p(38))], fill=color, width=w, joint="curve")
        d.rounded_rectangle((p(19), p(35), p(62), p(70)), radius=p(3), outline=color, width=w)
        d.line([(p(34), p(70)), (p(34), p(52)), (p(47), p(52)), (p(47), p(70))], fill=color, width=w - 4, joint="curve")
    elif kind == "category":
        for x1, y1, x2, y2 in ((13, 13, 36, 36), (45, 13, 68, 36), (13, 45, 36, 68), (45, 45, 68, 68)):
            d.rounded_rectangle((p(x1), p(y1), p(x2), p(y2)), radius=p(5), outline=color, width=w)
    elif kind == "cart":
        d.line([(p(9), p(17)), (p(19), p(17)), (p(27), p(50)), (p(64), p(50))], fill=color, width=w, joint="curve")
        d.line([(p(22), p(26)), (p(68), p(26)), (p(61), p(50)), (p(28), p(50))], fill=color, width=w, joint="curve")
        d.ellipse((p(28), p(60), p(37), p(69)), fill=color)
        d.ellipse((p(55), p(60), p(64), p(69)), fill=color)
    elif kind == "user":
        d.ellipse((p(29), p(13), p(52), p(36)), outline=color, width=w)
        d.arc((p(15), p(42), p(66), p(92)), 195, 345, fill=color, width=w)
        d.line([(p(20), p(66)), (p(20), p(74))], fill=color, width=w)
        d.line([(p(61), p(66)), (p(61), p(74))], fill=color, width=w)
    img.resize((81, 81), Image.LANCZOS).save(out_path, optimize=True)


def logo(out_path, size=400, transparent=True):
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if not transparent:
        d.rectangle((0, 0, s, s), fill=CREAM + (255,))
    cx = cy = s // 2
    r = int(s * 0.44)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(24, 46, 33, 255))
    d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=GOLD + (255,), width=max(2, s // 80))
    r2 = int(r * 0.80)
    d.ellipse((cx - r2, cy - r2, cx + r2, cy + r2), outline=(216, 194, 144, 130), width=max(1, s // 160))
    d.text((cx, cy - int(r * 0.15)), "茶", font=font(int(s * 0.36)), fill=(226, 204, 158, 255), anchor="mm")
    d.text((cx, cy + int(r * 0.45)), "茶 韵 山 林", font=font(int(s * 0.085), False), fill=(238, 226, 198, 230), anchor="mm")
    img.resize((size, size), Image.LANCZOS).save(out_path, optimize=True)


def placeholder(out_path, size=600):
    img = Image.new("RGB", (size, size), CREAM)
    d = ImageDraw.Draw(img)
    cx = cy = size // 2
    r = int(size * 0.22)
    d.ellipse((cx - r, cy - r - 30, cx + r, cy + r - 30), fill=(30, 58, 42))
    d.text((cx, cy - 34), "茶", font=font(int(r * 0.9)), fill=(226, 204, 158), anchor="mm")
    d.text((cx, cy + int(r * 0.95)), "茶韵山林", font=font(int(size * 0.05), False), fill=(90, 98, 88), anchor="mm")
    d.text((cx, cy + int(r * 1.35)), "图片加载中", font=font(int(size * 0.035), False), fill=(150, 142, 128), anchor="mm")
    img.save(out_path, quality=90, optimize=True)


def main():
    out_products = ROOT / "server" / "public" / "images" / "products"
    out_categories = ROOT / "server" / "public" / "images" / "categories"
    out_banners = ROOT / "server" / "public" / "images" / "banners"
    out_tabbar = ROOT / "miniprogram" / "images" / "tabbar"
    out_mp_images = ROOT / "miniprogram" / "images"
    for p in (out_products, out_categories, out_banners, out_tabbar, out_mp_images):
        p.mkdir(parents=True, exist_ok=True)

    cats = {c["slug"]: c for c in MANIFEST["categories"]}
    for cat in MANIFEST["categories"]:
        category_tile(cat, out_categories / f"{cat['slug']}.png")

    for product in MANIFEST["products"]:
        cat = cats[product["category"]]
        product_cover(product, cat, out_products / f"{product['slug']}.jpg")
        product_detail(product, cat, out_products / f"{product['slug']}-detail.jpg")

    for item in MANIFEST["banners"]:
        banner(item, out_banners / f"{item['slug']}.jpg")

    for kind in ("home", "category", "cart", "user"):
        draw_tab_icon(kind, False, out_tabbar / f"{kind}.png")
        draw_tab_icon(kind, True, out_tabbar / f"{kind}-active.png")

    logo(ROOT / "server" / "public" / "images" / "logo.png")
    logo(out_mp_images / "logo.png", 240)
    placeholder(ROOT / "server" / "public" / "images" / "placeholder.jpg")
    placeholder(out_mp_images / "placeholder.png", 480)

    total = 0
    for folder in (out_products, out_categories, out_banners, out_tabbar, out_mp_images, ROOT / "server" / "public" / "images"):
        for f in folder.glob("*"):
            if f.is_file():
                total += f.stat().st_size
    print(f"Generated assets for {len(MANIFEST['products'])} products, "
          f"{len(MANIFEST['categories'])} categories, {len(MANIFEST['banners'])} banners.")
    print(f"Total image size: {total / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    main()
