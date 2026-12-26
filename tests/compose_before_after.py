"""
Puts a "before" and an "after" screenshot side by side with labels.

  python3 tests/compose_before_after.py BEFORE.png AFTER.png OUT.png "Title"
  python3 tests/compose_before_after.py --pairs pairs.json   ([[before, after, out, title], ...])
"""
import json, sys
from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(n):
    try:
        return ImageFont.truetype(FONT, n)
    except OSError:
        return ImageFont.load_default()


def compose(before, after, out, title, max_h=1100):
    a, b = Image.open(before).convert("RGB"), Image.open(after).convert("RGB")
    h = min(max_h, max(a.height, b.height))
    def fit(im):
        s = h / im.height
        return im.resize((max(1, int(im.width * s)), h), Image.LANCZOS)
    a, b = fit(a), fit(b)
    pad, head, lab = 24, 70, 46
    W = a.width + b.width + pad * 3
    H = head + lab + h + pad
    canvas = Image.new("RGB", (W, H), (245, 243, 237))
    d = ImageDraw.Draw(canvas)
    d.text((pad, 20), title, fill=(36, 40, 36), font=font(28))
    for x, im, text, col in ((pad, a, "BEFORE (old build)", (196, 48, 44)), (pad * 2 + a.width, b, "AFTER (current build)", (49, 92, 69))):
        d.rounded_rectangle((x, head, x + 330, head + 36), 10, fill=col)
        d.text((x + 12, head + 6), text, fill=(255, 255, 255), font=font(20))
        canvas.paste(im, (x, head + lab))
        d.rectangle((x - 1, head + lab - 1, x + im.width, head + lab + h), outline=(201, 192, 170), width=2)
    canvas.save(out, optimize=False)


if __name__ == "__main__":
    if sys.argv[1] == "--pairs":
        for before, after, out, title in json.load(open(sys.argv[2])):
            compose(before, after, out, title)
            print(out)
    else:
        compose(*sys.argv[1:5])
