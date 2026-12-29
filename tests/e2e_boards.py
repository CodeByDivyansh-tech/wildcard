"""
Ludo, Snakes & Ladders and Four in a Row with their new boards, in real
browsers: the pictures arrive, every pawn ends on the square the server says,
sliding and climbing end where they should, four in a row lights up, and the
plain boards take over when the pictures can't be fetched.

Run: python3 tests/e2e_boards.py [--fast URL] [--chrome PATH] [--shots DIR]
"""
import argparse, os, re, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-boards")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
results, errors = [], []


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


def centre(n):
    k = max(1, n) - 1
    row, c = divmod(k, 10)
    return (c if row % 2 == 0 else 9 - c) * 100 + 50, (9 - row) * 100 + 50


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person(w=390, h=844, block=False, calm=False):
        phone = w < 700
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=phone, has_touch=phone, reduced_motion="reduce" if calm else "no-preference")
        pg = c.new_page()
        if block:
            pg.route("**/boards/*.webp", lambda r: r.abort())
        pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        return pg

    def match(pg, game, bots, ready):
        pg.goto(BASE + f"#/game/{game}")
        pg.click("[data-testid=play-friends]")
        pg.wait_for_url("**/guest**")
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        for _ in range(bots):
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click()
            pg.wait_for_timeout(300)
        pg.locator("[data-testid=start]").locator("visible=true").first.click()
        pg.wait_for_selector(ready, timeout=20000)

    PAWNS = """() => {
      const v = document.querySelector('[data-testid=snakes-view]'); if (!v) return null;
      return { pos: v.dataset.positions.split(',').map(Number), at: [...document.querySelectorAll('[data-testid=snakes-fit] g[data-at]')].map(g => g.style.transform) };
    }"""

    def snakes(calm, seconds, w=390, h=844):
        pg = person(w, h, calm=calm)
        match(pg, "snakes", 2, "[data-testid=snakes-view]")
        pg.wait_for_selector("[data-testid=snakes-fit] image[href='/boards/snakes.webp']", timeout=15000)
        end, moves, vias, last = time.time() + seconds, 0, 0, ""
        while time.time() < end and pg.locator("[data-testid=snakes-view]").count():
            try:
                if pg.locator("[data-testid=snakes-pick-0]").count():
                    pg.click("[data-testid=snakes-pick-0]", timeout=700)
                    moves += 1
                elif pg.locator("[data-testid=snakes-roll]:enabled").count():
                    # My turn and nothing moving: every pawn must stand on its own square.
                    pg.wait_for_timeout(260)
                    s = pg.evaluate(PAWNS)
                    if s and pg.locator("[data-testid=snakes-roll]:enabled").count():
                        on = [n for n in s["pos"] if n > 0]
                        assert len(on) == len(s["at"]), s
                        for n, t in zip(on, s["at"]):
                            x, y = map(float, re.findall(r"-?[\d.]+", t)[:2])
                            cx, cy = centre(n)
                            assert abs(x - cx) < 40 and abs(y - cy) < 2, (n, t, s)
                    text = pg.inner_text("[data-testid=snakes-view]")
                    vias += ("ladder" in text or "snake!" in text) and text != last
                    last = text
                    if moves == 6:
                        pg.screenshot(path=f"{args.shots}/snakes-{w}.png")
                    pg.click("[data-testid=snakes-roll]", timeout=700)
            except AssertionError:
                raise
            except Exception:
                pass
            pg.wait_for_timeout(60)
        assert moves >= 4, moves
        assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
        pg.context.close()
        return f"{moves} of my moves"

    @check("1. Snakes & Ladders: pawns always end on the square the server says")
    def _():
        return snakes(False, 60)

    @check("2. The same with reduced motion, on a laptop")
    def _():
        return snakes(True, 30, 1280, 800)

    @check("3. Ludo: board and pawns are pictures, a pawn walks out and round")
    def _():
        pg = person()
        match(pg, "ludo", 3, "[data-testid=ludo-view]")
        pg.wait_for_selector("[data-testid=ludo-board-fit] image[href='/boards/ludo.webp']", timeout=15000)
        assert pg.locator("[data-testid=ludo-board-fit] image[href^='/boards/pawn-']").count() == pg.locator("[data-token]").count()
        end, moved = time.time() + 75, 0
        while time.time() < end and moved < 5 and pg.locator("[data-testid=ludo-view]").count():
            try:
                if pg.locator("[data-movable='1']").count():
                    t = pg.locator("[data-movable='1']").first
                    key, a = t.get_attribute("data-token"), t.evaluate("e => e.style.transform")
                    t.click(timeout=800)
                    pg.wait_for_function("([k, a]) => { const e = document.querySelector(`[data-token='${k}']`); return !e || e.style.transform !== a }", arg=[key, a], timeout=4000)
                    moved += 1
                    pg.screenshot(path=f"{args.shots}/ludo.png")
                elif pg.locator("[data-testid=dice][aria-disabled=false]").count():
                    pg.locator("[data-testid=dice][aria-disabled=false]").first.click(timeout=800)
            except Exception:
                pass
            pg.wait_for_timeout(80)
        assert moved >= 1, "never got a pawn out"
        assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
        pg.context.close()
        return f"{moved} moves"

    @check("4. Four in a Row: discs fall and lie still, four light up, a new game is empty")
    def _():
        pg = person()
        pg.goto(BASE + "#/arcade/four?local=1")
        pg.wait_for_selector("img[src='/boards/frame.webp']", timeout=15000)
        for i, c in enumerate([3, 4, 3, 4, 3, 4, 3]):
            pg.click(f"[aria-label^='Column {c + 1},']")
            pg.wait_for_timeout(120)
        pg.wait_for_function("document.querySelectorAll('.anim-pulse.rounded-full').length === 4", timeout=4000)
        pg.wait_for_timeout(700)
        pg.screenshot(path=f"{args.shots}/four.png")
        # Every disc sits in the middle of its hole.
        off = pg.evaluate("""() => Math.max(...[...document.querySelectorAll('[role=gridcell]')].filter(c => c.getAttribute('aria-label') !== 'Empty').map(c => { const a = c.getBoundingClientRect(), d = c.querySelector('span:last-child').getBoundingClientRect(); return Math.abs(a.top + a.height / 2 - d.top - d.height / 2) }))""")
        assert off < 1, off
        assert pg.locator("[role=gridcell]").count() == 42
        assert pg.locator("[role=grid]").is_visible()  # and so it is there for a screen reader
        pg.click("[data-testid=local-again]")
        pg.wait_for_function("[...document.querySelectorAll('[role=gridcell]')].every(c => c.getAttribute('aria-label') === 'Empty')")
        assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
        pg.context.close()

    @check("5. Without the pictures all three boards are drawn plainly and still work")
    def _():
        pg = person(block=True)
        pg.goto(BASE + "#/arcade/four?local=1")
        pg.click("[aria-label^='Column 4,']")
        pg.wait_for_selector("[role=gridcell][aria-label$=\"disc\"]")
        pg.wait_for_timeout(700)
        pg.screenshot(path=f"{args.shots}/plain-four.png")
        for game, ready in (("ludo", "[data-testid=ludo-view]"), ("snakes", "[data-testid=snakes-view]")):
            pg = person(block=True)
            match(pg, game, 1, ready)
            pg.wait_for_timeout(1500)
            assert pg.locator("image").count() == 0
            assert pg.locator("svg[role=img] rect").count() > 50, game
            pg.screenshot(path=f"{args.shots}/plain-{game}.png")
            pg.context.close()

    print("errors:", errors[:6])
    results.append(not errors)
print(f"{sum(results)}/{len(results)}")
raise SystemExit(0 if all(results) else 1)
