"""
The homepage: moving background, animated headline, glowing cards, passing games.

Run (server up, see README): python3 tests/e2e_home.py
Screenshots and results: tests/shots-home/
"""
import argparse, io, json, os, re, time, traceback
from PIL import Image
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-home")
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.base.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
results = []


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(tuple(x + "." for x in args.only.split(","))):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append((name, True, d))
            print(f"PASS  {name}  {d} ({time.time() - t0:.1f}s)", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:900]}"))
            print(f"FAIL  {name}  {str(e)[:900]}", flush=True)
            if not isinstance(e, AssertionError):
                traceback.print_exc()
        return fn
    return wrap


def lum(c):
    f = [v / 255 for v in c[:3]]
    f = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in f]
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]


ratio = lambda a, b: (max(a, b) + 0.05) / (min(a, b) + 0.05)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    errors = []

    def person(w=1440, h=900, **kw):
        c = b.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700, **kw)
        pg = c.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        pg.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" and "404" not in m.text else None)
        return pg

    def guest(pg, name="Asha"):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    @check("H1. Every way to start works: friends, solo, a code, a passing game, a picked game, the hand")
    def _():
        pg = person(); pg.goto(BASE)
        pg.click("[data-testid=cta-create]"); guest(pg); pg.wait_for_url("**/create**")
        pg.goto(BASE); pg.click("[data-testid=cta-solo]"); pg.wait_for_url("**/games?players=1")
        pg.get_by_role("heading", name="On your own").wait_for(timeout=8000)
        pg.goto(BASE); pg.fill("#hero-code", "abc234"); pg.click("[data-testid=cta-join]"); pg.wait_for_url("**/join/ABC234")
        pg.goto(BASE); pg.wait_for_timeout(1200); r = pg.locator("[data-testid=passing] [data-poster=ludo]").bounding_box()
        pg.mouse.move(r["x"] + 60, r["y"] + 80); pg.wait_for_timeout(300)  # the row stops under the pointer
        pg.click("[data-testid=passing] [data-poster=ludo]"); pg.wait_for_url("**/game/ludo")
        pg.goto(BASE); pg.click("[data-value=pick1]"); pg.click("#games [data-poster=golf]"); pg.wait_for_url("**/game/golf")
        pg.goto(BASE); pg.click("[data-testid=deal-again]")
        names = pg.locator("[data-hand] .truncate").all_inner_texts()
        pg.click("[data-testid=cta-party]"); pg.wait_for_selector("[data-testid=playlist]")
        got = pg.inner_text("[data-testid=playlist]"); assert all(n in got for n in names), (names, got)
        pg.context.close()
        return "6 of 6"

    @check("H2. The background moves, and no 3D library or picture is downloaded for it")
    def _():
        pg = person(); seen = []
        pg.on("response", lambda r: seen.append(r.url))
        pg.goto(BASE); pg.wait_for_selector("canvas[data-ready='1'][data-moving='1']")
        area = {"x": 1150, "y": 120, "width": 280, "height": 300}
        one = pg.screenshot(clip=area); pg.wait_for_timeout(1200); two = pg.screenshot(clip=area)
        assert one != two, "nothing moved"
        big = [u for u in seen if re.search(r"three|models|table|scene", u)]
        assert not big, big
        pg.context.close()
        return "moving; no three.js"

    @check("H3. Words stay readable over the moving background, at 8 different moments")
    def _():
        out = []
        for w, h in ((1440, 900), (390, 844)):
            pg = person(w, h); pg.goto(BASE); pg.wait_for_selector("canvas[data-ready='1']"); pg.wait_for_timeout(1800)
            boxes = pg.evaluate("""() => { const r = s => { const e = document.querySelector(s).getBoundingClientRect(); return { x: Math.max(0, e.x), y: e.y, width: Math.min(e.width, innerWidth), height: e.height } };
              return { big: r('.hero-big'), line: r('.hero-with .hero-word') && (() => { const w = [...document.querySelectorAll('.hero-with .hero-word')].map(e => e.getBoundingClientRect()); const x = Math.min(...w.map(r => r.x)), y = Math.min(...w.map(r => r.y)); return { x, y, width: Math.max(...w.map(r => r.right)) - x, height: Math.max(...w.map(r => r.bottom)) - y } })(), code: r('#hero-code') } }""")
            # Hide the words and look at what is behind them.
            pg.add_style_tag(content=".hero-big, .hero-with, #hero-code::placeholder { opacity: 0 !important }")
            worst = {"big": 99, "line": 99, "code": 99}
            fg = {"big": lum((241, 245, 243)), "line": min(lum(c) for c in ((255, 92, 150), (255, 181, 43), (79, 211, 214), (155, 220, 134))), "code": lum((203, 210, 207))}
            for _i in range(8):
                for k, box in boxes.items():
                    im = Image.open(io.BytesIO(pg.screenshot(clip=box))).convert("RGB").resize((60, 16))
                    brightest = sorted((lum(c) for c in im.get_flattened_data()))[-10]
                    worst[k] = min(worst[k], ratio(fg[k], brightest))
                pg.wait_for_timeout(900)
            out.append(f"{w}px " + ", ".join(f"{k} {v:.1f}" for k, v in worst.items()))
            assert worst["big"] >= 3 and worst["line"] >= 3 and worst["code"] >= 4.5, out
            pg.context.close()
        return "lowest contrast: " + "; ".join(out)

    @check("H4. The headline grows in, changes its second line, and reads as one sentence")
    def _():
        pg = person(); pg.goto(BASE)
        weights = pg.evaluate("""() => new Promise(r => { const out = [], t0 = performance.now(); (function f() { out.push(+getComputedStyle(document.querySelector('[data-letter]')).fontWeight); performance.now() - t0 < 1500 ? requestAnimationFrame(f) : r(out) })() })""")
        assert weights[-1] == 800 and min(weights) < 800, (min(weights), weights[-1])
        lines = set()
        for _i in range(12):
            lines.add(re.sub(r"\s+", " ", pg.inner_text("[data-testid=hero-with]")).strip()); pg.wait_for_timeout(1000)
        assert len(lines) >= 4, lines
        r = pg.locator("[data-letter]").nth(2).bounding_box(); width = pg.locator(".hero-big").bounding_box()["width"]
        pg.mouse.move(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2); pg.wait_for_timeout(600)
        w = int(pg.evaluate("getComputedStyle(document.querySelectorAll('[data-letter]')[2]).fontWeight"))
        assert w < 500, w
        assert abs(pg.locator(".hero-big").bounding_box()["width"] - width) < 1, "the line jumped"
        pg.screenshot(path=f"{args.shots}/pointer.png")
        assert pg.get_by_role("heading", level=1).get_attribute("aria-label") is None and pg.locator("h1 .sr-only").inner_text() == "Game night with your friends."
        pg.context.close()
        return f"thin to 800; {len(lines)} endings; {w} under the pointer, line width unchanged"

    @check("H5. Game cards light up at the edge nearest the pointer")
    def _():
        pg = person(); pg.goto(BASE); pg.wait_for_timeout(300)
        pg.locator("#games").scroll_into_view_if_needed(); pg.wait_for_timeout(1200)
        card = pg.locator("#games [data-poster]").nth(1); r = card.bounding_box()
        edge = {"x": r["x"] + 20, "y": r["y"] + r["height"] - 1, "width": r["width"] - 40, "height": 3}
        bright = lambda: max(sum(c) for c in Image.open(io.BytesIO(pg.screenshot(clip=edge))).convert("RGB").get_flattened_data())
        pg.mouse.move(5, 5); pg.wait_for_timeout(300); off = bright()
        pg.mouse.move(r["x"] + r["width"] / 2, r["y"] + r["height"] - 12); pg.wait_for_timeout(300); on = bright()
        pg.screenshot(path=f"{args.shots}/glow.png")
        assert on > off + 150, (off, on)
        pg.context.close()
        return f"edge brightness {off} to {on}"

    @check("H6. Passing games: all 17, they stop under the pointer, and the copy is hidden from keyboards and screen readers")
    def _():
        pg = person(); pg.goto(BASE); pg.wait_for_timeout(800)
        ids = pg.locator("[data-testid=passing] [data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
        assert len(ids) == 17 == len(set(ids)), ids
        x = lambda: pg.locator("[data-testid=passing] [data-poster=ludo]").bounding_box()["x"]
        a = x(); pg.wait_for_timeout(900); c = x(); assert c < a - 3, (a, c)
        pg.mouse.move(700, 760); pg.wait_for_timeout(200); d = x(); pg.wait_for_timeout(700); e = x(); assert abs(d - e) < 1, (d, e)
        assert pg.locator("[data-testid=passing] [aria-hidden=true] button:not([tabindex='-1'])").count() == 0
        # Reaching a card with the keyboard brings it on screen.
        pg.locator("[data-testid=passing] [data-poster=memory]").focus(); pg.wait_for_timeout(300)
        r = pg.locator("[data-testid=passing] [data-poster=memory]").bounding_box(); assert 0 <= r["x"] <= 1440 - r["width"] + 1, r
        pg.context.close()
        return "17 games, pauses, keyboard works"

    @check("H7. Reduced motion and low-data mode: everything stands still and still looks right")
    def _():
        for label in ("motion", "data"):
            pg = person(reduced_motion="reduce" if label == "motion" else "no-preference")
            if label == "data": pg.add_init_script("localStorage.setItem('toli.lowData', '1')")
            pg.goto(BASE); pg.wait_for_selector("canvas[data-ready='1']"); pg.wait_for_timeout(1500)
            assert pg.locator("canvas[data-moving='1']").count() == 0, label
            one = pg.screenshot(); pg.wait_for_timeout(3200); two = pg.screenshot()
            assert one == two, f"{label}: something still moves"
            assert pg.evaluate("getComputedStyle(document.querySelector('.marquee')).overflowX") == "auto", label
            pg.screenshot(path=f"{args.shots}/still-{label}.png"); pg.context.close()
        return "two identical pictures 3 seconds apart, in both modes"

    @check("H8. Without WebGL the page is complete, on a plain dark background")
    def _():
        pg = person(); pg.add_init_script("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a) }")
        pg.goto(BASE); pg.wait_for_timeout(1500)
        c = Image.open(io.BytesIO(pg.screenshot(clip={"x": 30, "y": 300, "width": 20, "height": 20}))).convert("RGB").getpixel((5, 5))
        assert sum(c) < 120, c
        pg.click("[data-testid=cta-create]"); guest(pg); pg.wait_for_url("**/create**"); pg.context.close()
        return f"background {c}"

    @check("H9. A slow device lowers the resolution, then stands still by itself")
    def _():
        pg = person()
        pg.add_init_script("const r = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => r(t => { const e = performance.now() + 55; while (performance.now() < e); f(t) })")
        pg.goto(BASE); pg.wait_for_selector("canvas[data-ready='1']"); w0 = pg.evaluate("document.querySelector('canvas').width")
        for _i in range(60):
            if pg.locator("canvas[data-moving='1']").count() == 0: break
            pg.wait_for_timeout(500)
        assert pg.locator("canvas[data-moving='1']").count() == 0, "still trying"
        w1 = pg.evaluate("document.querySelector('canvas').width"); assert w1 < w0, (w0, w1); pg.context.close()
        return f"{w0} px wide down to {w1}, then still"

    @check("H10. It stops drawing when scrolled past")
    def _():
        pg = person(); pg.goto(BASE); pg.wait_for_selector("canvas[data-moving='1']")
        assert pg.locator("canvas").nth(1).get_attribute("data-moving") == "0", "the lower background runs off screen"
        pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(500)
        assert pg.locator("canvas").first.get_attribute("data-moving") == "0" and pg.locator("canvas").nth(1).get_attribute("data-moving") == "1"
        pg.context.close()
        return "only the background on screen runs"

    @check("H11. Phones: friends, solo and the code are above the tab bar, no text is cut, and the games peek in")
    def _():
        for w, h in ((320, 568), (360, 640), (390, 844), (430, 932)):
            pg = person(w, h); pg.goto(BASE); pg.wait_for_timeout(1600)
            bar = pg.locator("[data-testid=tab-bar]").bounding_box()["y"]
            for t in ("cta-create", "cta-solo", "cta-join"):
                e = pg.locator(f"[data-testid={t}]"); r = e.bounding_box()
                assert r["y"] + r["height"] <= bar, (t, w, r, bar)
                assert e.evaluate("e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), b = e.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right }"), f"{t} text is cut at {w}"
            r = pg.locator("[data-testid=passing]").bounding_box(); assert r["y"] < bar - 60, (w, r)
            r = pg.locator(".hero-big > span").last.bounding_box(); assert r["x"] + r["width"] <= w, (w, r)
            pg.screenshot(path=f"{args.shots}/phone-{w}.png"); pg.context.close()
        # A finger can still scroll the page when it starts on a glowing card.
        pg = person(390, 844); pg.goto(BASE)
        assert pg.evaluate("getComputedStyle(document.querySelector('#games [data-glow]')).touchAction") != "none"; pg.context.close()
        return "320, 360, 390, 430 px"

    @check("H12. Hindi: whole letters, nothing cut")
    def _():
        pg = person(); pg.add_init_script("localStorage.setItem('toli.lang', 'hi')"); pg.goto(BASE); pg.wait_for_timeout(1800)
        got = [x.strip() for x in pg.locator("[data-letter]").all_inner_texts()]
        assert "".join(got) == "गेमनाइट" and "गे" in got, got
        pg.screenshot(path=f"{args.shots}/hindi.png"); pg.context.close()
        return " ".join(got)

    @check("H13. No errors in the browser console")
    def _():
        assert not errors, errors[:5]
    b.close()

json.dump([{"name": n, "ok": o, "detail": d} for n, o, d in results], open(f"{args.shots}/results.json", "w"), indent=1)
bad = [r for r in results if not r[1]]
print(f"\n{len(results) - len(bad)}/{len(results)} passed")
raise SystemExit(1 if bad else 0)
