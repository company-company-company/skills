"""Generate silent brand clips and PNGs from a local JSON brief."""
import argparse
import json
from pathlib import Path
import subprocess
from PIL import Image, ImageColor, ImageDraw, ImageFont, ImageOps

SIZES = {"wide": (1920, 1080), "feed": (1080, 1350),
         "vertical": (1080, 1920), "square": (1080, 1080)}


def ease(x):
    return 1 - (1 - max(0, min(1, x))) ** 4


def contrast(a, b):
    def luminance(rgb):
        def linear(x):
            return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
        return sum(linear(c / 255) * k for c, k in zip(rgb, (.2126, .7152, .0722)))
    low, high = sorted([luminance(a), luminance(b)])
    return (high + .05) / (low + .05)


def draw_cards(conf, base, size):
    w, h = size
    bg, fg, accent = [ImageColor.getrgb(conf[k]) for k in ("background", "foreground", "accent")]
    if any(len(c) != 3 for c in [bg, fg, accent]):
        raise ValueError("Use opaque RGB colours")
    if min(contrast(bg, c) for c in (fg, accent)) < 4.5:
        raise ValueError("Increase text contrast against the background to at least 4.5")
    width = int(w * (.85 if w >= h else .78))
    cx = int(w * (.5 if h <= w else .47))
    cy = int(h * .46)

    def text(key, maximum):
        value = conf[key].strip()
        if not value or len(value) > 120 or "\n" in value:
            raise ValueError("Use a short single line for " + key)
        for px in range(maximum, 37, -2):
            font = (ImageFont.truetype(str(base / conf["font"]), px) if conf.get("font")
                    else ImageFont.load_default(size=px))
            x, y, right, bottom = font.getbbox(value)
            if right-x <= width and bottom-y <= maximum:
                mask = Image.new("L", (right-x, bottom-y))
                ImageDraw.Draw(mask).text((-x, -y), value, font=font, fill=255)
                if mask.getbbox():
                    return mask
        raise ValueError("Shorten " + key + " or choose a narrower font")

    setup, payoff = text("setup", 142), text("payoff", 168)
    address, caption = text("address", 92), text("caption", 56)
    logo = None
    if conf.get("logo"):
        logo = Image.open(base / conf["logo"]).convert("RGBA")
        logo.thumbnail((width, 310), Image.Resampling.LANCZOS)
    else:
        brand = text("brand", 190)
    source = None
    if conf.get("last_frame"):
        source = ImageOps.fit(ImageOps.exif_transpose(Image.open(base / conf["last_frame"])).convert("RGB"), size)

    def frame(kind, i):
        im = Image.new("RGB", size, bg)

        def place(mask, y, color, dx=0):
            im.paste(color, (cx-mask.width//2+dx, y-mask.height//2,
                             cx-mask.width//2+dx+mask.width, y-mask.height//2+mask.height), mask)

        if kind == "intro":
            place(setup, cy-94, fg)
            place(payoff, cy+86, accent, int(w*(1-ease((i-4)/14))))
            return im
        y = cy-94+int(94*(1-ease((i-6)/16)))
        if logo is None:
            place(brand, y, fg)
        else:
            im.paste(logo, (cx-logo.width//2, y-logo.height//2), logo)
        place(caption, cy+124, fg)
        place(address, cy+235, accent)
        if i < 22:
            for band in range(12):
                a, b = h*band//12, h*(band+1)//12
                cut = int(w*ease((i-band%4)/18))
                if cut < w:
                    box = (cut, a, w, b)
                    if source:
                        im.paste(source.crop(box), (cut, a))
                    else:
                        im.paste(accent, box)
        return im
    return frame


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brief", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--format", choices=[*SIZES, "all"], default="all")
    p.add_argument("--still", action="store_true")
    args = p.parse_args()
    conf = json.loads(args.brief.read_text(encoding="utf-8"))
    args.output.mkdir(parents=True, exist_ok=False)
    for fmt, size in SIZES.items():
        if args.format not in (fmt, "all"):
            continue
        frame = draw_cards(conf, args.brief.parent, size)
        for kind, count in [("intro", 105), ("outro", 135)]:
            target = args.output / f"{kind}-{fmt}"
            final = frame(kind, count-1)
            final.save(target.with_suffix(".png"))
            command = ["ffmpeg", "-n", "-v", "error", "-f", "rawvideo", "-s",
                       "%dx%d" % size, "-pix_fmt", "rgb24", "-r", "30", "-i", "-",
                       "-c:v", "libx264", "-crf", "16", "-preset", "veryfast",
                       "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(target.with_suffix(".mp4"))]
            with subprocess.Popen(command, stdin=subprocess.PIPE) as proc:
                still = final.tobytes()
                for i in range(count):
                    proc.stdin.write(still if args.still or i >= 22 else frame(kind, i).tobytes())
            if proc.returncode:
                raise RuntimeError(f"Encoding failed for {target}")


if __name__ == "__main__":
    main()
