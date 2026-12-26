"""
Before/after screenshots for the Phase 2 visual fixes. Drives every screen the same
way on any build, using only selectors that every build has, so the old and the new
build are photographed in the same state.

  python3 tests/before_after_visual.py --fast http://localhost:3200/ --out /tmp/vis-before
  python3 tests/before_after_visual.py --fast http://localhost:3100/ --out /tmp/vis-after
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", required=True)
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
os.makedirs(args.out, exist_ok=True)
notes = {}

PHONE = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
DESK = dict(viewport={"width": 1440, "height": 900})


def shot(key):
    def wrap(fn):
        if args.only and key not in args.only.split(","):
            return fn
        t0 = time.time()
        try:
            notes[key] = fn() or "ok"
        except Exception as e:
            notes[key] = f"FAILED {type(e).__name__}: {str(e)[:200]}"
        print(f"{key}: {notes[key]} ({time.time() - t0:.0f}s)", flush=True)
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def page(kind=DESK):
        return browser.new_context(**kind).new_page()

    def guest(pg, name):
        try:
            pg.wait_for_url("**/guest**", timeout=5000)
        except Exception:
            return
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host_room(pg, name, game, size=None):
        pg.goto(BASE)
        pg.evaluate(f"location.hash = '/create?game={game}'")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        if size:
            pg.get_by_role("radiogroup").first.get_by_role("radio", name=str(size), exact=True).click()
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        return pg.get_attribute("[data-testid=room-code]", "data-code")

    def add_bots(pg, n):
        for _ in range(n):
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click()
            pg.wait_for_timeout(250)

    def start(pg):
        pg.locator("[data-testid=start]").locator("visible=true").first.click()
        pg.wait_for_url("**/play", timeout=25000)

    @shot("carrom-board")  # audit 2.5
    def carrom():
        for kind, name in ((DESK, "desktop"), (PHONE, "phone")):
            pg = page(kind)
            pg.goto(BASE + "#/quick/carrom?level=easy")
            guest(pg, "Asha")
            pg.wait_for_selector("[data-testid=carrom-shoot]:enabled", timeout=30000)
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f"{args.out}/carrom-board-{name}.png")
            pg.context.close()

    @shot("ludo-pieces")  # audit 2.11
    def ludo():
        for kind, name in ((DESK, "desktop"), (PHONE, "phone")):
            pg = page(kind)
            pg.goto(BASE + "#/quick/ludo?level=medium")
            guest(pg, "Asha")
            pg.wait_for_selector("[data-testid=ludo-view]", timeout=30000)
            pg.wait_for_timeout(2000)
            pg.screenshot(path=f"{args.out}/ludo-pieces-{name}.png")
            pg.context.close()

    @shot("detail-hero")  # audit 2.11 (hero tint) and 2.2 (challenge wording on the detail page)
    def detail():
        for kind, name in ((DESK, "desktop"), (PHONE, "phone")):
            pg = page(kind)
            for gid in ("pool", "runner"):
                pg.goto(BASE + f"#/game/{gid}")
                pg.wait_for_timeout(1500)
                pg.screenshot(path=f"{args.out}/detail-{gid}-{name}.png")
            pg.goto(BASE + "#/game/runner")
            pg.wait_for_timeout(1200)
            pg.screenshot(path=f"{args.out}/detail-runner-full-{name}.png", full_page=True)
            pg.context.close()

    @shot("party-challenge-label")  # audit 2.2
    def party():
        for kind, name in ((DESK, "desktop"), (PHONE, "phone")):
            pg = page(kind)
            pg.goto(BASE + "#/party?add=runner")
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f"{args.out}/party-builder-runner-{name}.png", full_page=True)
            pg.context.close()

    @shot("challenge-in-room")  # audit 2.2 (label inside a challenge round)
    def challenge():
        pg = page(PHONE)
        host_room(pg, "Asha", "runner")
        add_bots(pg, 1)
        start(pg)
        pg.wait_for_timeout(2500)
        pg.screenshot(path=f"{args.out}/challenge-runner-phone.png")
        pg.context.close()

    @shot("lobby-names")  # audit 2.11 (desktop name truncation)
    def lobby():
        hosts = []
        a = page(DESK)
        code = host_room(a, "Asha Raman", "snakes")
        for n in ("Bilal Ahmed", "Chitra Venkat", "Devika Nair"):
            g = page(PHONE)
            g.goto(BASE + f"#/join/{code}")
            guest(g, n)
            hosts.append(g)
        a.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 4", timeout=20000)
        a.wait_for_timeout(2500)
        a.screenshot(path=f"{args.out}/lobby-names-desktop.png")
        a.set_viewport_size({"width": 1280, "height": 820})
        a.wait_for_timeout(600)
        a.screenshot(path=f"{args.out}/lobby-names-1280.png")
        for g in hosts + [a]:
            g.context.close()

    @shot("room-history")  # audit 2.9
    def history():
        for kind, name in ((DESK, "desktop"), (PHONE, "phone")):
            pg = page(kind)
            host_room(pg, "Asha", "quiz")
            add_bots(pg, 2)
            start(pg)
            pg.wait_for_selector("[data-testid=results]", timeout=180000)
            pg.wait_for_timeout(1500)
            pg.locator("[data-testid=to-lobby]").locator("visible=true").first.click()
            pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f"{args.out}/room-history-{name}.png", full_page=True)
            pg.context.close()

    @shot("doubles-results")  # audit 2.11 (team headline for doubles)
    def doubles():
        pg = page(DESK)
        host_room(pg, "Asha", "carrom", size=4)
        add_bots(pg, 3)
        start(pg)
        pg.wait_for_selector("[data-testid=carrom-view]", timeout=20000)
        shots, end = 0, time.time() + 900
        while time.time() < end and not pg.locator("[data-testid=results]").count():
            b = pg.locator("[data-testid=carrom-shoot]:enabled")
            if b.count():
                b.first.click()
                shots += 1
                pg.wait_for_timeout(800)
            pg.wait_for_timeout(300)
        pg.wait_for_selector("[data-testid=results]", timeout=60000)
        pg.wait_for_timeout(2000)
        head = pg.inner_text("[data-testid=winner]").strip()
        pg.screenshot(path=f"{args.out}/doubles-results-desktop.png")
        pg.context.close()
        return f"{shots} shots by Asha; headline: {head!r}"

    browser.close()

json.dump(notes, open(f"{args.out}/notes.json", "w"), indent=1)
