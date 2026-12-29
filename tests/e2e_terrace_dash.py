"""
Terrace Dash in real browsers: swipes, first-time tips, goals, today's run, 3D and
the simple view.

Run (normal server on 2567):
  python3 tests/e2e_terrace_dash.py [--only T1]
"""
import argparse, json, os, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-terrace-dash")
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

    def person(label, w=390, h=844, low=True, driver="", graphics="low", storage=None, touch=True):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=touch, has_touch=touch)
        first = {"toli.graphics": graphics, **({"toli.lowData": "1"} if low else {}), **(storage or {})}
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

    class Phone:
        """Fingers and tilting, sent the way a browser gets them from a real phone."""

        def __init__(self, pg):
            self.pg, self.cdp, self.fingers = pg, pg.context.new_cdp_session(pg), {}

        def _send(self, kind):
            self.cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in self.fingers.items()]})

        def down(self, i, x, y):
            self.fingers[i] = (x, y)
            self._send("touchStart")

        def move(self, i, x, y):
            self.fingers[i] = (x, y)
            self._send("touchMove")

        def up(self, i):
            x, y = self.fingers.pop(i)
            self.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": [{"x": x, "y": y, "id": i}]})

        def cancel(self):
            self.fingers = {}
            self._send("touchCancel")


        def swipe(self, dx, dy, x=195, y=560, steps=4):
            self.down(1, x, y)
            for i in range(1, steps + 1):
                self.move(1, x + dx * i / steps, y + dy * i / steps)
            self.up(1)

    def moves(pg):
        return pg.get_attribute("[data-testid=runner-stage]", "data-moves") or ""

    def begin(pg, path="#/arcade/runner"):
        pg.goto(NORMAL + path)
        pg.click("[data-testid=runner-start]", timeout=60000)
        pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)

    def dies(pg, timeout=120000):
        pg.wait_for_selector("[data-testid=runner-over]", timeout=timeout)

    @check("T1. A phone: no buttons over the roofs; four swipes make four moves; one long drag can make two")
    def t1():
        pg = person("Swipes")
        begin(pg)
        assert pg.locator("[data-control]").count() == 0, "buttons are showing"
        ph = Phone(pg)
        for dx, dy, want in ((-60, 4, "L"), (60, -5, "R"), (3, -60, "J")):
            n = len(moves(pg))
            ph.swipe(dx, dy)
            pg.wait_for_timeout(50)
            assert moves(pg)[n:] == want, (want, moves(pg))
        pg.wait_for_timeout(700)
        n = len(moves(pg))
        ph.swipe(-4, 60)
        pg.wait_for_timeout(50)
        assert moves(pg)[n:] == "S", moves(pg)
        # Up and then left without lifting.
        n = len(moves(pg))
        ph.down(1, 195, 560); ph.move(1, 196, 520); ph.move(1, 196, 515); ph.move(1, 150, 512); ph.up(1)
        pg.wait_for_timeout(50)
        assert moves(pg)[n:].startswith("JL"), moves(pg)[n:]
        pg.context.close()
        return "L R J S, then J L in one drag"

    @check("T2. A tap, a tremble or a slow slide of a resting thumb is not a move")
    def t2():
        pg = person("Rest")
        begin(pg)
        ph = Phone(pg)
        ph.down(1, 195, 560); ph.up(1)
        ph.down(1, 195, 560)
        for i in range(8):
            ph.move(1, 195 + (i % 3) * 3, 560 + (i % 2) * 4)
        ph.up(1)
        pg.wait_for_timeout(60)
        assert moves(pg) == "", moves(pg)
        assert pg.evaluate("scrollY") == 0
        pg.context.close()

    @check("T3. The first run shows each swipe when it is needed, once")
    def t3():
        pg = person("New", low=True)
        seen = []
        for _ in range(3):
            begin(pg) if not seen and not pg.locator("[data-testid=runner-stage]").count() else None
            while not pg.locator("[data-testid=runner-over]").count():
                t = pg.locator("[data-testid=runner-tip]")
                if t.count():
                    tip = t.first.get_attribute("data-tip")
                    seen.append(tip)
                    if len(seen) == 1:
                        pg.screenshot(path=f"{args.shots}/t3-tip.png")
                    pg.keyboard.press({"L": "ArrowLeft", "R": "ArrowRight", "J": "ArrowUp", "S": "ArrowDown"}[tip])
                pg.wait_for_timeout(40)
            kinds = ["L" if x == "R" else x for x in seen]
            assert len(kinds) == len(set(kinds)), f"shown twice: {seen}"
            if len(kinds) == 3:
                break
            pg.click("[data-testid=runner-again]")
            pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
        assert kinds, "no tip at all"
        pg.context.close()
        # Someone who can steer already still gets the other two. Rooftops 20 begin with a hurdle, 15 with a bar.
        first, seen = seen, []
        pg = person("Steers", low=True, storage={"wildcard.runner.taught": "L"})
        pg.add_init_script("window.__roofs=20;Math.random=()=>(window.__roofs+.5)/2**31")
        for n, (roofs, want) in enumerate(((20, ["J"]), (15, ["S"]), (20, []), (15, []))):
            pg.evaluate(f"window.__roofs={roofs}") if n else None
            if n:
                pg.click("[data-testid=runner-again]")
                pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
            else:
                begin(pg)
            got = []
            while not pg.locator("[data-testid=runner-over]").count() and len(got) < 3:
                t = pg.locator("[data-testid=runner-tip]")
                if t.count():
                    got.append(t.first.get_attribute("data-tip"))
                    pg.keyboard.press({"J": "ArrowUp", "S": "ArrowDown"}[got[-1]])
                pg.wait_for_timeout(40)
            assert got[:1] == want[:1] and len(set(got)) == len(got), (roofs, got)
            dies(pg)
            seen += got
        assert pg.locator("[data-testid=runner-tip]").count() == 0, "a tip was left on the screen"
        pg.context.close()
        return f"tips: {first}, then {seen}"

    @check("T4. Goals remember what was added up, and an old best stays beside the new one")
    def t4():
        old = json.dumps({"favourites": [], "recent": [], "progress": {}, "best": {"runner": {"value": 917, "label": "917 pts", "at": 1}}})
        pg = person("Goals", low=True, storage={"wildcard.arcade.v1": old, "wildcard.runner.taught": "LJS"})
        pg.goto(NORMAL + "#/arcade/runner")
        assert "917 pts" in pg.wait_for_selector("[data-testid=runner-ready]").inner_text()
        pg.click("[data-testid=runner-start]")
        pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
        jumps = 0
        while not pg.locator("[data-testid=runner-over]").count():
            pg.keyboard.press("ArrowUp"); jumps += 1
            pg.wait_for_timeout(750)
        said = int(re.search(r"Jump 25 times\s+(\d+)/25|Jump 25 times\s+(Done)", pg.inner_text("[data-testid=runner-goals]")).group(1))
        assert 1 <= said <= jumps
        best = pg.evaluate("JSON.parse(localStorage['wildcard.arcade.v1']).best")
        assert best["runner:old"]["value"] == 917 and best["runner"]["value"] > 0, best
        pg.reload()
        assert f"{said}/25" in pg.wait_for_selector("[data-testid=runner-ready]").inner_text()
        pg.context.close()
        return f"{said} jumps kept"

    @check("T5. Today's run is the same rooftops again and again")
    def t5():
        out = []
        pg = person("Daily", low=True, storage={"wildcard.runner.taught": "LJS"})
        pg.goto(NORMAL + "#/game/runner")
        pg.click("[data-testid=play-daily]")
        for n in range(2):
            pg.click("[data-testid=runner-start]" if n == 0 else "[data-testid=runner-again]")
            dies(pg)
            out.append(pg.inner_text("[data-testid=runner-over]").split("DISTANCE")[-1].split("m")[0].strip() if "DISTANCE" in pg.inner_text("[data-testid=runner-over]") else re.search(r"(\d+) m", pg.inner_text("[data-testid=runner-over]")).group(1))
            pg.wait_for_timeout(200)
        assert out[0] == out[1], out
        pg.context.close()
        return f"{out[0]} m both times without moving"

    @check("T6. 3D on phones and a laptop: opens, runs, pauses, resumes, ends; nothing is cut off")
    def t6():
        for w, h, touch in ((320, 568, True), (390, 844, True), (844, 390, True), (1280, 760, False)):
            pg = person(f"3D {w}", w=w, h=h, low=False, touch=touch, storage={"wildcard.runner.taught": "LJS"})
            pg.goto(NORMAL + "#/arcade/runner")
            pg.wait_for_selector("[data-testid=runner-start]", timeout=60000)
            assert pg.locator("[data-testid=runner-3d] canvas").count() == 1
            pg.wait_for_timeout(400)
            seen = lambda s: (lambda b: b["y"] >= 0 and b["y"] + b["height"] <= h)(pg.locator(s).bounding_box())
            assert seen("[data-testid=runner-start]"), f"{w}x{h}: Start is out of sight"
            pg.screenshot(path=f"{args.shots}/t6-{w}-ready.png")
            assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0
            pg.click("[data-testid=runner-start]")
            pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
            pg.wait_for_timeout(700)
            pg.click("[data-testid=runner-pause]")
            d = pg.inner_text("[data-testid=runner-distance]")
            pg.wait_for_timeout(500)
            assert pg.inner_text("[data-testid=runner-distance]") == d
            pg.click("[data-testid=runner-resume]")
            pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
            pg.wait_for_timeout(500)
            pg.screenshot(path=f"{args.shots}/t6-{w}-run.png")
            dies(pg)
            pg.wait_for_timeout(400)
            assert seen("[data-testid=runner-again]"), f"{w}x{h}: Run again is out of sight"
            pg.screenshot(path=f"{args.shots}/t6-{w}-over.png")
            pg.context.close()

    @check("T7. No 3D on this device: the simple view takes over and the game is the same")
    def t7():
        pg = person("Flat", low=False, storage={"wildcard.runner.taught": "LJS"})
        pg.add_init_script("const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return /webgl/.test(t)?null:g.call(this,t,...a)}")
        begin(pg)
        assert pg.locator("[data-testid=runner-3d]").count() == 0
        dies(pg)
        pg.context.close()

    @check("T8. The menu: buttons on and off, picture quality, speed numbers")
    def t8():
        pg = person("Menu", low=False, storage={"wildcard.runner.taught": "LJS"})
        pg.goto(NORMAL + "#/arcade/runner")
        pg.wait_for_selector("[data-testid=runner-start]", timeout=60000)
        pg.click("[data-testid=game-menu]")
        pg.get_by_role("switch", name="Terrace Dash: buttons").click()
        pg.get_by_role("switch", name="Show speed numbers").click()
        pg.keyboard.press("Escape")
        assert pg.locator("[data-control]").count() == 4
        pg.click("[data-testid=runner-start]", timeout=60000)
        pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=20000)
        pg.wait_for_timeout(1500)
        says = pg.inner_text("[data-testid=speed-meter]")
        assert re.search(r"\d+ fps of \d+ · slowest \d+ ms", says), says
        pg.context.close()
        return says

    browser.close()

for e in errors[:12]:
    print("CONSOLE", e)
ok = sum(1 for r in results if r[1])
print(f"\n{ok}/{len(results)} passed, {len(errors)} console errors")
raise SystemExit(0 if ok == len(results) and not errors else 1)
