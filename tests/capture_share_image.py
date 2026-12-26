"""
Makes the picture people see when a Wildcard link is pasted into WhatsApp:
apps/web/public/share.jpg, 1200x630. It is put together from the site's own
logo, type and hand of cards, so it always matches the real site.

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
    pg.wait_for_selector("[data-testid=hand] img")
    pg.wait_for_timeout(1200)
    pg.evaluate("""() => {
      const hand = document.querySelector('[data-testid=hand]').cloneNode(true), logo = document.querySelector('header a svg').cloneNode(true);
      hand.style.cssText = 'position:absolute;right:52px;top:128px;width:510px;max-width:none;margin:0';
      hand.querySelectorAll('li').forEach(l => l.style.animation = 'none');
      logo.setAttribute('width', 82); logo.setAttribute('height', 96);
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;inset:0;z-index:999;background:var(--bg);overflow:hidden;font-family:var(--font-display);color:var(--ink)';
      d.innerHTML = '<div style="position:absolute;left:64px;top:112px;width:520px"><div id="mk" style="display:flex;align-items:center;gap:18px;font-size:50px;font-weight:800"></div><div style="margin-top:44px;font-size:82px;line-height:.98;font-weight:800;letter-spacing:-.015em">Game night in a link</div><div style="margin-top:28px;font-size:33px;line-height:1.3;font-weight:500;color:var(--ink-2)">Tap to join. No app, no sign-up.</div></div>';
      d.querySelector('#mk').append(logo, 'Wildcard'); d.append(hand); document.body.append(d);
    }""")
    pg.wait_for_timeout(500)
    im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    im.save(OUT, quality=86, optimize=True)
    print(OUT, im.size, os.path.getsize(OUT) // 1024, "KB")
    b.close()
