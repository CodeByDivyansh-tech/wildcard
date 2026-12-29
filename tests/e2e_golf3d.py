"""
Mini Golf in 3D, in real browsers: the picture appears, dragging on it aims
and putts, a whole hole can be played, and the flat drawing takes over where
3D isn't possible.

Run: python3 tests/e2e_golf3d.py [--fast URL] [--chrome PATH] [--shots DIR]
"""
import argparse, os, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-golf")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
GL = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
results, errors = [], []
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED")
SEEN = "[data-testid=golf-fit] canvas[data-view='3d'][data-ready=true]"


def check(name):
    def wrap(fn):
        t0 = time.time()
        try:
            d = fn() or ""
            results.append(True)
            print(f"PASS  {name}  {d} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append(False)
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:500]}", flush=True)
            traceback.print_exc()
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=GL)

    def person(w=390, h=844, store=None, b=None):
        phone = w < 700 or h < 500
        c = (b or browser).new_context(viewport={"width": w, "height": h}, is_mobile=phone, has_touch=phone)
        for k, v in (store or {}).items():
            c.add_init_script(f"try{{localStorage.setItem({k!r},{v!r})}}catch(e){{}}")
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        return pg

    def colours(pg, sel="[data-testid=golf-fit] canvas"):
        """How many different colours the picture holds: an empty one has a handful."""
        import io
        from PIL import Image
        im = Image.open(io.BytesIO(pg.locator(sel).screenshot())).convert("RGB").resize((120, 160))
        return len({(r >> 4, g >> 4, b >> 4) for r, g, b in im.getdata()})

    @check("1. The three courses appear in 3D on a phone")
    def _():
        pg = person()
        pg.goto(BASE + "#/arcade/golf")
        out = []
        for i in range(3):
            pg.locator("[data-testid=golf-courses] [role=radio]").nth(i).click()
            pg.wait_for_selector(SEEN, timeout=40000)
            pg.wait_for_timeout(2500)
            out.append(colours(pg))
            pg.screenshot(path=f"{args.shots}/phone-{i + 1}.png")
        assert min(out) > 60, out
        assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
        pg.context.close()
        return f"colours {out}"

    @check("2. Dragging back from the ball aims, and letting go putts")
    def _():
        pg = person()
        pg.goto(BASE + "#/arcade/golf")
        pg.wait_for_selector(SEEN, timeout=40000)
        pg.wait_for_timeout(2000)
        b = pg.locator("[data-testid=golf-fit] canvas").bounding_box()
        x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] * 0.87
        m = pg.mouse
        m.move(x, y); m.down(); m.move(x, y + 30, steps=4)
        weak = pg.locator("[aria-label=Power]").inner_text()
        m.move(x, y + 70, steps=5)
        firm = pg.locator("[aria-label=Power]").inner_text()
        pg.screenshot(path=f"{args.shots}/aiming.png")
        assert int(firm[:-1]) > int(weak[:-1]) > 0, (weak, firm)
        m.up()
        pg.wait_for_function("document.querySelector('[data-testid=golf-strokes]').textContent.includes('Stroke 1')")
        pg.wait_for_timeout(300)
        pg.screenshot(path=f"{args.shots}/rolling.png")
        pg.context.close()
        return f"power {weak} then {firm}"

    @check("3. A whole hole played in 3D on a laptop, then the next one is set out")
    def _():
        pg = person(1280, 760)
        pg.goto(BASE + "#/arcade/golf")
        pg.wait_for_selector(SEEN, timeout=40000)
        pg.fill("[data-testid=golf-power]", "0.62")
        end = time.time() + 90
        while time.time() < end and not pg.locator("[data-testid=golf-hole-done]").count():
            if pg.locator("[data-testid=golf-putt]:enabled").count():
                pg.click("[data-testid=golf-putt]", timeout=2000)
            pg.wait_for_timeout(300)
        said = pg.inner_text("[data-testid=golf-hole-done]").replace("\n", " · ")
        pg.screenshot(path=f"{args.shots}/holed.png")
        pg.click("[data-testid=golf-next]")
        pg.wait_for_selector(SEEN, timeout=20000)
        pg.wait_for_timeout(2500)
        pg.screenshot(path=f"{args.shots}/laptop-2.png")
        assert colours(pg) > 60
        pg.context.close()
        return said

    @check("4. The flat course where 3D can't be drawn, and in low-data mode")
    def _():
        plain = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--disable-gpu", "--disable-3d-apis"])
        for b, store in ((plain, None), (None, {"toli.lowData": "1"})):
            pg = person(store=store, b=b)
            pg.goto(BASE + "#/arcade/golf")
            pg.wait_for_selector("[data-testid=golf-fit] canvas[data-view=flat]", timeout=20000)
            pg.click("[data-testid=golf-putt]")
            pg.wait_for_function("document.querySelector('[data-testid=golf-strokes]').textContent.includes('Stroke 1')", timeout=8000)
            pg.context.close()
        plain.close()

    @check("5. If the course files can't be fetched, the flat course takes over")
    def _():
        pg = person()
        pg.route("**/golf/*.bin", lambda r: r.abort())
        pg.goto(BASE + "#/arcade/golf")
        pg.wait_for_selector("[data-testid=golf-fit] canvas[data-view=flat]", timeout=20000)
        pg.click("[data-testid=golf-putt]")
        pg.wait_for_function("document.querySelector('[data-testid=golf-strokes]').textContent.includes('Stroke 1')", timeout=8000)
        pg.context.close()
        errors[:] = [e for e in errors if "ERR_FAILED" not in e]

    @check("6. Leaving and coming back ten times leaves nothing behind")
    def _():
        pg = person()
        for _ in range(10):
            pg.goto(BASE + "#/arcade/golf")
            pg.wait_for_selector(SEEN, timeout=40000)
            pg.goto(BASE + "#/games")
            pg.wait_for_timeout(250)
        pg.goto(BASE + "#/arcade/golf")
        pg.wait_for_selector(SEEN, timeout=40000)
        pg.wait_for_timeout(1500)
        assert colours(pg) > 60
        pg.context.close()

    print("errors:", errors[:6])
    results.append(not errors)
print(f"{sum(results)}/{len(results)}")
raise SystemExit(0 if all(results) else 1)
