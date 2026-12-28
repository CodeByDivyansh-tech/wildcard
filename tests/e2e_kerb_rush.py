"""
Kerb Rush checks in real browsers: bumps, reversed circuits, automatic gas and
the time trial, driven to the end.

Run (server with quick timers on 3100 and a normal one on 2567):
  python3 tests/e2e_kerb_rush.py [--only K1]
"""
import argparse, json, os, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-kerb-rush")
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
    ["npx", "tsx", "-e", "import {Race} from '@toli/shared'; console.log(JSON.stringify(Object.fromEntries(Race.TRACK_IDS.map(id=>[id,{pts:Race.TRACKS[id].pts,tan:Race.TRACKS[id].tan,maxSpeed:Race.PHYS.maxSpeed}]))))"],
    cwd=os.path.join(HERE, "..", "apps", "server"), text=True).strip()
DRIVER = open(os.path.join(HERE, "autodriver.js")).read()
MAP_DRIVER = open(os.path.join(HERE, "minimap_driver.js")).read()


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

    def person(label, w=390, h=844, low=False, driver="", graphics="low", storage=None):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700)
        first = {"toli.graphics": graphics, "toli.steer": "buttons", **({"toli.lowData": "1"} if low else {}), **(storage or {})}
        c.add_init_script(f"try{{if(!sessionStorage.t){{sessionStorage.t=1;for(const [k,v] of Object.entries({json.dumps(first)}))localStorage.setItem(k,v)}}}}catch(e){{}}")
        if driver:
            c.add_init_script(f"window.__track={TRACK};" + driver)
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host_room(name, base, **kw):
        pg = person(name, **kw)
        pg.goto(base + "#/create?game=race")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        return pg, pg.wait_for_selector("[data-testid=room-code]", timeout=15000).inner_text().strip()

    def secs(text):
        m, s = re.search(r"(\d+):([\d.]+)", text).groups()
        return int(m) * 60 + float(s)

    @check("K1. Time trial alone on a phone: three laps, a time, a medal, and the run stays after a reload")
    def k1():
        pg = person("Solo", driver=MAP_DRIVER)
        sent = []
        pg.on("websocket", lambda w: sent.append(w.url))
        pg.goto(NORMAL + "#/game/race")
        pg.click("[data-testid=play-trial]")
        pg.get_by_role("radio", name="Dune Sweep").click()
        pg.screenshot(path=f"{args.shots}/k1-choose.png", full_page=True)
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-control=gas]", timeout=20000)
        assert pg.locator("[data-testid=race-pos]").count() == 0, "position shown with nobody to race"
        pg.wait_for_timeout(9000)
        pg.screenshot(path=f"{args.shots}/k1-driving.png")
        pg.wait_for_selector("[data-testid=trial-finish]", timeout=300000)
        pg.wait_for_timeout(1500)
        pg.screenshot(path=f"{args.shots}/k1-finish.png")
        t = secs(pg.inner_text("[data-testid=trial-time]"))
        assert "first time" in pg.inner_text("[data-testid=trial-verdict]")
        assert not sent, f"the trial opened a connection: {sent}"
        pg.reload()
        pg.wait_for_selector("[data-testid=trial-start]")
        label = pg.inner_text("[data-testid=trial-start]")
        assert abs(secs(label) - t) < 0.02, label
        # Again: the ghost is there, and the gap to it is live.
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-testid=trial-gap]", timeout=20000)
        dots = pg.locator("[data-testid=mini-map] circle").count()
        assert dots == 2, dots
        pg.wait_for_timeout(16000)
        gap = pg.inner_text("[data-testid=trial-gap]")
        pg.screenshot(path=f"{args.shots}/k1-ghost.png")
        pg.click("[data-testid=trial-restart]")
        pg.wait_for_selector("[data-testid=race-track]", timeout=5000)
        pg.context.close()
        return f"{t:.2f} s, gap to the ghost after 12 s: {gap}"

    @check("K2. A quicker run replaces the ghost, a slower one doesn't, and one tap races again")
    def k2():
        pg = person("Twice", low=True, driver=MAP_DRIVER)
        pg.goto(NORMAL + "#/arcade/race")
        times = []
        for n, pace in enumerate((0.62, 0.8, 0.62)):
            pg.evaluate(f"window.__pace={pace}")
            pg.click("[data-testid=trial-start]" if n == 0 else "[data-testid=trial-again]")
            pg.wait_for_selector("[data-testid=trial-finish]", state="detached", timeout=5000)
            pg.wait_for_selector("[data-testid=trial-finish]", timeout=300000)
            times.append((secs(pg.inner_text("[data-testid=trial-time]")), pg.inner_text("[data-testid=trial-verdict]")))
        pg.click("[data-testid=trial-change]")
        best = secs(pg.inner_text("[data-testid=trial-start]"))
        assert times[1][0] < times[0][0] and "New best" in times[1][1], times
        assert "behind your best" in times[2][1], times
        assert abs(best - times[1][0]) < 0.02, (best, times)
        pg.context.close()
        return str([round(t[0], 2) for t in times])

    @check("K3. The host picks a direction, everyone sees it, and the race is on the reversed circuit")
    def k3():
        h, code = host_room("Asha", FAST)
        f = person("Ravi")
        f.goto(FAST + f"#/join/{code}")
        if "guest" in f.url or f.locator("input").count():
            f.locator("input").last.fill("Ravi")
            f.locator("button[type=submit]").last.click()
        f.wait_for_selector("[data-testid=open-options]", timeout=20000)
        h.click("[data-testid=open-options]")
        assert h.get_by_role("radiogroup", name="Direction").count() == 0, "a direction with no circuit chosen"
        h.get_by_role("radio", name="Harbour Run").click()
        h.get_by_role("radio", name="Reversed").click()
        expect(h.get_by_role("radio", name="Reversed")).to_have_attribute("aria-checked", "true")
        h.screenshot(path=f"{args.shots}/k3-options.png")
        f.click("[data-testid=open-options]")
        expect(f.get_by_role("radio", name="Reversed")).to_have_attribute("aria-checked", "true")
        assert f.get_by_role("radio", name="Reversed").is_disabled()
        f.click("[data-testid=options-done]")
        h.get_by_role("radio", name="Dune Sweep").click()
        expect(h.get_by_role("radio", name="Reversed")).to_have_attribute("aria-checked", "true")
        h.click("[data-testid=options-done]")
        ready = f.locator("[data-testid=ready]")
        if ready.count():
            ready.first.click()
        h.click("[data-testid=start]")
        for pg in (h, f):
            v = pg.wait_for_selector("[data-testid=race-view]", timeout=20000)
            assert v.get_attribute("data-track") == "dunes-r", v.get_attribute("data-track")
        h.context.close(); f.context.close()

    @check("K4. Two phones in a race with computers: both feel their bumps")
    def k4():
        feel = "window.__buzz=[];navigator.vibrate=(ms)=>{window.__buzz.push([Date.now(),ms]);return true};"
        h, code = host_room("Asha", NORMAL, low=False, driver=feel + DRIVER)
        f = person("Ravi", driver=feel + DRIVER)
        f.goto(NORMAL + f"#/join/{code}")
        f.locator("input").last.fill("Ravi")
        f.locator("button[type=submit]").last.click()
        f.wait_for_selector("[data-testid=open-options]", timeout=20000)
        for _ in range(4):
            h.click("[data-testid=add-bot]")
            h.wait_for_timeout(150)
        ready = f.locator("[data-testid=ready]")
        if ready.count():
            ready.first.click()
        h.click("[data-testid=start]")
        for pg in (h, f):
            pg.wait_for_selector("[data-control=gas]", timeout=20000)
        got = [0, 0]
        for _ in range(60):
            h.wait_for_timeout(1000)
            got = [pg.evaluate("window.__buzz.filter(b=>b[1]>=12).length") for pg in (h, f)]
            if min(got) >= 1:
                break
        assert min(got) >= 1, f"bumps felt: {got}"
        h.context.close(); f.context.close()
        return f"bumps felt so far: {got}"

    @check("K5. Automatic gas: no GAS button, the car keeps going, and Brake still stops it")
    def k5():
        pg = person("Auto", driver="window.__noGas=1;" + MAP_DRIVER)
        pg.goto(NORMAL + "#/arcade/race")
        pg.wait_for_selector("[data-testid=trial-start]")
        pg.click("[data-testid=game-menu]") if pg.locator("[data-testid=game-menu]").count() else pg.get_by_role("button", name="Settings").click()
        pg.get_by_role("switch", name="Kerb Rush: automatic gas").click()
        pg.screenshot(path=f"{args.shots}/k5-menu.png")
        pg.keyboard.press("Escape")
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-control=brake]", timeout=20000)
        assert pg.locator("[data-control=gas]").count() == 0
        pg.wait_for_timeout(8000)
        v = pg.evaluate("window.__v")
        assert v > 15, f"speed {v}"
        pg.screenshot(path=f"{args.shots}/k5-auto.png")
        pg.evaluate("window.__brake=1")
        pg.wait_for_function("+document.querySelector('[data-testid=race-view]').innerText.match(/(\\d+) km/)[1] <= 12", timeout=2500)
        pg.context.close()
        return f"{v * 3.6:.0f} km/h without touching gas"

    @check("K6. An old Meadow Loop best lap is cleared once and the race says why; other bests stay")
    def k6():
        old = json.dumps({"favourites": [], "recent": [], "progress": {}, "best": {"race:meadow": {"value": 20000, "label": "0:20.0", "at": 1}, "race:dunes": {"value": 31000, "label": "0:31.0", "at": 1}}})
        pg = person("Old", storage={"wildcard.arcade.v1": old})
        pg.goto(NORMAL + "#/arcade/race")
        pg.click("[data-testid=trial-start]")
        assert "New S-bend" in pg.wait_for_selector("[data-testid=race-track]", timeout=20000).inner_text()
        best = pg.evaluate("JSON.parse(localStorage['wildcard.arcade.v1']).best")
        assert "race:meadow" not in best and best["race:dunes"]["value"] == 31000, best
        pg.context.close()

    @check("K7. The trial's screens fit small phones, big phones, sideways and a laptop")
    def k7():
        for w, h in ((320, 568), (390, 844), (844, 390), (1280, 760)):
            pg = person(f"{w}", w=w, h=h)
            pg.goto(NORMAL + "#/arcade/race")
            pg.wait_for_selector("[data-testid=trial-start]")
            wide = pg.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert wide <= 0, f"{w}: {wide}px too wide"
            pg.click("[data-testid=trial-start]")
            pg.wait_for_selector("[data-testid=trial-restart]", timeout=20000)
            pg.wait_for_timeout(5200)
            pg.screenshot(path=f"{args.shots}/k7-{w}.png")
            for s in ("[data-control=left]", "[data-control=right]", "[data-control=gas]", "[data-control=drift]", "[data-control=brake]", "[data-testid=trial-restart]"):
                b = pg.locator(s).bounding_box()
                assert b["x"] >= 0 and b["x"] + b["width"] <= w + 0.5 and b["y"] >= 0 and b["y"] + b["height"] <= h + 0.5, f"{w}x{h} {s} {b}"
            pg.context.close()

    browser.close()

for e in errors[:12]:
    print("CONSOLE", e)
ok = sum(1 for r in results if r[1])
print(f"\n{ok}/{len(results)} passed, {len(errors)} console errors")
raise SystemExit(0 if ok == len(results) and not errors else 1)
