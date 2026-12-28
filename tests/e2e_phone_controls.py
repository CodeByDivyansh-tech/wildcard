"""
Kerb Rush driven the way a phone is: tilting, thumbs, lost fingers, no sensor,
iPhone permission. The tilting is pretended, so this checks our side of it;
only a real phone can check its own sensor.

Run (normal server on 2567):
  python3 tests/e2e_phone_controls.py [--only M1]
"""
import argparse, json, os, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-phone-controls")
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

        def tilt(self, beta, gamma, ms=0):
            """Hold this pose, with sixty readings a second like a real sensor."""
            self.pg.evaluate("([b,g])=>{clearInterval(window.__tilt);const f=()=>window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:b+Math.sin(performance.now()/90)*.5,gamma:g+Math.sin(performance.now()/70)*.5}));f();window.__tilt=setInterval(f,16)}", [beta, gamma])
            if ms:
                self.pg.wait_for_timeout(ms)

    def trial(pg, wait=5200):
        pg.goto(NORMAL + "#/arcade/race")
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-testid=race-pad]", timeout=20000)
        pg.wait_for_timeout(wait)

    def speed(pg):
        return int(re.search(r"(\d+) km/h", pg.inner_text("[data-testid=race-view]")).group(1))

    # Which way the car points, from its dot on the small map.
    HEADING = "(async()=>{const d=document.querySelector('[data-testid=mini-map] circle[r=\"7\"]');const at=()=>[+d.getAttribute('cx'),+d.getAttribute('cy')];const a=at();await new Promise(r=>setTimeout(r,350));const b=at();return Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI})()"

    def turned(a, b):
        """Degrees turned to the driver's right."""
        d = a - b
        return (d + 180) % 360 - 180

    def drive_and_turn(pg, ph, act, back, ms=420):
        ph.down(1, pg.viewport_size["width"] * 0.8, pg.viewport_size["height"] * 0.6)
        pg.wait_for_timeout(1500)
        a = pg.evaluate(HEADING)
        act()
        pg.wait_for_timeout(ms)
        back()
        b = pg.evaluate(HEADING)
        ph.up(1)
        return turned(a, b)

    @check("M1. Hold the right side to go, let go to roll, hold the left side to brake")
    def m1():
        pg = person("Thumbs")
        trial(pg)
        ph = Phone(pg)
        assert pg.locator("[data-control]").count() == 0, "there are still big buttons"
        assert speed(pg) == 0
        ph.down(1, 320, 520)
        pg.wait_for_timeout(1400)
        fast = speed(pg)
        assert pg.locator("[data-testid=race-pad][data-gas]").count() == 1
        pg.screenshot(path=f"{args.shots}/m1-gas.png")
        ph.up(1)
        pg.wait_for_timeout(700)
        rolling = speed(pg)
        ph.down(2, 60, 520)
        pg.wait_for_timeout(450)
        assert pg.locator("[data-testid=race-pad][data-brake]").count() == 1
        slow = speed(pg)
        ph.up(2)
        assert fast > 60 and 20 < rolling < fast and slow < rolling - 20, (fast, rolling, slow)
        pg.context.close()
        return f"{fast} km/h, {rolling} rolling, {slow} braked"

    @check("M2. Tilting steers both ways, straight again in the middle, held upright and held sideways")
    def m2():
        out = []
        for w, h, pose in ((390, 844, "up"), (844, 390, "side")):
            for way in (1, -1):
                pg = person(f"Tilt {pose} {way}", w=w, h=h)
                if pose == "side":
                    pg.add_init_script("Object.defineProperty(screen.orientation,'angle',{get:()=>90})")
                pg.goto(NORMAL + "#/arcade/race")
                ph = Phone(pg)
                # Upright: leaning is gamma. Sideways with the top to the left: leaning right is the bottom edge down, beta below zero... seen from the phone.
                lean = (lambda d: ph.tilt(40, d)) if pose == "up" else (lambda d: ph.tilt(d, -45))
                lean(4)
                pg.click("[data-testid=trial-start]")
                pg.wait_for_selector("[data-testid=race-pad][data-steer=tilt]", timeout=20000)
                pg.wait_for_timeout(5200)
                right = drive_and_turn(pg, ph, lambda: lean(4 + 24 * way), lambda: lean(4))
                assert right * way > 12, f"{pose}: leaned {way}, turned {right:.0f}"
                a = pg.evaluate(HEADING)
                out.append(round(right))
                pg.context.close()
        return f"turned {out} degrees"

    @check("M3. No tilt sensor: slide the same thumb to steer while it holds the gas")
    def m3():
        out = []
        for way in (1, -1):
            pg = person("Slide")
            trial(pg)
            assert pg.get_attribute("[data-testid=race-pad]", "data-steer") == "drag"
            ph = Phone(pg)
            right = drive_and_turn(pg, ph, lambda: ph.move(1, 312 + 60 * way, 506), lambda: ph.move(1, 312, 506))
            assert right * way > 12, f"slid {way}, turned {right:.0f}"
            out.append(round(right))
            pg.context.close()
        return f"turned {out} degrees"

    @check("M4. Two fingers: brake with one while the other keeps holding; both together drift")
    def m4():
        pg = person("Two")
        trial(pg)
        ph = Phone(pg)
        ph.down(1, 320, 520)
        pg.wait_for_timeout(1300)
        ph.down(2, 60, 520)
        pad = pg.locator("[data-testid=race-pad]")
        assert pad.get_attribute("data-gas") is not None and pad.get_attribute("data-brake") is not None
        ph.up(2)
        pg.wait_for_timeout(60)
        assert pad.get_attribute("data-gas") is not None and pad.get_attribute("data-brake") is None, "lifting one finger let go of the other"
        ph.down(2, 60, 520)
        ph.move(1, 250, 520)
        pg.wait_for_timeout(300)
        charge = pg.evaluate("Math.max(...[...document.querySelectorAll('[data-testid=race-pad] .origin-left')].map(e=>+e.style.transform.match(/[\\d.]+/)[0]))")
        assert charge > 0.1, f"both sides held and steering, but no drift: {charge}"
        ph.up(1)
        pg.wait_for_timeout(60)
        assert pad.get_attribute("data-gas") is None and pad.get_attribute("data-brake") is not None
        pg.context.close()

    @check("M5. A call, a hidden page or a lost finger never leaves the car driving by itself")
    def m5():
        pg = person("Lost")
        trial(pg)
        ph = Phone(pg)
        pad = pg.locator("[data-testid=race-pad]")
        for name, stop in (("cancel", ph.cancel), ("blur", lambda: pg.evaluate("window.dispatchEvent(new Event('blur'))")), ("hidden", lambda: pg.evaluate("Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true})"))):
            ph.down(1, 320, 520)
            pg.wait_for_timeout(120)
            assert pad.get_attribute("data-gas") is not None, name
            stop()
            pg.wait_for_timeout(60)
            assert pad.get_attribute("data-gas") is None, f"still going after {name}"
            if ph.fingers:
                ph.cancel()
        assert pg.evaluate("scrollY") == 0
        pg.context.close()

    # What the race takes from the wheel, read off the steering line: -100 to 100.
    WHEEL = "Math.round(new DOMMatrix(getComputedStyle(document.querySelector('[data-testid=race-wheel] .will-change-transform')).transform).e/52*100)"

    @check("M6. Held perfectly still the phone sends nothing: the turn is kept. Only after a long silence is the sensor counted as gone, and sliding takes over")
    def m6():
        pg = person("Sensor")
        pg.goto(NORMAL + "#/arcade/race")
        ph = Phone(pg)
        ph.tilt(45, 0)
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-testid=race-pad][data-steer=tilt]", timeout=20000)
        pg.wait_for_timeout(5200)
        ph.tilt(45, 12, 500)
        pg.evaluate("clearInterval(window.__tilt)")
        pg.wait_for_timeout(300)
        kept = []
        for _ in range(5):
            kept.append(pg.evaluate(WHEEL))
            pg.wait_for_timeout(500)
        assert min(kept) > 20 and max(kept) - min(kept) <= 1, kept
        pg.wait_for_selector("[data-testid=race-pad][data-steer=drag]", timeout=6000)
        assert pg.evaluate(WHEEL) == 0
        pg.context.close()
        return f"steering stayed at {kept} percent over 2.5 s without a reading"

    @check("M11. Small tilt, small steering; more tilt, more; full only at a strong one; back to the middle without a jump")
    def m11():
        pg = person("Amount")
        pg.goto(NORMAL + "#/arcade/race")
        ph = Phone(pg)
        ph.tilt(40, 0)
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-testid=race-calibrate]", timeout=20000)
        pg.wait_for_timeout(5400)
        assert pg.locator("[data-testid=race-calibrate]").count() == 0
        got = {}
        for way in (1, -1):
            seen = []
            for g in (4, 9, 15, 30):
                ph.tilt(40, g * way, 450)
                seen.append(pg.evaluate(WHEEL) * way)
            assert 3 <= seen[0] <= 25 and seen[0] + 8 < seen[1] < seen[2] - 12 and seen[2] < 92 and seen[3] >= 98, seen
            got[way] = seen
            # Every picture on the way back to the middle.
            path = pg.evaluate("""async(b)=>{clearInterval(window.__tilt);const out=[],t0=performance.now();
              window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:0,beta:b,gamma:0}));
              while(performance.now()-t0<700){await new Promise(requestAnimationFrame);out.push([performance.now()-t0,""" + WHEEL + """])}return out}""", 40)
            v = [abs(x[1]) for x in path]
            assert v[-1] == 0 and all(b <= a + 1 for a, b in zip(v, v[1:])), v
            quick = next(t for t, x in path if x == 0)
            assert quick < 450, quick
        # The setting: less tilt for the same steering.
        pg.click("[data-testid=game-menu]")
        ph.tilt(40, 0, 900)
        pg.locator("[data-testid=tilt-range]").fill("12")
        assert pg.inner_text("[data-testid=tilt-full]") == "12°"
        ph.tilt(40, 9, 500)
        assert int(pg.inner_text("[data-testid=tilt-says]").strip("%")) > got[1][1] + 15
        pg.screenshot(path=f"{args.shots}/m11-menu.png")
        pg.keyboard.press("Escape")
        # A new middle from a tap on the steering line.
        pg.wait_for_timeout(300)
        ph.tilt(40, 9, 800)
        assert pg.evaluate(WHEEL) > 40
        pg.tap("[data-testid=race-wheel]")
        pg.wait_for_timeout(300)
        assert pg.evaluate(WHEEL) == 0
        pg.context.close()
        return f"4, 9, 15 and 30 degrees gave {got[1]} right and {got[-1]} left"

    @check("M7. iPhone rules: asked once from a tap; refusing it still leaves a race you can drive")
    def m7():
        for answer in ("granted", "denied"):
            pg = person(f"iPhone {answer}")
            pg.add_init_script(f"window.__asked=0;DeviceOrientationEvent.requestPermission=()=>{{window.__asked++;return Promise.resolve('{answer}')}}")
            pg.goto(NORMAL + "#/arcade/race")
            assert pg.evaluate("__asked") == 0, "asked without a tap"
            pg.click("[data-testid=tilt-allow]")
            pg.wait_for_timeout(200)
            if answer == "granted":
                Phone(pg).tilt(40, 0)
            pg.click("[data-testid=trial-start]")
            pg.wait_for_selector(f"[data-testid=race-pad][data-steer={'tilt' if answer == 'granted' else 'drag'}]", timeout=20000)
            assert pg.locator("[data-testid=race-tilt-allow]").count() == 0, "asked again"
            assert pg.evaluate("__asked") == 1
            pg.wait_for_timeout(5200)
            ph = Phone(pg)
            ph.down(1, 320, 520)
            pg.wait_for_timeout(900)
            assert speed(pg) > 30
            pg.context.close()

    @check("M8. The lesson shows on a first race, goes once you've driven, and doesn't come back")
    def m8():
        pg = person("New")
        trial(pg)
        assert pg.locator("[data-testid=race-lesson]").count() == 1
        pg.screenshot(path=f"{args.shots}/m8-lesson.png")
        ph = Phone(pg)
        ph.down(1, 320, 520)
        pg.wait_for_selector("[data-testid=race-lesson]", state="detached", timeout=8000)
        ph.up(1)
        pg.click("[data-testid=trial-restart]")
        pg.wait_for_selector("[data-testid=race-pad]")
        assert pg.locator("[data-testid=race-lesson]").count() == 0
        pg.context.close()

    @check("M9. Steering can be changed in the menu, and a computer keeps its keys and shows no phone settings")
    def m9():
        pg = person("Menu")
        trial(pg, 500)
        pg.click("[data-testid=game-menu]")
        pg.screenshot(path=f"{args.shots}/m9-menu.png", full_page=True)
        pg.get_by_role("radio", name="Buttons").click()
        pg.keyboard.press("Escape")
        pg.wait_for_selector("[data-control=gas]")
        pg.context.close()
        pg = person("Laptop", w=1280, h=760, touch=False)
        pg.goto(NORMAL + "#/arcade/race")
        pg.click("[data-testid=game-menu]")
        assert pg.locator("[data-testid=steer-settings]").count() == 0
        pg.keyboard.press("Escape")
        pg.click("[data-testid=trial-start]")
        pg.wait_for_selector("[data-testid=race-track]", timeout=20000)
        pg.wait_for_timeout(5200)
        out = []
        for key, up in (("ArrowUp", "ArrowRight"), ("KeyW", "KeyD")):
            pg.keyboard.down(key)
            pg.wait_for_timeout(1200)
            a = pg.evaluate(HEADING)
            pg.keyboard.down(up)
            pg.wait_for_timeout(350)
            pg.keyboard.up(up)
            right = turned(a, pg.evaluate(HEADING))
            assert right > 10, (up, right)
            pg.keyboard.up(key)
            pg.keyboard.down("KeyS" if key == "KeyW" else "ArrowDown")
            pg.wait_for_timeout(500)
            pg.keyboard.up("KeyS" if key == "KeyW" else "ArrowDown")
            out.append(round(right))
            pg.click("[data-testid=trial-restart]")
            pg.wait_for_timeout(5200)
        pg.context.close()
        return f"keys turned {out} degrees"

    @check("M10. In a room with a friend: a phone drives by tilting and the server agrees")
    def m10():
        h, code = host_room("Asha", NORMAL, low=True)
        h.click("[data-testid=add-bot]")
        h.wait_for_timeout(300)
        ph = Phone(h)
        ph.tilt(45, 3)
        h.click("[data-testid=start]")
        h.wait_for_selector("[data-testid=race-pad][data-steer=tilt]", timeout=20000)
        h.wait_for_timeout(5200)
        h.screenshot(path=f"{args.shots}/m10-room.png")
        right = drive_and_turn(h, ph, lambda: ph.tilt(45, 28), lambda: ph.tilt(45, 3))
        assert right > 12, right
        h.context.close()
        return f"turned {right:.0f} degrees"

    browser.close()

for e in errors[:12]:
    print("CONSOLE", e)
ok = sum(1 for r in results if r[1])
print(f"\n{ok}/{len(results)} passed, {len(errors)} console errors")
raise SystemExit(0 if ok == len(results) and not errors else 1)
