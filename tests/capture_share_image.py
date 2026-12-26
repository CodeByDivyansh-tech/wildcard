"""
Makes the picture people see when a Wildcard link is pasted into WhatsApp:
apps/web/public/share.jpg, 1200x630. It is put together from the site's own
logo, type, background and covers, so it always matches the real site.

Run (server up on 3100): python3 tests/capture_share_image.py
"""
import io, os
from PIL import Image
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3100/")
OUT = "apps/web/public/share.jpg"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.goto(BASE)
    pg.wait_for_selector("canvas[data-ready='1']")
    pg.wait_for_function("[...document.querySelectorAll('.marquee img')].slice(0, 6).every(i => i.complete && i.naturalWidth)")
    pg.wait_for_timeout(2500)
    # The real first screen, with one plain line in place of the buttons.
    pg.add_style_tag(content=".marquee > div { animation: none !important; transform: translateX(-70px) } header nav, header button, .hero-with { display: none !important } header { background: none !important }")
    pg.evaluate("""() => {
      const box = document.querySelector('[data-testid=cta-create]').parentElement.parentElement;
      box.innerHTML = '<p style="text-align:center;font-size:36px;font-weight:700;line-height:1.2">Tap to join. No app, no sign-up.</p>';
      document.querySelector('.hero-big').style.fontSize = '150px';
    }""")
    pg.wait_for_timeout(500)
    im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    im.save(OUT, quality=86, optimize=True)
    print(OUT, im.size, os.path.getsize(OUT) // 1024, "KB")
    b.close()
