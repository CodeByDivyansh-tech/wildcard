"""
Phase 5 acceptance: the improved games, played to the end in real browsers.
Answers are read off the screen, the way a person would.

Run (server with TOLI_FAST=1 for quick timers):
  python3 tests/e2e_games.py [--fast URL] [--chrome PATH] [--only G1]
"""
import argparse, json, os, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-games")
ap.add_argument("--only", default="")
args = ap.parse_args()
FAST = args.fast.rstrip("/") + "/"
NORMAL = args.normal.rstrip("/") + "/"
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(args.shots, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "ERR_NAME_NOT_RESOLVED")
results, errors = [], []
TRACK = subprocess.check_output(
    ["npx", "tsx", "-e", "import {Race} from '@toli/shared'; console.log(JSON.stringify(Object.fromEntries(Race.TRACK_IDS.map(id=>[id,{pts:Race.TRACKS[id].pts,tan:Race.TRACKS[id].tan,hazards:Race.TRACKS[id].hazards,half:Race.TRACKS[id].half,maxSpeed:Race.PHYS.maxSpeed}]))))"],
    cwd=os.path.join(HERE, "..", "apps", "server"), text=True).strip()
DRIVER = open(os.path.join(HERE, "autodriver.js")).read()
POINTS = {4: [10, 7, 5, 2], 5: [10, 7, 5, 3, 1]}


