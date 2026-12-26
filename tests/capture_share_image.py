"""
Makes the picture people see when a Wildcard link is pasted into WhatsApp:
apps/web/public/share.jpg, 1200x630. It is put together from the site's own
logo, type and game table, so it always matches the real site.

Run (server up on 3100): python3 tests/capture_share_image.py
"""
import io, os
from PIL import Image
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3100/")
OUT = "apps/web/public/share.jpg"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.goto(BASE)
    pg.wait_for_selector("header a svg")
    pg.evaluate("""() => {
      const logo = document.querySelector('header a svg').cloneNode(true);
      logo.setAttribute('width', 70); logo.setAttribute('height', 82);
      const d = document.createElement('div');
      d.dataset.theme = 'dark';
      d.style.cssText = 'position:fixed;inset:0;z-index:999;background:var(--bg);overflow:hidden;font-family:var(--font-display);color:var(--ink)';
      d.innerHTML = '<img src="table.webp" style="position:absolute;right:-24px;top:26px;width:770px"><div style="position:absolute;left:56px;top:104px;width:430px"><div id="mk" style="display:flex;align-items:center;gap:16px;font-size:44px;font-weight:800"></div><div style="margin-top:46px;font-size:76px;line-height:.98;font-weight:800;letter-spacing:-.015em">Game night in a link</div><div style="margin-top:28px;font-size:31px;line-height:1.3;font-weight:500;color:var(--ink-2)">Tap to join. No app, no sign-up.</div></div>';
      d.querySelector('#mk').append(logo, 'Wildcard'); document.body.append(d);
    }""")
    pg.wait_for_function("[...document.images].at(-1).complete")
    pg.wait_for_timeout(500)
    im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    im.save(OUT, quality=86, optimize=True)
    print(OUT, im.size, os.path.getsize(OUT) // 1024, "KB")
    b.close()
