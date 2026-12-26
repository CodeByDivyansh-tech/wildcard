"""
Make the still picture of the homepage table from the 3D scene itself, so the
picture and the 3D view line up exactly. Run it again after changing
apps/web/src/three/table, then rebuild. Also prints where each game sits, for
SPOTS in apps/web/src/design/GameTable.tsx.

Run (site open somewhere, see README): python3 tests/capture_table.py --base http://localhost:3100/
Writes apps/web/public/table.webp and table-s.webp
"""
import argparse, io, os
from PIL import Image
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "../apps/web/public"))
args = ap.parse_args()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1440, "height": 1100})
    pg.add_init_script("localStorage.setItem('toli.table', 'full'); sessionStorage.setItem('toli.tableSeen', '1')")
    pg.goto(args.base)
    pg.wait_for_selector("[data-live='1']", timeout=90000)
    # Everything but the canvas goes away; the canvas grows to twice the final size.
    pg.add_style_tag(content="html, body, body * { background: transparent !important } body *:not(:has(canvas)):not(canvas) { visibility: hidden !important }")
    pg.evaluate("() => { const c = document.querySelector('[data-testid=game-table] canvas'); document.body.appendChild(c); c.style.cssText = 'position:fixed;left:0;top:0;width:1300px;height:1000px;opacity:1;z-index:999'; wildcardTable.resize(1300, 1000) }")
    pg.wait_for_timeout(1500)
    print({k: [round(x, 1) for x in v] for k, v in pg.evaluate("Object.fromEntries(['party','carrom','pool','ludo','race'].map(k => [k, wildcardTable.bounds(k)]))").items()})
    img = Image.open(io.BytesIO(pg.screenshot(omit_background=True, clip={"x": 0, "y": 0, "width": 1300, "height": 1000}))).convert("RGBA")
    b.close()

print("corner alpha", img.getpixel((4, 4))[3], "middle alpha", img.getpixel((650, 520))[3])
for name, w, q in (("table.webp", 1200, 62), ("table-s.webp", 720, 72)):
    path = os.path.join(args.out, name)
    img.resize((w, round(w / 1.3)), Image.LANCZOS).save(path, "WEBP", quality=q, method=6, alpha_quality=80)
    print(name, os.path.getsize(path) // 1024, "KB")