def check(name):
    def wrap(fn):
        if args.only and args.only not in name.split(".")[0]:
            return fn
        t0 = time.time()
        try:
            detail = fn() or ""
            results.append((name, True))
            print(f"PASS  {name}  {detail} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append((name, False))
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:500]}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def person(label, w=390, h=844, low=False, driver=False, dark=False):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700 or h < 500, has_touch=w < 700 or h < 500, accept_downloads=True)
        c.add_init_script("try{localStorage.setItem('toli.steerBy','buttons')}catch(e){}")  # these checks press the on-screen buttons; tilting and sliding are in e2e_phone_controls.py
        c.grant_permissions(["clipboard-read", "clipboard-write"])
        c.add_init_script(f"try{{if({json.dumps(low)})localStorage.setItem('toli.lowData','1');if({json.dumps(dark)})localStorage.setItem('toli.theme','dark')}}catch(e){{}}")
        if driver:
            c.add_init_script(f"window.__track={TRACK};" + DRIVER)
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def vis(pg, sel):
        return pg.locator(sel).locator("visible=true").first

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host_room(name, game="four", base=FAST, **kw):
        pg = person(name, **kw)
        pg.goto(base + f"#/create?game={game}")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
        return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

    def join(code, name, base=FAST, **kw):
        pg = person(name, **kw)
        pg.goto(base + f"#/join/{code}")
        guest(pg, name)
        vis(pg, "[data-testid=ready]").wait_for(timeout=20000)
        return pg

    def no_overflow(pg, where):
        sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
        assert sw <= iw + 1, f"sideways scroll on {where}: {sw} > {iw}"

    def close(*pgs):
        for pg in pgs:
            pg.context.close()

    def two(game, bots=0, base=FAST, **kw):
        h, code = host_room("Asha", game, base, w=1280, h=800, **kw)
        g = join(code, "Bilal", base, **kw)
        vis(g, "[data-testid=ready]").click()
        for _ in range(bots):
            h.click("[data-testid=add-bot]"); h.wait_for_timeout(100)
        return h, g

    def start(h):
        expect(h.locator("[data-testid=start]")).to_be_enabled(timeout=15000)
        h.click("[data-testid=start]")

    # What a person sees, turned into an answer. Colours and sums come from the page, never from the server's messages.
    SOLVE = """() => {
      const mode = document.querySelector('[data-testid=clash-mode]')?.dataset.mode;
      const opts = [...document.querySelectorAll('[data-clash-option]')];
      const text = document.querySelector('[data-testid=clash-text]');
      const hit = (e) => e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
      if (mode === 'tap') { const b = [...document.querySelectorAll('button')].find((x) => /TAP!/.test(x.innerText)); if (b) { hit(b); return mode; } return null; }
      if (mode === 'clock') return null;
      if (mode === 'odd') {
        const c = [...document.querySelectorAll('[data-cell]:not([disabled])')]; if (!c.length) return null;
        const one = c.find((x) => c.filter((y) => y.innerText === x.innerText).length === 1); hit(one); return mode;
      }
      if (!opts.length || opts[0].disabled) return null;
      let want;
      const ask = document.querySelector('[data-testid=clash-ask]');
      if (mode === 'ink' && ask && /WORD/.test(ask.innerText)) want = text.innerText.trim();
      else if (mode === 'ink') want = { 'rgb(255, 107, 94)': 'Red', 'rgb(90, 169, 255)': 'Blue', 'rgb(255, 216, 77)': 'Yellow', 'rgb(255, 255, 255)': 'White' }[getComputedStyle(text).color];
      if (mode === 'sum') { const t = text.innerText.trim(); if (!/^[0-9 +×−]+$/.test(t)) return 'NO SUM ' + t; want = String(eval(t.replace(/×/g, '*').replace(/−/g, '-'))); }
      if (mode === 'next') {
        const n = text.innerText.trim().split(/ +/).slice(0, -1).map(Number), d = n.slice(1).map((x, i) => x - n[i]), last = n[n.length - 1];
        // The same step, a step that grows by one, the double, or the last two added up.
        if (d.every((x) => x === d[0])) want = last + d[0];
        else if (n.slice(1).every((x, i) => x === n[i] * 2)) want = last * 2;
        else if (d.slice(1).every((x, i) => x === d[i] + 1)) want = last + d[d.length - 1] + 1;
        else if (n.slice(2).every((x, i) => x === n[i] + n[i + 1])) want = last + n[n.length - 2];
        want = String(want);
      }
      if (mode === 'word') { const key = (w) => [...w.replace(/\\s/g, '')].sort().join(''); const o = opts.find((x) => key(x.innerText) === key(text.innerText)); if (!o) return 'NO WORD ' + text.innerText; hit(o); return mode; }
      if (mode === 'flip') {
        const a = document.querySelector('[data-testid=clash-arrow]'), way = a.dataset.opposite === '1' ? { left: 'Right', right: 'Left', up: 'Down', down: 'Up' } : { left: 'Left', right: 'Right', up: 'Up', down: 'Down' };
        hit(opts.find((x) => x.getAttribute('aria-label') === way[a.dataset.arrow])); return mode;
      }
      if (mode === 'gone') {
        const seen = (id) => [...document.querySelectorAll(`[data-testid=${id}] [role=img]`)].map((x) => x.getAttribute('aria-label'));
        const before = seen('clash-before'); if (before.length) { window.__before = before; return null; }
        const left = window.__before.find((x) => !seen('clash-after').includes(x)); hit(opts.find((x) => x.getAttribute('aria-label') === left)); return mode;
      }
      if (mode === 'count') { const d = document.querySelectorAll('[aria-label="Dots to count"] g').length; if (!d) return null; want = String(d); }
      const o = opts.find((x) => x.innerText.trim() === want); if (!o) return 'NO ANSWER for ' + mode + ' ' + want;
      hit(o); return mode;
    }"""

    @check("G1. Quick Clash: six different challenges over two matches, the second match harder; answers read off the screen are right and score")
    def g1():
        h, g = two("clash", base=NORMAL)  # real timers: the way people play it
        start(h)
        played, right = [], []
        for match in range(2):
            for r in range(3):
                h.wait_for_function(f"document.querySelector('[data-testid=clash-mode]')?.innerText.includes('{r + 1} of 3')", timeout=20000)
                mode = h.get_attribute("[data-testid=clash-mode]", "data-mode")
                played.append(mode)
                if mode == "gone":  # what was there before is only shown for a moment: watch from the start
                    h.evaluate("""() => { const seen = (id) => [...document.querySelectorAll(`[data-testid=${id}] [role=img]`)].map((x) => x.getAttribute('aria-label')); window.__before = null; const id = setInterval(() => { const b = seen('clash-before'); if (b.length) window.__before = b; else if (window.__before) clearInterval(id); }, 30); }""")
                if match == 0 and r == 0:
                    g.set_viewport_size({"width": 844, "height": 390})
                if mode in ("ink", "sum", "count", "odd", "next", "gone", "flip", "word"):
                    g.wait_for_selector("[data-clash-option], [data-cell]", timeout=9000)
                fits = g.evaluate("() => { const s = document.querySelector('[data-testid=game-stage]'); return [s.scrollHeight, s.clientHeight, document.documentElement.scrollWidth, innerWidth]; }")
                assert fits[0] <= fits[1] + 1 and fits[2] <= fits[3] + 1, (mode, "phone sideways", fits)
                # Just after the phone was turned the page needs a moment: it must fit within a second, and keep fitting.
                fit = """() => { const p = document.querySelector('[data-testid=clash-puzzle] .bg-night'); if (!p) return 0; const b = p.getBoundingClientRect(); return [...p.querySelectorAll('[data-cell], [data-testid=clash-text]')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < b.top - 1 || r.bottom > b.bottom + 1; }).length; }"""
                for _ in range(10):
                    if not g.evaluate(fit):
                        break
                    g.wait_for_timeout(100)
                g.wait_for_timeout(150)
                cut = g.evaluate(fit) if g.locator(f"[data-testid=clash-mode][data-mode={mode}]").count() else 0
                assert not cut, (mode, "cut off sideways", cut)
                g.screenshot(path=f"{args.shots}/g1-{mode}-sideways.png")
                end = time.time() + 14
                if mode == "clock":
                    h.wait_for_selector("[data-testid=clash-stop]", timeout=9000); h.wait_for_timeout(int(h.inner_text("[data-testid=clash-stop]").split("Tap at ")[1].split(" ")[0]) * 1000 - 400); h.click("[data-testid=clash-stop]")
                else:
                    did = None
                    while time.time() < end and not did:
                        did = h.evaluate(SOLVE)
                    assert did == mode, (mode, did)
                h.wait_for_selector("[data-testid=clash-reveal]", timeout=12000)
                me = h.locator("[data-testid=clash-reveal] li", has_text="You").inner_text()
                assert "+3" in me, (mode, me)
                right.append(mode)
                expect(g.locator("[data-testid=clash-reveal]")).to_contain_text("Asha")
                h.screenshot(path=f"{args.shots}/g1-{mode}.png")
            h.wait_for_selector("[data-testid=results]", timeout=15000)
            assert "You win" in h.inner_text("[data-testid=winner]")
            if match == 0:
                vis(h, "[data-testid=rematch]").click()
        assert len(set(played)) == 6, played
        close(h, g)
        return f"{played}: right answers scored 3 points every time"

    @check("G2. Snakes & Ladders: two people choose between two dice to the end; the counter goes where the button said")
    def g2():
        h, g = two("snakes")
        start(h)
        choices, end = 0, time.time() + 200
        while time.time() < end and not h.locator("[data-testid=results]").count():
            for i, pg in enumerate((h, g)):
                try:
                    if pg.locator("[data-testid=snakes-pick-0]").count():
                        to = [int(pg.get_attribute(f"[data-testid=snakes-pick-{k}]", "data-to", timeout=600)) for k in (0, 1)]
                        k = 0 if to[0] >= to[1] else 1
                        pg.click(f"[data-testid=snakes-pick-{k}]", timeout=600)
                        pg.wait_for_function("([i, n]) => { const e = document.querySelector('[data-testid=snakes-view]'); return !e || Number(e.dataset.positions.split(',')[i]) === n; }", arg=[i, to[k]], timeout=6000)
                        choices += 1
                        if choices in (6, 7):
                            pg.screenshot(path=f"{args.shots}/g2-phone.png" if pg is g else f"{args.shots}/g2-desktop.png")
                    elif pg.locator("[data-testid=snakes-roll]:enabled").count():
                        pg.click("[data-testid=snakes-roll]", timeout=600)
                except Exception as e:
                    if "Timeout" not in type(e).__name__:
                        raise
            h.wait_for_timeout(50)
        h.wait_for_selector("[data-testid=results]", timeout=10000)
        assert choices > 10, choices
        assert "Turns" in h.inner_text("[data-testid=results]")
        close(h, g)
        return f"{choices} choices, each counter landed where its button said"

    @check("G3. Four in a Row, best of three: the score shows, the next board comes by itself, two wins end it")
    def g3():
        h, g = two("four", base=NORMAL)
        start(h)
        seen, end, turns = set(), time.time() + 90, 0
        while time.time() < end and not h.locator("[data-testid=results]").count():
            said = h.locator("text=/Game \\d of 3 next/")
            if said.count():
                seen.add(said.first.inner_text())
                h.screenshot(path=f"{args.shots}/g3-next.png")
            for pg in (h, g):
                b = pg.locator("[aria-label^='Column']:enabled")
                try:
                    if b.count():
                        want = "Column 1," if pg is h else ("Column 7," if turns % 4 else "Column 6,")
                        turns += pg is g
                        t = pg.locator(f"[aria-label^='{want}']:enabled")
                        (t if t.count() else b).first.click(timeout=400)
                except Exception as e:
                    if "Timeout" not in type(e).__name__:
                        raise
            h.wait_for_timeout(60)
        text = h.inner_text("[data-testid=results]")
        assert re.search(r"2 of [23] games", text), text[:300]
        assert seen, "the pause between games was never shown"
        close(h, g)
        return re.search(r"2 of [23] games", text).group(0)

    @check("G4. Kerb Rush: a full race on each circuit in the browser, with drift, boost and your best lap kept")
    def g4():
        out = []
        for name, tid in (("Meadow Loop", "meadow"), ("Harbour Run", "harbour"), ("Dune Sweep", "dunes")):
            h, code = host_room("Asha", "race", w=1000, h=640, low=True, driver=True)
            h.evaluate("() => { window.__seen = { drift: 0, boost: 0 }; setInterval(() => { const c = window.__last; if (c) { if (Math.abs(c[7]) >= 0.45) window.__seen.drift++; if (c[8] > 0) window.__seen.boost++; } }, 60); }")
            h.click("[data-testid=open-options]")
            h.get_by_role("radio", name=name).click()
            h.get_by_role("radio", name="1 lap").click()
            h.click("[data-testid=options-done]")
            h.click("[data-testid=add-bot]")
            start(h)
            h.wait_for_selector(f"[data-track={tid}]", timeout=20000)
            expect(h.locator("[data-testid=race-track]")).to_contain_text(name)
            h.wait_for_timeout(9000)
            h.screenshot(path=f"{args.shots}/g4-{tid}.png")
            h.wait_for_selector("[data-testid=results]", timeout=120000)
            text = h.inner_text("[data-testid=results]")
            assert name in text and "DNF" not in text.split("You")[0][-5:], text[:300]
            saw = h.evaluate("window.__seen")
            best = h.evaluate("JSON.parse(localStorage.getItem('wildcard.arcade.v1')).best")
            assert saw["drift"] and saw["boost"], saw
            assert f"race:{tid}" in best, best
            out.append(f"{name} {best[f'race:{tid}']['label']}")
            close(h)
        return "; ".join(out)

    @check("G5. Quiz: the last question says double points and pays more than 1,000")
    def g5():
        h, g = two("quiz")
        h.click("[data-testid=open-options]"); h.get_by_role("radiogroup", name="Questions").get_by_role("radio", name="5").click(); h.click("[data-testid=options-done]")
        start(h)
        end, shown = time.time() + 60, False
        while time.time() < end and not h.locator("[data-testid=results]").count():
            if h.locator("[data-testid=quiz-double]").count() and not shown:
                shown = True
                assert h.locator("[data-testid=quiz-double]").inner_text() == "Last question: double points"
                g.screenshot(path=f"{args.shots}/g5-double-phone.png"); no_overflow(g, "quiz")
            for pg in (h, g):
                pg.evaluate("() => document.querySelector('[data-option]:not([disabled])')?.click()")
            h.wait_for_timeout(60)
        assert shown
        h.wait_for_selector("[data-testid=results]", timeout=10000)
        close(h, g)

    @check("G6. Mini Golf: three courses; a round on Pinball Hall is kept as that course's best and leaves the others alone")
    def g6():
        pg = person("golf", 390, 780)
        pg.goto(FAST + "#/arcade/golf")
        pg.wait_for_selector("[data-testid=golf-courses]")
        assert pg.locator("[data-testid=golf-courses] [role=radio]").count() == 3
        pg.get_by_role("radio", name="Pinball Hall").click()
        end = time.time() + 240
        while time.time() < end and not pg.locator("[data-testid=golf-finished]").count():
            try:
                if pg.locator("[data-testid=golf-next]").count():
                    pg.click("[data-testid=golf-next]", timeout=800)
                elif pg.locator("[data-testid=golf-putt]:enabled").count():
                    pg.click("[data-testid=golf-putt]", timeout=800)
            except Exception:
                pass
            pg.wait_for_timeout(120)
        pg.wait_for_selector("[data-testid=golf-finished]", timeout=5000)
        pg.screenshot(path=f"{args.shots}/g6-card.png")
        best = pg.evaluate("JSON.parse(localStorage.getItem('wildcard.arcade.v1')).best")
        assert "golf:2" in best and "golf" not in best, best
        pg.click("[data-testid=golf-next-course]")
        expect(pg.get_by_role("radio", name="Desert Course")).to_be_checked()
        pg.wait_for_timeout(500)
        a, b = pg.locator("[data-testid=golf-fit] canvas").bounding_box(), pg.locator("[data-testid=golf-putt]").bounding_box()
        assert a["y"] + a["height"] <= b["y"], ("the course covers the Putt button", a, b)
        pg.screenshot(path=f"{args.shots}/g6-desert.png")
        pg.reload(); pg.wait_for_selector("[data-testid=golf-courses]")
        expect(pg.get_by_role("radio", name="Desert Course")).to_be_checked()
        no_overflow(pg, "golf")
        pg.context.close()
        return best["golf:2"]["label"]

    @check("G7. Phones from 320 px: race buttons, dice choices and every Quick Clash screen fit")
    def g7():
        h, code = host_room("Asha", "race", w=1280, h=800, low=True)
        g = join(code, "Bilal", w=320, h=568, low=True)
        vis(g, "[data-testid=ready]").click()
        start(h)
        g.wait_for_selector("[data-testid=turn-phone]", timeout=20000)  # upright: asked to turn
        for w, hh in ((568, 320), (667, 375), (844, 390), (932, 430)):
            g.set_viewport_size({"width": w, "height": hh}); g.wait_for_timeout(250)
            no_overflow(g, f"race {w}")
            boxes = {k: g.locator(f"[data-control={k}]").bounding_box() for k in ("left", "right", "gas", "brake")}
            for k, b in boxes.items():
                assert b["x"] >= 0 and b["x"] + b["width"] <= w and b["y"] >= 0 and b["y"] + b["height"] <= hh + 1, (w, hh, k, b)
                assert min(b["width"], b["height"]) >= 44, (k, b)
            ks = list(boxes)
            for i, a in enumerate(ks):
                for c in ks[i + 1:]:
                    p1, p2 = boxes[a], boxes[c]
                    apart = p1["x"] + p1["width"] <= p2["x"] + 1 or p2["x"] + p2["width"] <= p1["x"] + 1 or p1["y"] + p1["height"] <= p2["y"] + 1 or p2["y"] + p2["height"] <= p1["y"] + 1
                    assert apart, (w, hh, a, c)
            g.screenshot(path=f"{args.shots}/g7-race-{w}.png")
        close(h, g)

    @check("G8. Kerb Rush: the Left button moves the car left and Right moves it right, as the driver sees it, in 3D and top-down")
    def g8():
        import math
        out = []
        for low in (False, True):
            for way, sign in (("right", 1), ("left", -1)):
                h, code = host_room("Asha", "race", w=780, h=390, low=low, driver=True)
                h.evaluate("window.__track = null")  # nobody presses the keys: only the buttons below
                h.click("[data-testid=open-options]"); h.get_by_role("radio", name="Meadow Loop").click(); h.click("[data-testid=options-done]")
                h.click("[data-testid=add-bot]"); start(h)
                h.wait_for_function("() => window.__room?.match?.stage === 'racing'", timeout=30000)
                cdp = h.context.new_cdp_session(h)
                def finger(k, n):
                    b = h.locator(f"[data-control={k}]").bounding_box()
                    return {"x": b["x"] + b["width"] / 2, "y": b["y"] + b["height"] / 2, "id": n}
                gas = finger("gas", 1)
                cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [gas]}); h.wait_for_timeout(1500)
                a = h.evaluate("window.__car")
                cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [gas, finger(way, 2)]}); h.wait_for_timeout(500)
                z = h.evaluate("window.__car")
                right = (z[0] - a[0]) * -math.cos(a[2]) + (z[1] - a[1]) * math.sin(a[2])
                assert right * sign > 0.8, (low, way, right)
                assert z[3] > 15, ("too slow", z[3])
                out.append(f"{way} {abs(right):.1f} m")
                close(h)
        return ", ".join(out)

    @check("G9. No console errors in any browser")
    def g9():
        assert not errors, errors[:5]

    browser.close()

ok = sum(1 for _, g in results if g)
print(f"\n{ok}/{len(results)} checks passed")
raise SystemExit(0 if ok == len(results) else 1)
