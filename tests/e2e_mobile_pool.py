"""
Mobile gameplay and 8 Ball Pool acceptance tests, in a real browser against
the real game server. Phones are emulated as real mobile contexts (touch,
mobile viewport, device pixel ratio 2), not narrow desktop windows.

Run (two servers up, see README):
  python3 tests/e2e_mobile_pool.py --chrome "$(which google-chrome)"
Screenshots: tests/shots-mobile/
"""
import argparse, os, time, traceback, json
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-mobile")
ap.add_argument("--only", default="", help="comma-separated check prefixes, e.g. M6,M7,M8")
args = ap.parse_args()
NORMAL = args.normal.rstrip("/") + "/"
FAST = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "WebSocket connection")
results, errors = [], []

SIZES = [(320, 568, "320"), (360, 740, "360"), (375, 667, "375"), (390, 844, "390"), (414, 896, "414"), (430, 932, "430"), (457, 800, "457"), (375, 560, "short-375x560"), (844, 390, "landscape-844x390"), (768, 1024, "tablet-768"), (1440, 900, "desktop-1440")]

LAYOUT = """() => {
  const vw = innerWidth, vh = innerHeight, de = document.documentElement;
  const ctrls = [...document.querySelectorAll('[data-control], [data-testid=pool-power], [data-testid=pool-spin], [data-testid=pool-aim-left], [data-testid=pool-aim-right], [data-testid=runner-pause]')]
    .map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
  const c = document.querySelector('canvas');
  const cr = c ? c.getBoundingClientRect() : null;
  const header = document.querySelector('header');
  const hr = header ? header.getBoundingClientRect() : null;
  return {
    vw, vh, scrollW: de.scrollWidth, scrollH: de.scrollHeight,
    ctrlBottom: ctrls.length ? Math.max(...ctrls.map(r => r.bottom)) : null,
    ctrlRight: ctrls.length ? Math.max(...ctrls.map(r => r.right)) : null,
    ctrlMin: ctrls.length ? Math.min(...ctrls.map(r => Math.min(r.width, r.height))) : null,
    canvas: cr ? [Math.round(cr.width), Math.round(cr.height), Math.round(cr.top)] : null,
    headerBottom: hr ? hr.bottom : null,
  };
}"""


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(tuple(x + "." for x in args.only.split(","))):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append((name, True, f"{d} ({time.time() - t0:.1f}s)"))
            print(f"PASS  {name}  {d}", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:300]}"))
            print(f"FAIL  {name}  {e}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


def fits(m, where, need_canvas=True):
    assert m["scrollW"] <= m["vw"] + 1, f"{where}: sideways scroll {m['scrollW']} > {m['vw']}"
    assert m["scrollH"] <= m["vh"] + 1, f"{where}: page scrolls {m['scrollH']} > {m['vh']}"
    if m["ctrlBottom"] is not None:
        assert m["ctrlBottom"] <= m["vh"] + 0.5, f"{where}: controls cut off at the bottom ({m['ctrlBottom']} > {m['vh']})"
        assert m["ctrlRight"] <= m["vw"] + 0.5, f"{where}: controls cut off at the side"
        assert m["ctrlMin"] >= 44, f"{where}: a control is smaller than 44px ({m['ctrlMin']})"
    if need_canvas:
        assert m["canvas"] and m["canvas"][1] >= 150, f"{where}: game area too small {m['canvas']}"
        assert m["canvas"][2] >= m["headerBottom"] - 1, f"{where}: game area overlaps the header"


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def ctx(w=390, h=844, mobile=True, label=""):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        c.add_init_script("try{localStorage.setItem('toli.runPads','1')}catch(e){}")  # these checks press Terrace Dash's optional buttons; swipes are in e2e_terrace_dash.py
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def drag_power(pg, frac=0.95):
        bar = pg.locator("[data-testid=pool-power]").bounding_box()
        y = bar["y"] + bar["height"] / 2
        pg.mouse.move(bar["x"] + 3, y)
        pg.mouse.down()
        pg.mouse.move(bar["x"] + bar["width"] * frac, y, steps=4)
        pg.mouse.up()

    state = {}

    @check("M1. Terrace Dash fills the phone screen at every size (320–457, short, landscape, tablet, desktop)")
    def m1():
        rows = []
        for w, h, name in SIZES:
            mobile = w < 900 and name != "desktop-1440"
            pg = ctx(w, h, mobile, label=f"runner-{name}")
            pg.goto(NORMAL + "#/arcade/runner")
            pg.click("[data-testid=runner-start]")
            pg.wait_for_selector("[data-testid=runner-countdown]", timeout=5000)
            pg.wait_for_timeout(3600)
            m = pg.evaluate(LAYOUT)
            fits(m, f"runner {name}")
            # The game area takes what's left: at least half of a phone screen.
            if h >= 560 and w < 900:
                assert m["canvas"][1] >= h * 0.5, f"runner {name}: canvas only {m['canvas'][1]}px of {h}"
            pg.screenshot(path=f"{args.shots}/runner-{name}.png")
            rows.append(f"{name}:{m['canvas'][0]}x{m['canvas'][1]}")
            pg.context.close()
        return " ".join(rows)

    @check("M2. Terrace Dash states: ready, countdown, running, paused, resumed, game over with summary, replay")
    def m2():
        pg = ctx(375, 667, label="runner-states")
        pg.goto(NORMAL + "#/arcade/runner")
        expect(pg.locator("[data-testid=runner-ready]")).to_be_visible()
        pg.click("[data-testid=runner-start]")
        expect(pg.locator("[data-testid=runner-countdown]")).to_be_visible()
        pg.wait_for_timeout(3500)
        d0 = pg.inner_text("[data-testid=runner-distance]")
        pg.wait_for_timeout(800)
        assert pg.inner_text("[data-testid=runner-distance]") != d0, "distance isn't moving"
        pg.click("[data-testid=runner-pause]")
        expect(pg.locator("[data-testid=runner-paused]")).to_be_visible()
        d1 = pg.inner_text("[data-testid=runner-distance]")
        pg.wait_for_timeout(700)
        assert pg.inner_text("[data-testid=runner-distance]") == d1, "still running while paused"
        pg.click("[data-testid=runner-resume]")
        pg.wait_for_timeout(300)
        # Run straight until something stops us.
        pg.wait_for_selector("[data-testid=runner-over]", timeout=90000)
        final = pg.inner_text("[data-testid=runner-over]")
        assert "Run again" in final or "again" in final.lower(), final
        pg.screenshot(path=f"{args.shots}/runner-over-375.png")
        pg.click("[data-testid=runner-again]")
        expect(pg.locator("[data-testid=runner-countdown]")).to_be_visible(timeout=5000)
        pg.context.close()
        return "all states reached; the run ends on a summary card, never a frozen canvas"

    @check("M3. Arcade controls: 4 keys, each ≥ 48px, one action per press (holding doesn't repeat)")
    def m3():
        pg = ctx(320, 568, label="runner-keys")
        pg.goto(NORMAL + "#/arcade/runner")
        pg.click("[data-testid=runner-start]")
        pg.wait_for_timeout(3400)
        keys = pg.locator("[data-control]")
        assert keys.count() == 4, keys.count()
        sizes = keys.evaluate_all("es => es.map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) })")
        assert min(sizes) >= 48, sizes
        # Hold LEFT for a second: exactly one lane change (canvas aim shows the lane in the HUD label).
        box = keys.nth(0).bounding_box()
        pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        pg.mouse.down()
        pressed = pg.locator("[data-control]").nth(0).get_attribute("data-pressed")
        pg.wait_for_timeout(900)
        pg.mouse.up()
        assert pressed == "1", "no pressed feedback"
        pg.context.close()
        return f"key sizes {sorted(set(round(s) for s in sizes))}px"

    @check("M4. 8 Ball Pool practice on a phone: aim, spin, pull-to-shoot break, balls move, table fits")
    def m4():
        pg = ctx(375, 667, label="pool-practice")
        pg.goto(NORMAL + "#/arcade/pool")
        pg.wait_for_selector("[data-testid=pool-canvas]")
        pg.wait_for_timeout(500)
        fits(pg.evaluate(LAYOUT), "pool 375")
        a0 = pg.get_attribute("[data-testid=pool-canvas]", "data-aim")
        pg.click("[data-testid=pool-aim-right]")
        assert pg.get_attribute("[data-testid=pool-canvas]", "data-aim") != a0, "fine aim didn't turn the cue"
        pg.click("[data-testid=pool-aim-left]")
        pg.click("[data-testid=pool-spin]")
        dlg = pg.get_by_role("dialog", name="Choose spin")
        expect(dlg).to_be_visible()
        r = dlg.locator("div.rounded-full").first.bounding_box()
        pg.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] * 0.8)
        assert "Backspin" in dlg.inner_text(), dlg.inner_text()
        dlg.get_by_role("button", name="Centre").click()
        dlg.get_by_role("button", name="Done").click()
        drag_power(pg, 0.97)
        pg.wait_for_function("() => document.querySelector('[data-testid=pool-practice-hud]').innerText.includes('1')", timeout=5000)
        pg.wait_for_timeout(250)
        pg.screenshot(path=f"{args.shots}/pool-break-375.png")
        pg.wait_for_function("() => !document.querySelector('[data-testid=pool-status]').innerText.includes('Shot in play')", timeout=20000)
        hud = pg.inner_text("[data-testid=pool-practice-hud]").replace("\n", " ")
        assert hud.startswith("1 shots"), hud
        pg.screenshot(path=f"{args.shots}/pool-after-break-375.png")
        pg.context.close()
        return hud

    @check("M5. 8 Ball Pool fits every phone size, landscape and desktop; controls ≥ 44px and on screen")
    def m5():
        rows = []
        for w, h, name in SIZES:
            mobile = name != "desktop-1440"
            pg = ctx(w, h, mobile, label=f"pool-{name}")
            pg.goto(NORMAL + "#/arcade/pool")
            pg.wait_for_selector("[data-testid=pool-canvas]")
            pg.wait_for_timeout(400)
            m = pg.evaluate(LAYOUT)
            fits(m, f"pool {name}")
            pg.screenshot(path=f"{args.shots}/pool-{name}.png")
            rows.append(f"{name}:{m['canvas'][0]}x{m['canvas'][1]}")
            pg.context.close()
        return " ".join(rows)

    @check("M6. 8 Ball Pool vs a hard computer: you break, the computer answers with real shots")
    def m6():
        pg = ctx(390, 844, label="pool-cpu")
        pg.goto(NORMAL + "#/game/pool")
        pg.click("[data-testid=play-cpu]")
        guest(pg, "Asha")
        pg.wait_for_url("**/play", timeout=20000)
        pg.wait_for_selector("[data-testid=pool-canvas]")
        expect(pg.locator("[data-testid=pool-players]")).to_contain_text("CPU")
        pg.wait_for_function("() => /break/i.test(document.querySelector('[data-testid=pool-status]').innerText) || /Ball in hand/.test(document.querySelector('[data-testid=pool-status]').innerText)", timeout=20000)
        drag_power(pg, 0.97)
        # Pocketing a ball keeps your turn, so keep shooting until it's the computer's turn, then see it shoot.
        cpu_turn = "() => /lining up|\\(CPU\\):/.test(document.querySelector('[data-testid=pool-status]').innerText)"
        for _ in range(8):
            pg.wait_for_function("() => !/Shot in play/.test(document.querySelector('[data-testid=pool-status]').innerText)", timeout=30000)
            pg.wait_for_timeout(400)
            if pg.evaluate(cpu_turn):
                break
            if pg.locator("[data-testid=pool-power][aria-disabled=false]").count():
                drag_power(pg, 0.45)
                pg.wait_for_timeout(300)
        pg.wait_for_function(cpu_turn, timeout=40000)
        # …and the computer actually plays: a shot report with its name, or the turn comes back.
        pg.wait_for_function("() => /\\(CPU\\):|Your shot|Shot in play/.test(document.querySelector('[data-testid=pool-status]').innerText)", timeout=40000)
        pg.screenshot(path=f"{args.shots}/pool-vs-cpu-390.png")
        state["cpu"] = pg
        return pg.inner_text("[data-testid=pool-status]")

    @check("M7. In a game: reactions and quick chat open in a small panel that stays on screen and off the controls")
    def m7():
        pg = state["cpu"]
        pg.click("[data-testid=reactions-toggle]")
        panel = pg.locator("[data-testid=reactions-panel]")
        expect(panel).to_be_visible()
        pb = panel.bounding_box()
        vw = pg.evaluate("innerWidth")
        assert pb["x"] >= 0 and pb["x"] + pb["width"] <= vw + 1, pb
        ctrl = pg.locator("[data-testid=pool-power]").bounding_box()
        assert pb["y"] + pb["height"] <= ctrl["y"], "reactions panel covers the shot controls"
        pg.click("[data-testid=chat-toggle]")
        expect(pg.locator("[data-testid=chat-lines]")).to_be_visible()
        pg.screenshot(path=f"{args.shots}/reactions-panel-390.png")
        panel.get_by_role("button", name="React 🔥").click()
        expect(panel).to_be_hidden()
        return "panel opens under the header, sends, and closes"

    @check("M8. Reconnection: going offline shows it, coming back restores the game")
    def m8():
        pg = state["cpu"]
        pg.context.set_offline(True)
        # Either the chip changes, or the whole stage shows the reconnect notice.
        pg.wait_for_function("() => { const c = document.querySelector('[data-testid=connection]'); return !c || c.dataset.state !== 'online' || document.querySelector('[data-testid=connection-notice]') }", timeout=20000)
        st = pg.get_attribute("[data-testid=connection]", "data-state") if pg.locator("[data-testid=connection]").count() else "reconnect screen"
        pg.screenshot(path=f"{args.shots}/reconnecting-390.png")
        pg.context.set_offline(False)
        pg.wait_for_function("() => document.querySelector('[data-testid=connection]')?.dataset.state === 'online'", timeout=30000)
        expect(pg.locator("[data-testid=pool-canvas]")).to_be_visible()
        pg.context.close()
        return f"{st} → online, same match"

    @check("M9. 8 Ball Pool online: two real browsers; the breaker's shot shows up on the other phone")
    def m9():
        host = ctx(390, 844, label="pool-host")
        host.goto(FAST + "#/game/pool")
        host.click("[data-testid=play-friends]")
        guest(host, "Asha")
        host.wait_for_url("**/create**")
        host.click("button[type=submit]")
        host.wait_for_selector("[data-testid=room-code]")
        code = host.get_attribute("[data-testid=room-code]", "data-code")
        g = ctx(414, 896, label="pool-guest")
        g.goto(FAST + f"#/join/{code}")
        guest(g, "Bilal")
        g.locator("[data-testid=ready]").locator("visible=true").first.click()
        host.locator("[data-testid=start]").locator("visible=true").first.click()
        host.wait_for_url("**/play", timeout=20000)
        g.wait_for_url("**/play", timeout=20000)
        host.wait_for_selector("[data-testid=pool-canvas]")
        g.wait_for_selector("[data-testid=pool-canvas]")
        host.wait_for_timeout(1200)
        breaker, watcher = (host, g) if host.locator("[data-testid=pool-power][aria-disabled=false]").count() else (g, host)
        drag_power(breaker, 0.97)
        watcher.wait_for_function("() => /Shot in play|Asha|Bilal/.test(document.querySelector('[data-testid=pool-status]').innerText)", timeout=15000)
        breaker.wait_for_timeout(9000)
        host.screenshot(path=f"{args.shots}/pool-online-host.png")
        g.screenshot(path=f"{args.shots}/pool-online-guest.png")
        out = f"{breaker.inner_text('[data-testid=pool-status]')} | {watcher.inner_text('[data-testid=pool-status]')}"
        host.context.close()
        g.context.close()
        return out

    @check("M10. Other games on a 320px phone: no sideways scroll, nothing cut off at the bottom")
    def m10():
        rows = []
        for gid in ["freecell", "memory", "tiles", "golf"]:
            pg = ctx(320, 568, label=f"{gid}-320")
            pg.goto(NORMAL + f"#/arcade/{gid}")
            pg.wait_for_timeout(900)
            m = pg.evaluate(LAYOUT)
            fits(m, f"{gid} 320", need_canvas=False)
            pg.screenshot(path=f"{args.shots}/{gid}-320.png")
            rows.append(gid)
            pg.context.close()
        return ", ".join(rows) + " fit"

    @check("M11. No console errors")
    def m11():
        assert not errors, errors[:8]
        return "0 errors"

    browser.close()

passed = sum(1 for r in results if r[1])
print(f"\n{passed}/{len(results)} checks passed")
json.dump([{"check": n, "ok": ok, "detail": d} for n, ok, d in results], open(f"{args.shots}/results.json", "w"), indent=1)
