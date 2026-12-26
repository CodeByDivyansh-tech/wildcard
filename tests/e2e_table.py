"""
The homepage and its 3D game table.

Run (server up, see README): python3 tests/e2e_table.py
Screenshots and results: tests/shots-table/
"""
import argparse, json, os, re, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-table")
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.base.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
results = []
THINGS = {"carrom": "Carrom", "pool": "8 Ball Pool", "ludo": "Ludo", "race": "Kerb Rush"}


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


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    errors = []

    def person(w=1440, h=900, table=None, **kw):
        c = b.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700, **kw)
        if table:
            c.add_init_script(f"localStorage.setItem('toli.table', '{table}'); sessionStorage.setItem('toli.tableSeen', '1')")
        pg = c.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        pg.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" and "404" not in m.text else None)
        return pg

    def guest(pg, name="Asha"):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    @check("T1. The page is ready before any 3D code arrives, and complete without it")
    def _():
        pg = person(table="full")
        held = []
        pg.route(re.compile(r"scene-.*\.js"), lambda r: held.append(r))  # the 3D code never arrives
        pg.goto(BASE)
        pg.wait_for_function("() => { const i = document.querySelector('[data-testid=game-table] img'); return i.complete && i.naturalWidth > 0 }")
        for t in ("cta-create", "cta-solo", "cta-games", "cta-join"):
            assert pg.locator(f"[data-testid={t}]").is_visible(), t
        pg.click("[data-thing=ludo]")
        assert "Ludo" in pg.inner_text("[data-testid=table-card]")
        pg.wait_for_timeout(2500)
        assert held, "the 3D code was never asked for"
        assert pg.get_attribute("[data-testid=game-table]", "data-live") == "0"
        for r in held: r.continue_()
        pg.unroute_all(behavior="ignoreErrors")
        pg.click("[data-testid=cta-solo]"); pg.wait_for_url("**/games?players=1")
        for title in ("On your own", "Against the computer"):
            pg.get_by_role("heading", name=title).wait_for(timeout=8000)
        pg.context.close()
        return "picture, buttons and game cards work with the 3D code held back"

    @check("T2. Size limits: picture 60 KB, extra 3D code 240 KB compressed, 40,000 triangles")
    def _():
        import gzip, urllib.request
        pg = person(table="full")
        seen = []
        pg.on("response", lambda r: seen.append(r.url))
        pg.goto(BASE)
        first = set(pg.evaluate("[...document.scripts].map(s => s.src).concat([...document.querySelectorAll('link[rel=modulepreload]')].map(l => l.href))"))
        pg.wait_for_selector("[data-live='1']", timeout=60000)
        js = sorted({u for u in seen if u.endswith(".js")} - first)
        kb = sum(len(gzip.compress(urllib.request.urlopen(u).read())) for u in js) / 1024
        pics = {n: len(urllib.request.urlopen(BASE + n).read()) / 1024 for n in ("table.webp", "table-s.webp")}
        # Shadows draw the scene a second time, so count one pass.
        pg.evaluate("wildcardTable.setQuality('light')")
        st = pg.evaluate("wildcardTable.stats()")
        assert kb <= 240, f"{kb:.0f} KB of 3D code in {js}"
        assert max(pics.values()) <= 60, pics
        assert st["triangles"] <= 40000, st
        pg.context.close()
        return f"3D code {kb:.0f} KB, pictures {pics['table-s.webp']:.0f} and {pics['table.webp']:.0f} KB, {st['triangles']} triangles in {st['calls']} draws"

    @check("T3. The buttons sit exactly over the games in the 3D view")
    def _():
        pg = person(table="light")
        pg.goto(BASE); pg.wait_for_selector("[data-live='1']", timeout=60000)
        off = []
        for k in ("party", "carrom", "pool", "ludo", "race"):
            l, t, r, btm = pg.evaluate(f"wildcardTable.bounds('{k}')")
            box = pg.evaluate("(k) => { const e = document.querySelector(`[data-thing=${k}]`), p = e.parentElement.getBoundingClientRect(), r = e.getBoundingClientRect(); return [(r.left - p.left) / p.width * 100, (r.top - p.top) / p.height * 100, (r.right - p.left) / p.width * 100, (r.bottom - p.top) / p.height * 100] }", k)
            d = max(abs(a - c) for a, c in zip((l, t, r, btm), box))
            off.append(d)
            assert d < 3, f"{k}: game at {l:.0f},{t:.0f}..{r:.0f},{btm:.0f}, button at {[round(x) for x in box]}"
        pg.context.close()
        return f"largest gap {max(off):.1f}% of the table"

    @check("T4. Every game on the table moves, stops, and opens the real game")
    def _():
        notes = []
        for k, name in THINGS.items():
            pg = person(table="light")
            pg.goto(BASE); pg.wait_for_selector("[data-live='1']", timeout=60000)
            shot = lambda: pg.evaluate("() => { const c = document.querySelector('[data-testid=game-table] canvas'); wildcardTable.setQuality('light'); return c.toDataURL('image/jpeg', .4).length + c.toDataURL('image/jpeg', .4).slice(-4000) }")
            before = shot()
            pg.click(f"[data-thing={k}]")
            pg.wait_for_timeout(1500)
            assert shot() != before, f"{k} did not move"
            card = pg.inner_text("[data-testid=table-card]")
            assert name in card and "min" in card, card
            if k == "ludo":
                n = int(re.search(r"You rolled (\d)", card).group(1)); assert 1 <= n <= 6
            pg.screenshot(path=f"{args.shots}/tap-{k}.png")
            pg.click("[data-testid=table-friends]"); guest(pg)
            pg.wait_for_url(f"**/create?game={k}"); pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
            assert name in pg.inner_text("body"), f"room is not for {name}"
            notes.append(name)
            pg.context.close()
        return ", ".join(notes) + ": moved, then opened a room for that game"

    @check("T5. Play solo on the table starts a real match against the computer")
    def _():
        pg = person(table="off")
        pg.goto(BASE); pg.click("[data-thing=ludo]"); pg.click("[data-testid=table-solo]"); guest(pg)
        pg.wait_for_url(re.compile(r"/room/\w+/play"), timeout=30000)
        pg.get_by_text("(CPU)").first.wait_for(timeout=15000)
        pg.context.close()
        return "Ludo against the computer, 2 presses and a name"

    @check("T6. The Wild card deals a new hand, and it is the same hand lower on the page and in the party")
    def _():
        pg = person(table="light")
        pg.goto(BASE); pg.wait_for_selector("[data-live='1']", timeout=60000)
        names = lambda: pg.locator("[data-hand] .truncate").all_inner_texts()
        old = names()
        pg.click("[data-thing=party]"); pg.wait_for_timeout(300)
        new = names()
        assert sorted(new) != sorted(old), (old, new)
        assert all(n in pg.inner_text("[data-testid=table-card]") for n in new)
        pg.wait_for_timeout(4000); pg.screenshot(path=f"{args.shots}/deal.png")
        pg.click("[data-testid=table-party]"); pg.wait_for_selector("[data-testid=playlist]")
        got = pg.inner_text("[data-testid=playlist]")
        assert all(n in got for n in new), (new, got)
        pg.context.close()
        return " > ".join(new)

    @check("T7. Who gets the picture only: reduced motion, low-data mode, no WebGL")
    def _():
        out = []
        pg = person(reduced_motion="reduce"); pg.goto(BASE); pg.wait_for_timeout(3000)
        out.append(("reduced motion", pg)); 
        pg = person(); pg.add_init_script("localStorage.setItem('toli.lowData', '1')"); pg.goto(BASE); pg.wait_for_timeout(3000)
        out.append(("low data", pg))
        pg = person(); pg.add_init_script("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a) }"); pg.goto(BASE); pg.wait_for_timeout(3000)
        out.append(("no WebGL", pg))
        for label, pg in out:
            assert pg.get_attribute("[data-testid=game-table]", "data-mode") == "off", label
            assert not pg.evaluate("performance.getEntriesByType('resource').some(r => /scene-.*js/.test(r.name))"), f"{label}: 3D code was loaded"
            pg.click("[data-thing=pool]"); assert "8 Ball Pool" in pg.inner_text("[data-testid=table-card]"), label
            pg.context.close()
        return "no 3D code loaded, cards still work"

    @check("T8. A device that can't keep up goes back to the picture by itself")
    def _():
        pg = person()
        # Every frame takes 60 ms longer, as on a very weak phone.
        pg.add_init_script("const r = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => r(t => { const e = performance.now() + 60; while (performance.now() < e); f(t) })")
        pg.goto(BASE); pg.wait_for_selector("[data-live='1']", timeout=60000)
        for _i in range(40):
            if pg.get_attribute("[data-testid=game-table]", "data-mode") == "off": break
            pg.evaluate("document.querySelector('[data-thing=race]').click()"); pg.wait_for_timeout(1000)
        assert pg.get_attribute("[data-testid=game-table]", "data-mode") == "off", "still trying 3D"
        assert float(pg.evaluate("getComputedStyle(document.querySelector('[data-testid=game-table] img')).opacity")) >= 0
        pg.wait_for_timeout(700)
        assert pg.evaluate("getComputedStyle(document.querySelector('[data-testid=game-table] img')).opacity") == "1"
        pg.reload(); pg.wait_for_timeout(2500)
        assert pg.get_attribute("[data-testid=game-table]", "data-mode") == "off", "tried again after a reload"
        pg.context.close()
        return "stepped down, picture back, remembered for the visit"

    @check("T9. It stops drawing when nothing moves and when it is off screen")
    def _():
        pg = person(table="light")
        pg.add_init_script("window.__n = 0; const r = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => { window.__n++; return r(f) }")
        pg.goto(BASE); pg.wait_for_selector("[data-live='1']", timeout=60000); pg.wait_for_timeout(1500)
        count = lambda ms: (pg.evaluate("window.__n = 0"), pg.wait_for_timeout(ms), pg.evaluate("window.__n"))[2]
        idle = count(2000); assert idle <= 2, f"{idle} frames while idle"
        pg.evaluate("document.querySelector('[data-thing=race]').click()"); moving = count(1000); assert moving > 2, "the kart did not draw"
        pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(600)
        away = count(1500); assert away <= 2, f"{away} frames while off screen"
        pg.context.close()
        return f"idle {idle}, moving {moving}/s, off screen {away}"

    @check("T10. Keyboard: Tab reaches each game, Enter plays it, Escape closes the card")
    def _():
        pg = person(table="off")
        pg.goto(BASE); pg.focus("[data-testid=cta-join]")
        order = []
        for _i in range(5):
            pg.keyboard.press("Tab"); order.append(pg.evaluate("document.activeElement.dataset.thing"))
        assert order == ["party", "carrom", "pool", "ludo", "race"], order
        pg.keyboard.press("Enter"); assert "Kerb Rush" in pg.inner_text("[data-testid=table-card]")
        pg.keyboard.press("Escape"); assert pg.locator("[data-testid=table-card]").count() == 0
        pg.context.close()
        return "5 games in order"

    @check("T11. Phones: all four ways to start are above the tab bar, and a game's card doesn't cover the tab bar")
    def _():
        for w, h in ((320, 568), (360, 640), (390, 844), (430, 932)):
            pg = person(w, h, table="off")
            pg.goto(BASE); pg.wait_for_timeout(500)
            bar = pg.locator("[data-testid=tab-bar]").bounding_box()["y"]
            for t in ("cta-create", "cta-solo", "cta-games", "cta-join"):
                r = pg.locator(f"[data-testid={t}]").bounding_box()
                assert r["y"] + r["height"] <= bar, f"{t} at {w}x{h} ends at {r['y'] + r['height']:.0f}, tab bar at {bar:.0f}"
            for k in ("party", "carrom", "pool", "ludo", "race"):
                r = pg.locator(f"[data-thing={k}]").bounding_box(); assert min(r["width"], r["height"]) >= 24, (k, w, r)
            pg.click("[data-thing=pool]"); pg.wait_for_timeout(500)
            r = pg.locator("[data-testid=table-card]").bounding_box()
            assert r["y"] + r["height"] <= bar and r["x"] >= 0 and r["x"] + r["width"] <= w, r
            pg.screenshot(path=f"{args.shots}/phone-{w}.png"); pg.context.close()
        return "320, 360, 390, 430 px"

    @check("T12. Nothing on the homepage explains: no removed sections, and few words")
    def _():
        pg = person(table="off"); pg.goto(BASE); pg.wait_for_timeout(400)
        txt = pg.inner_text("main")
        for gone in ("How a night goes", "come from the server", "Short a player", "their own phone or laptop"):
            assert gone not in txt, gone
        n = len(txt.split()); assert n < 110, n
        pg.evaluate("localStorage.setItem('toli.lang', 'hi')"); pg.reload(); pg.wait_for_timeout(500)
        assert "दोस्तों के साथ खेलें" in pg.inner_text("main"); pg.screenshot(path=f"{args.shots}/hindi.png")
        pg.context.close()
        return f"{n} words in the page"

    @check("T13. No errors in the browser console")
    def _():
        assert not errors, errors[:5]
    b.close()

json.dump([{"name": n, "ok": o, "detail": d} for n, o, d in results], open(f"{args.shots}/results.json", "w"), indent=1)
bad = [r for r in results if not r[1]]
print(f"\n{len(results) - len(bad)}/{len(results)} passed")
raise SystemExit(1 if bad else 0)
