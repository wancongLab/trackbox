#!/usr/bin/env python3
"""Generate the reproducible Trackbox v0.1.8 warm-paper cassette icon."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

BASE = 1024
SS = 2
S = BASE * SS


def px(v: float) -> int:
    return int(round(v * SS))


def rounded_mask(bbox, radius):
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([px(v) for v in bbox], radius=px(radius), fill=255)
    return m


def linear_layer(bbox, top, bottom, radius):
    x0, y0, x1, y1 = [px(v) for v in bbox]
    w, h = x1 - x0, y1 - y0
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    a = np.array(top, dtype=np.float32)[None, None, :]
    b = np.array(bottom, dtype=np.float32)[None, None, :]
    arr = np.repeat(a * (1 - t) + b * t, w, axis=1).astype(np.uint8)
    mask = rounded_mask(bbox, radius)
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    layer.paste(Image.fromarray(arr, "RGB").convert("RGBA"), (x0, y0), mask.crop((x0, y0, x1, y1)))
    return layer


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--master", required=True)
    args = ap.parse_args()

    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    u, v = xx / S, yy / S
    top = np.array([216, 92, 69], dtype=np.float32)
    bottom = np.array([142, 45, 34], dtype=np.float32)
    t = np.clip((v * 0.78 + u * 0.22), 0, 1)[..., None]
    rgb = top * (1 - t) + bottom * t
    glow = np.exp(-(((u - 0.24) / 0.42) ** 2 + ((v - 0.12) / 0.34) ** 2))[..., None]
    rgb = np.clip(rgb + glow * np.array([24, 22, 18], dtype=np.float32), 0, 255).astype(np.uint8)
    bg = Image.fromarray(rgb, "RGB").convert("RGBA")
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=px(228), fill=255)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.paste(bg, (0, 0), mask)

    hi = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(hi).rounded_rectangle(
        [px(5), px(5), S - px(5), S - px(5)], radius=px(223),
        outline=(255, 236, 218, 44), width=px(2),
    )
    canvas = Image.alpha_composite(canvas, hi)

    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [px(148), px(328), px(884), px(756)], radius=px(76), fill=(49, 22, 15, 150),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(px(26)))
    canvas = Image.alpha_composite(canvas, shadow)

    body = linear_layer([136, 286, 888, 718], (252, 240, 225), (233, 211, 185), 76)
    canvas = Image.alpha_composite(canvas, body)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle([px(137), px(287), px(887), px(717)], radius=px(75),
                           outline=(118, 73, 48, 44), width=px(2))
    draw.line([(px(206), px(298)), (px(818), px(298))], fill=(255, 251, 244, 120), width=px(3))

    plate = linear_layer([218, 344, 806, 500], (62, 47, 39), (32, 24, 21), 30)
    canvas = Image.alpha_composite(canvas, plate)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle([px(219), px(345), px(805), px(499)], radius=px(29),
                           outline=(255, 236, 215, 26), width=px(2))

    font_path = "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf"
    font = ImageFont.truetype(font_path, px(86))
    text = "TRACKBOX"
    tracking = px(12)
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + tracking * (len(text) - 1)
    x = (S - total) / 2
    bbox = draw.textbbox((0, 0), text, font=font)
    y = px(422) - (bbox[1] + bbox[3]) / 2
    for ch, w in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=(251, 239, 223, 250))
        x += w + tracking
    draw.line([(px(246), px(482)), (px(778), px(482))], fill=(255, 240, 218, 22), width=px(2))

    for cx in (370, 654):
        cy = 604
        draw.ellipse([px(cx - 64), px(cy - 64), px(cx + 64), px(cy + 64)], fill=(40, 30, 26, 255))
        draw.ellipse([px(cx - 63), px(cy - 63), px(cx + 63), px(cy + 63)],
                     outline=(255, 239, 219, 28), width=px(2))
        draw.ellipse([px(cx - 43), px(cy - 43), px(cx + 43), px(cy + 43)], fill=(242, 225, 204, 255))
        draw.ellipse([px(cx - 20), px(cy - 20), px(cx + 20), px(cy + 20)], fill=(190, 67, 48, 255))
        draw.ellipse([px(cx - 7), px(cy - 7), px(cx + 7), px(cy + 7)], fill=(40, 29, 24, 255))

    for sx, sy in ((176, 672), (848, 672)):
        draw.ellipse([px(sx - 4), px(sy - 4), px(sx + 4), px(sy + 4)], fill=(128, 92, 67, 90))

    out = canvas.resize((BASE, BASE), Image.Resampling.LANCZOS)
    path = Path(args.master)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path, optimize=True)
    print(f"saved {path} {out.size}")


if __name__ == "__main__":
    main()
