"""
Builds every game's cover from the real game: opens it in a real browser,
plays into a typical moment, screenshots only the play area and crops it to a
3:4 cover. Nothing is drawn or invented for a cover; if a game changes, run
this again.

Run (servers up, see README): python3 tests/capture_posters.py
Output: apps/web/public/posters/<game>.webp
"""
import time, argparse, io, os, random, subprocess
from PIL import Image
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--only", default="")
ap.add_argument("--drive", type=int, default=1200, help="Kerb Rush: how long to drive before the picture, ms")
ap.add_argument("--leap", type=float, default=29, help="Terrace Dash: metres run before the jump on the cover")
args = ap.parse_args()
BASE = args.base.rstrip("/") + "/"
OUT = os.path.join(os.path.dirname(__file__), "..", "apps", "web", "public", "posters")
os.makedirs(OUT, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
want = lambda g: not args.only or g in args.only.split(",")


def save(png: bytes, gid: str, focus=(0.5, 0.5), ratio=3 / 4, w=480, name=None):
    im = Image.open(io.BytesIO(png)).convert("RGB")
    W, H = im.size
    if W / H > ratio:
        cw, ch = int(H * ratio), H
    else:
        cw, ch = W, int(W / ratio)
    x = int(min(max(0, focus[0] * W - cw / 2), W - cw))
    y = int(min(max(0, focus[1] * H - ch / 2), H - ch))
    im = im.crop((x, y, x + cw, y + ch)).resize((w, int(w / ratio)), Image.LANCZOS)
    path = os.path.join(OUT, f"{name or gid}.webp")
    im.save(path, "WEBP", quality=80, method=6)
    print(gid, "→", os.path.relpath(path), os.path.getsize(path) // 1024, "KB")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def page(w=480, h=760, scale=2):
        c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=scale, is_mobile=w < 600, has_touch=w < 600)
        return c.new_page()

    def guest(pg, name="Asha"):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    # ---- solo games, run in the browser
    if want("pool"):
        for (w, h, name, ratio, width) in [(480, 760, "pool", 3 / 4, 480)]:
            pg = page(w, h)
            pg.goto(BASE + "#/arcade/pool")
            pg.wait_for_selector("[data-testid=pool-canvas]")
            pg.wait_for_timeout(600)
            bar = pg.locator("[data-testid=pool-power]").bounding_box()
            pg.mouse.move(bar["x"] + 4, bar["y"] + 20)
            pg.mouse.down()
            pg.mouse.move(bar["x"] + bar["width"] * 0.97, bar["y"] + 20, steps=4)
            pg.mouse.up()
            pg.wait_for_timeout(7500)
            save(pg.locator("[data-testid=pool-canvas]").screenshot(), "pool", ratio=ratio, w=width, name=name)
            pg.context.close()
    if want("runner"):
        pg = page(840, 1330, 1)  # large, then made smaller: sharp even where the game lowers its own resolution
        # The same rooftops each time, best picture quality, only the game with no numbers over it, and a clock
        # moved by hand, so a slow machine still gets the runner in mid-air over the first hurdle.
        pg.clock.install()
        pg.add_init_script("Math.random=()=>(20.5)/2**31;localStorage.setItem('toli.graphics','high');localStorage.setItem('wildcard.runner.taught','LJS')")
        pg.goto(BASE + "#/arcade/runner")
        pg.click("[data-testid=runner-start]", timeout=60000)
        pg.clock.pause_at(pg.evaluate("Date.now()") / 1000 + 5)
        far = lambda: float(pg.inner_text("[data-testid=runner-distance]").split()[0])
        jumped = False
        for _ in range(400):
            pg.clock.fast_forward(50)
            pg.wait_for_timeout(30)
            if not jumped and pg.locator("[data-testid=runner-countdown]").count() == 0 and far() >= args.leap:
                pg.keyboard.press("ArrowUp")
                jumped = True
            if jumped and far() >= args.leap + 3:
                break
        pg.add_style_tag(content="[data-testid=runner-stage] > :not([data-testid=runner-3d]) { visibility: hidden !important }")
        save(pg.locator("[data-testid=runner-3d] canvas").screenshot(), "runner", focus=(0.5, 0.62))
        pg.context.close()
    if want("freecell"):
        pg = page()
        pg.goto(BASE + "#/arcade/freecell")
        pg.wait_for_timeout(1800)
        save(pg.locator("[data-testid=freecell-game] [data-col='0']").locator("xpath=ancestor::*[4]").screenshot(), "freecell", focus=(0.5, 0.6))
        pg.context.close()
    if want("memory"):
        pg = page()
        pg.goto(BASE + "#/arcade/memory")
        pg.wait_for_timeout(700)
        cards = pg.locator("[data-card-index]")
        for i in [0, 5]:
            cards.nth(i).click()
            pg.wait_for_timeout(250)
        # A pair, for the cover: look at every card once, then open two that match.
        face = {}
        for i in range(16):
            if cards.nth(i).is_enabled():
                cards.nth(i).click()
                face[i] = cards.nth(i).get_attribute("data-face")
        found = 0
        for i, f in list(face.items()):
            j = next((k for k in face if k > i and face[k] == f), None)
            if j and cards.nth(i).is_enabled() and cards.nth(j).is_enabled() and found < 3:
                for k in (i, j):
                    if cards.nth(k).get_attribute("data-face") is None:
                        cards.nth(k).click()
                found += 1
        pg.wait_for_timeout(1300)
        save(pg.locator("[data-testid=memory-board]").screenshot(), "memory", focus=(0.5, 0.5))
        pg.context.close()
    if want("tiles"):
        pg = page()
        pg.goto(BASE + "#/arcade/tiles")
        pg.wait_for_timeout(700)
        free = pg.locator("[data-free='1'], [data-free='true']")
        for i in range(min(2, free.count())):
            free.first.click()
            pg.wait_for_timeout(300)
        pg.wait_for_timeout(600)
        save(pg.locator("[data-tile]").first.locator("xpath=..").screenshot(), "tiles", focus=(0.42, 0.5))
        pg.context.close()
    if want("golf"):
        pg = page()
        pg.add_init_script("localStorage.setItem('toli.graphics','high')")
        pg.goto(BASE + "#/arcade/golf")
        pg.wait_for_selector("[data-testid=golf-fit] canvas[data-ready=true]", timeout=60000)
        pg.wait_for_timeout(5000)  # until the opening view has settled
        pg.add_style_tag(content="[data-testid=golf-fit] canvas { border-radius: 0 !important; box-shadow: none !important; }")
        save(pg.locator("[data-testid=golf-fit] canvas").screenshot(), "golf", focus=(0.5, 0.35))
        pg.context.close()
    if want("four"):
        pg = page()
        pg.goto(BASE + "#/arcade/four?local=1")
        pg.wait_for_timeout(700)
        for col in [3, 3, 2, 4, 4, 5, 2, 3]:
            pg.locator(f"[aria-label^='Column {col + 1},']").first.click()
            pg.wait_for_timeout(260)
        pg.mouse.move(300, 330)
        pg.wait_for_timeout(700)
        # The board alone, on a warm wall.
        pg.add_style_tag(content="body, #root, #root * { background-color: transparent } html { background: linear-gradient(#efe3cd, #d9c4a0) !important } header, [data-testid=local-four] > p, [data-testid=local-four] > button { visibility: hidden !important }")
        save(pg.screenshot(), "four", focus=(0.5, 0.52))
        pg.context.close()

    # ---- room games against computer players
    ROOM = {"ludo": (3, 9000), "race": (5, 0), "carrom": (1, 9000), "snakes": (3, 1500), "quiz": (3, 0), "imposter": (5, 0), "clash": (3, 0), "wild": (3, 0)}
    for gid, (bots, wait) in ROOM.items():
        if not want(gid):
            continue
        pg = page()
        if gid == "race":
            pg.context.close()
            pg = page(scale=1)  # at double size this machine draws the race too slowly to drive in it
            here = os.path.dirname(os.path.abspath(__file__))
            track = subprocess.check_output(["npx", "tsx", "-e", "import {Race} from '@toli/shared'; console.log(JSON.stringify(Object.fromEntries(Race.TRACK_IDS.map(id=>[id,{pts:Race.TRACKS[id].pts,tan:Race.TRACKS[id].tan,hazards:Race.TRACKS[id].hazards,half:Race.TRACKS[id].half,maxSpeed:40}]))))"], cwd=os.path.join(here, "..", "apps", "server"), text=True)
            pg.add_init_script(f"localStorage.setItem('toli.graphics', 'high'); window.__track = {track}; " + open(os.path.join(here, "autodriver.js")).read())
        pg.goto(BASE + f"#/game/{gid}")
        pg.click("[data-testid=play-friends]")
        guest(pg)
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        if gid == "race":
            pg.locator("[data-testid=open-options]").locator("visible=true").first.click()
            pg.get_by_role("radio", name="Meadow Loop").click()
            pg.click("[data-testid=options-done]")
        for _ in range(bots):
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click()
            pg.wait_for_timeout(250)
        pg.locator("[data-testid=start]").locator("visible=true").first.click()
        pg.wait_for_url("**/play", timeout=20000)
        pg.wait_for_timeout(wait)
        if gid == "race":
            # Drive off with the others, so the cover shows a race and not an empty road.
            pg.wait_for_function("() => { const t = document.querySelector('[data-testid=race-view]')?.innerText.match(/(\\d):(\\d\\d\\.\\d)/); return t && +t[2] > 0; }", timeout=30000)
            pg.wait_for_timeout(args.drive)
            # The cover is the road and the cars, not the on-screen pedals.
            pg.add_style_tag(content="[data-testid=race-view] > :not([data-testid=race-3d]) { visibility: hidden !important; }")
            pg.wait_for_timeout(200)
        if gid in ("ludo", "snakes"):
            # Take part for a while, so that the pawns are out on the board.
            until = time.time() + (45 if gid == "ludo" else 6)
            while time.time() < until:
                for hit in ("[data-movable='1']", "[data-testid=dice][aria-disabled=false]", "[data-testid=snakes-pick-0]"):
                    if pg.locator(hit).count():
                        try:
                            pg.locator(hit).first.click(timeout=600)
                        except Exception:
                            pass
                pg.wait_for_timeout(120)
            pg.add_style_tag(content="[data-testid=ludo-board-fit] ~ *, [role=status], [role=dialog], [class*=toast] { visibility: hidden !important }")
            pg.wait_for_timeout(700)
        if gid == "wild":
            # The pile and a full hand, in the middle of a round.
            pg.wait_for_function("() => { const v = document.querySelector('[data-testid=wild-view]'); return v?.dataset.phase === 'play' && v.dataset.turn === v.dataset.me && document.querySelectorAll('.wild-card[data-can=\"1\"]').length > 1 }", timeout=60000)
            pg.set_viewport_size({"width": 390, "height": 520})
            pg.add_style_tag(content="header, [data-testid=wild-actions], [data-testid=wild-line], [data-testid=wild-rules], [data-testid=wild-you], [data-testid=wild-hand] ~ *, [data-testid=wild-you] ~ span, .wild ul, [data-testid=wild-suit] { display: none !important } :has(> [data-testid=wild-deck]) { scale: 1.85; translate: 0 12px } .wild-dir { display: none } [data-testid=wild-hand] { translate: 0 -14px } .wild-card { filter: none !important }")
            pg.wait_for_timeout(1500)
            save(pg.screenshot(), gid, focus=(0.5, 0.5))
            pg.context.close()
            continue
        if gid == "imposter":
            # Clues on the table, everybody round it.
            pg.wait_for_selector("[data-testid=clue-input]", timeout=20000)
            pg.fill("[data-testid=clue-input]", "Yummy")
            pg.click("[data-testid=clue-send]")
            pg.wait_for_selector("[data-testid=imposter-next]", timeout=60000)
            pg.set_viewport_size({"width": 440, "height": 900})
            pg.wait_for_timeout(1500)
            save(pg.locator("[data-testid=imposter-players]").locator("xpath=..").screenshot(), gid, focus=(0.5, 0.5))
            pg.context.close()
            continue
        if gid == "quiz":
            pg.set_viewport_size({"width": 470, "height": 860})
            pg.wait_for_selector("[data-topic]", timeout=20000)
            pg.wait_for_timeout(700)
            save(pg.locator("[data-testid=quiz-view]").screenshot(), gid, focus=(0.5, 0.5))
            pg.context.close()
            continue
        if gid == "clash":
            # Play until the buzzer comes up, and take it when it is green.
            until = time.time() + 240
            while time.time() < until and not pg.locator("[data-light=green]").count():
                if pg.locator("[data-testid=rematch]").locator("visible=true").count():
                    pg.locator("[data-testid=rematch]").locator("visible=true").first.click()
                pg.wait_for_timeout(40)
            pg.wait_for_timeout(200)
            save(pg.locator("[data-light]").screenshot(), gid, focus=(0.5, 0.42))
            pg.context.close()
            continue
        target = {"ludo": "[data-testid=ludo-board-fit] svg[role=img]", "carrom": "[data-testid=carrom-fit]", "snakes": "[data-testid=snakes-fit] svg[role=img]", "race": "[data-testid=game-stage] canvas"}.get(gid, "[data-testid=game-stage]")
        focus = {"race": (0.5, 0.75), "ludo": (0.5, 0.45), "quiz": (0.5, 0.2), "imposter": (0.5, 0.15)}.get(gid, (0.5, 0.5))
        save(pg.locator(target).screenshot(), gid, focus=focus)
        pg.context.close()
    b.close()
