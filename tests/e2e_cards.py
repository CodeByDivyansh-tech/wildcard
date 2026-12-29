"""
Memory Match, Tile Trio and FreeCell with their new cards and tiles, in real
browsers: whole games are played, every card and tile ends where the rules
say, the finish appears, nothing sticks out on a small phone, and plain cards
take over when the pictures can't be fetched.

Run: python3 tests/e2e_cards.py [--fast URL] [--chrome PATH] [--shots DIR]
"""
import argparse, json, os, subprocess, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-cards")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
HERE = os.path.dirname(os.path.abspath(__file__))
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


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person(w=390, h=844, block=False, calm=False, store=None):
        phone = w < 900
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=phone, has_touch=phone, reduced_motion="reduce" if calm else "no-preference")
        for k, v in (store or {}).items():
            c.add_init_script(f"try{{if(!localStorage.getItem({k!r}))localStorage.setItem({k!r},{v!r})}}catch(e){{}}")
        pg = c.new_page()
        if block:
            pg.route("**/cards/*.webp", lambda r: r.abort())
        pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        return pg

    def tight(pg):
        assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "something sticks out"

    @check("1. Memory Match: a whole game; a pair stays open, a miss turns back")
    def _():
        pg = person()
        pg.goto(BASE + "#/arcade/memory")
        pg.wait_for_selector("[data-testid=memory-board]")
        card = lambda i: pg.locator(f"[data-card-index='{i}']")
        face, missed = {}, False
        for i in range(16):
            if not card(i).is_enabled():
                continue
            card(i).click()
            face[i] = card(i).get_attribute("data-face")
            up = pg.locator("[data-card-index][data-face]:enabled")
            if up.count() == 2 and not missed:
                missed = True
                a = [int(x.get_attribute("data-card-index")) for x in up.all()]
                rest = next(k for k in range(16) if k not in a and card(k).get_attribute("data-face") is None)
                card(rest).click()
                face[rest] = card(rest).get_attribute("data-face")
                assert all(card(k).get_attribute("data-face") is None for k in a), "a miss stayed open"
        assert missed
        pg.wait_for_timeout(500)
        pg.screenshot(path=f"{args.shots}/memory.png")
        end = time.time() + 40
        while not pg.locator("[data-testid=memory-done]").count() and time.time() < end:
            shut = [k for k in range(16) if card(k).is_enabled()]
            for k in shut:
                twin = next((q for q in shut if q != k and face.get(q) == face.get(k) and face.get(k) is not None), None)
                if twin is not None:
                    for q in (k, twin):
                        if card(q).is_enabled() and card(q).get_attribute("data-face") is None:
                            card(q).click()
                    break
            else:
                for k in [k for k in shut if k not in face][:1]:
                    card(k).click()
                    face[k] = card(k).get_attribute("data-face")
        said = pg.inner_text("[data-testid=memory-done]").split("\n")
        tight(pg)
        pg.context.close()
        return " · ".join(x for x in said[:3] if x)

    @check("2. Tile Trio: tiles land in the rack, three alike leave, covered tiles can't be taken")
    def _():
        pg = person()
        pg.goto(BASE + "#/arcade/tiles")
        pg.wait_for_selector("[data-tile]")
        assert pg.locator("[data-free='0']:enabled").count() == 0
        cleared, end = 0, time.time() + 60
        name = lambda e: e.get_attribute("aria-label")
        while time.time() < end and cleared < 3:
            if pg.locator("[data-testid=tiles-over]").count():
                # The tray filled up, which is a fair loss: a new board, and an empty tray.
                assert len(pg.evaluate("window.__rack")) == 7, "over with room in the tray"
                pg.click("[data-testid=tiles-again]")
                pg.wait_for_selector("[data-free='1']")
                pg.evaluate("window.__rack = []")
                assert pg.locator("[data-slot]").count() == 0, "old tiles in a new tray"
            free = pg.locator("[data-free='1']").all()
            names = [name(e) for e in free]
            rack = pg.evaluate("window.__rack || []")
            # Tiles that finish a trio with what is free now come first.
            best = max(range(len(free)), key=lambda i: (rack.count(names[i]) + names.count(names[i]) >= 3, rack.count(names[i]), names.count(names[i])))
            before = pg.locator("[data-testid=tiles-tray]").get_attribute("aria-label")
            free[best].click()
            rack.append(names[best])
            if rack.count(names[best]) == 3:
                rack = [x for x in rack if x != names[best]]
                cleared += 1
            pg.evaluate("r => { window.__rack = r }", rack)
            pg.wait_for_function("([b, n]) => { const t = document.querySelector('[data-testid=tiles-tray]'); return !t || t.getAttribute('aria-label') === `Tray: ${n} of 7 places taken` }", arg=[before, len(rack)], timeout=3000)
        pg.wait_for_timeout(800)
        assert cleared >= 3, "no three alike"
        # Every tile in the rack stands in its own place, inside the rack.
        r = pg.evaluate("""() => { const b = document.querySelector('[data-testid=tiles-tray]').getBoundingClientRect(); return [...document.querySelectorAll('[data-slot]')].map(e => { const q = e.getBoundingClientRect(); return [q.left - b.left, b.right - q.right, q.top - b.top, b.bottom - q.bottom] }) }""")
        assert len(r) == len(pg.evaluate("window.__rack")) and all(min(x) >= -1 for x in r), r
        pg.screenshot(path=f"{args.shots}/tiles.png")
        tight(pg)
        pg.context.close()
        return f"{cleared} trios"

    WHERE = """() => { const t = document.querySelector('[data-testid=freecell-game]'), out = [];
      t.querySelectorAll('[data-col]').forEach(col => { const b = col.getBoundingClientRect(); col.querySelectorAll('[data-card]').forEach(c => { const r = c.getBoundingClientRect(); out.push(Math.abs(r.left - b.left)) }) });
      return { off: Math.max(...out), cards: t.querySelectorAll('[data-card]').length } }"""

    def freecell(w, h, calm=False):
        pg = person(w, h, calm=calm)
        pg.goto(BASE + "#/arcade/freecell")
        pg.wait_for_selector("[data-card]")
        pg.wait_for_timeout(1500)
        q = pg.evaluate(WHERE)
        assert q["off"] < 1.5, q
        for c in (1, 4, 6):
            card = pg.locator(f"[data-col='{c}'] [data-card]").last
            who = card.get_attribute("data-card")
            card.click()
            cell = next(i for i in range(4) if not pg.locator(f"[data-testid=cell-{i}] [data-card]").count())
            pg.click(f"[data-testid=cell-{cell}]")
            pg.wait_for_timeout(450)
            assert pg.locator(f"[data-testid=cell-{cell}] [data-card='{who}'], [data-testid^=home-] [data-card='{who}']").count() == 1, who
        pg.wait_for_timeout(700)
        assert pg.evaluate(WHERE)["off"] < 1.5
        pg.screenshot(path=f"{args.shots}/freecell-{w}.png")
        for _ in range(3):
            pg.click("[data-testid=fc-undo]")
            pg.wait_for_timeout(400)
        assert pg.locator("[data-testid^=cell-] [data-card]").count() == 0
        tight(pg)
        pg.click("[data-testid=fc-new]")
        pg.wait_for_timeout(1200)
        assert pg.evaluate(WHERE)["off"] < 1.5
        pg.context.close()

    @check("3. FreeCell on a phone: cards go to a free cell and back, and lie straight in their columns")
    def _():
        freecell(390, 844)

    @check("4. FreeCell on a laptop with reduced motion, and on the narrowest phone")
    def _():
        freecell(1280, 800, calm=True)
        freecell(320, 640)

    @check("5. FreeCell: a deal solved to the end shows the finish")
    def _():
        code = "import * as F from '@toli/shared/games/freecell'; for (let s = 1; s < 60; s++) { const m = F.botPlay(s, 'hard', () => 0.5); if (F.solved(F.replay(s, m).state)) { let k = m.length; while (k && F.homeCount(F.replay(s, m.slice(0, k)).state) > 30) k--; console.log(JSON.stringify({ seed: s, moves: m.slice(0, k), rest: m.slice(k) })); break } }"
        d = json.loads(subprocess.check_output(["npx", "tsx", "-e", code], cwd=os.path.join(HERE, "..", "apps", "server"), text=True))
        saved = json.dumps({"favourites": [], "recent": [], "best": {}, "progress": {"freecell": {"game": "freecell", "label": "x", "at": int(time.time() * 1000), "data": {"seed": d["seed"], "moves": d["moves"], "ms": 60000}}}})
        pg = person(store={"wildcard.arcade.v1": saved})
        pg.goto(BASE + "#/arcade/freecell")
        pg.wait_for_selector("[data-card]")
        assert f"#{d['seed']}." in pg.inner_text("[data-testid=freecell-game]"), "the saved game wasn't opened"
        # Let the table send home what is safe, and play the solver's next move whenever it stops.
        end, made = time.time() + 90, 0
        spot = lambda s: f"[data-testid={s['k']}-{s.get('i', 0)}]" if s["k"] != "col" else f"[data-col='{s['i']}']"
        queue = list(d["rest"])
        while time.time() < end and not pg.locator("[data-testid=fc-won]").count():
            pg.wait_for_timeout(450)
            if not queue or pg.locator("[data-testid=fc-won]").count():
                continue
            m = queue.pop(0)
            src = pg.locator(f"{spot(m['from'])} [data-card]")
            n = src.count()
            if n < m["n"] or (m["from"]["k"] != "col" and not n):
                continue
            try:
                (pg.locator(spot(m["from"])) if m["from"]["k"] == "cell" else src.nth(n - m["n"])).click(timeout=900)
                if m["to"]["k"] == "home":
                    for k in range(4):
                        pg.locator(f"[data-testid=home-{k}]").click(timeout=900)
                        break
                elif m["to"]["k"] == "cell":
                    pg.click(spot(m["to"]), timeout=900)
                else:
                    t = pg.locator(f"{spot(m['to'])} [data-card]")
                    (t.last if t.count() else pg.locator(spot(m["to"]))).click(timeout=900)
                made += 1
            except Exception:
                pass
        assert pg.locator("[data-testid=fc-won]").count(), pg.inner_text("[data-testid=fc-home]")
        pg.wait_for_timeout(1300)
        pg.screenshot(path=f"{args.shots}/freecell-won.png")
        said = pg.inner_text("[data-testid=fc-won]").split("\n")[0]
        tight(pg)
        pg.context.close()
        return f"deal {d['seed']}, {made} moves by hand: {said}"

    @check("6. Without the pictures all three are drawn plainly and still work")
    def _():
        pg = person(block=True)
        pg.goto(BASE + "#/arcade/memory")
        pg.locator("[data-card-index]").first.click()
        pg.wait_for_selector("[data-card-index][data-face]")
        pg.wait_for_timeout(500)
        pg.screenshot(path=f"{args.shots}/plain-memory.png")
        pg.goto(BASE + "#/arcade/tiles")
        pg.locator("[data-free='1']").first.click()
        pg.wait_for_selector("[data-slot]")
        pg.wait_for_timeout(500)
        pg.screenshot(path=f"{args.shots}/plain-tiles.png")
        pg.goto(BASE + "#/arcade/freecell")
        pg.wait_for_selector("[data-card]")
        pg.wait_for_timeout(1200)
        pg.screenshot(path=f"{args.shots}/plain-freecell.png")
        pg.context.close()

    @check("7. A phone held sideways: the whole board, tray and table are on the screen")
    def _():
        pg = person(844, 390)
        for game, part in (("memory", "[data-testid=memory-board]"), ("tiles", "[data-testid=tiles-tray]"), ("freecell", "[data-testid=freecell-game] [data-col]")):
            pg.goto(BASE + f"#/arcade/{game}")
            pg.wait_for_selector(part)
            pg.wait_for_timeout(1300)
            low = max(x.bounding_box()["y"] + x.bounding_box()["height"] for x in pg.locator(part).all())
            assert low <= 390, f"{game}: {low}"
            tight(pg)
        pg.screenshot(path=f"{args.shots}/freecell-side.png")
        pg.context.close()

    print("errors:", errors[:6])
    results.append(not errors)
print(f"{sum(results)}/{len(results)}")
raise SystemExit(0 if all(results) else 1)
