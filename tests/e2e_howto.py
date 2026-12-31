"""
How to Play in real browsers: every game's guide on its page, in the lobby, in the match, on a phone
held sideways, and games that wait while somebody reads.

Run: python3 tests/e2e_howto.py [--fast URL] [--normal URL] [--chrome PATH] [--shots DIR] [--only NAME]
"""
import argparse, json, os, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-howto")
ap.add_argument("--only", default="")
args = ap.parse_args()
FAST, NORMAL = args.fast.rstrip("/") + "/", args.normal.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
results, errors = [], []


def check(name):
    def wrap(fn):
        if args.only and args.only not in name:
            return
        t0 = time.time()
        try:
            d = fn() or ""
            results.append(True)
            print(f"PASS  {name}  {d} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append(False)
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:600]}", flush=True)
            traceback.print_exc()
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])

    def person(w=390, h=844, phone=None):
        phone = (w < 900) if phone is None else phone
        c = browser.new_context(viewport={"width": w, "height": h}, screen={"width": w, "height": h}, is_mobile=phone, has_touch=phone)
        c.add_init_script("try{localStorage.setItem('toli.graphics','low')}catch(e){}")
        pg = c.new_page()
        pg.set_default_timeout(60000)
        pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and errors.append(m.text[:400]))
        pg.on("pageerror", lambda e: errors.append(str(e)[:400]))
        return pg

    vis = lambda pg, s: pg.locator(s).locator("visible=true").first

    def named(pg, name):
        pg.wait_for_url("**/guest**", timeout=20000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host(base, game, bots=0, name="Asha", **kw):
        pg = person(**kw)
        pg.goto(base + f"#/create?game={game}")
        named(pg, name)
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
        for _ in range(bots):
            vis(pg, "[data-testid=add-bot]").click()
            pg.wait_for_timeout(150)
        return pg, pg.evaluate("location.hash.match(/room\\/([A-Z0-9]+)/)[1]")

    def join(base, code, name, **kw):
        pg = person(**kw)
        pg.goto(base + f"#/room/{code}")
        pg.wait_for_selector("input")
        pg.fill("input", name)
        pg.click("button[type=submit]")
        return pg


    ALL = ["sky", "race", "runner", "rumble", "wild", "pool", "carrom", "ludo", "snakes", "four", "quiz", "imposter", "clash", "golf", "tiles", "memory", "freecell"]
    SHEET = "[data-testid=howto]"

    def fits(pg, what):
        """Nothing sticks out sideways, no line is cut, the way out can be reached."""
        r = pg.evaluate("""()=>{const s=document.querySelector('[data-testid=howto]'),d=s.closest('[role=dialog]'),b=d.getBoundingClientRect(),bad=[];
          for(const e of s.querySelectorAll('p,span,li,dd,dt,button,kbd,svg')){const r=e.getBoundingClientRect();if(!r.width||e.closest('.sr-only'))continue;if(r.left<b.left-1||r.right>b.right+1)bad.push((e.textContent||e.tagName).slice(0,40))}
          return {bad,page:document.documentElement.scrollWidth-innerWidth,h:b.height<=innerHeight+1,left:b.left>=-1&&b.right<=innerWidth+1}}""")
        assert not r["bad"] and r["page"] <= 0 and r["h"] and r["left"], (what, r)

    def read(pg, g, size):
        """Goes through the three parts and gives back what was on the screen."""
        out = []
        for part in ("Basics", "Controls", "Special"):
            pg.locator(SHEET).get_by_role("radio", name=part).click()
            pg.wait_for_timeout(60)
            fits(pg, (g, size, part))
            out.append(pg.inner_text(SHEET))
            if part == "Controls":
                for way in pg.locator(f"{SHEET} [data-testid^=howto-way-]").all():
                    way.click()
                    fits(pg, (g, size, part, "way"))
                    assert pg.locator(f"{SHEET} [data-testid=howto-picture]").is_visible()
                other = "On a computer" if pg.locator(f"{SHEET} [data-testid=howto-phone]").count() else "On a phone"
                pg.locator(SHEET).get_by_role("radio", name=other).click()
                fits(pg, (g, size, other))
                out.append(pg.inner_text(SHEET))
        return out

    @check("H1 every game: the button is on the first screen, all parts can be read, three ways to close")
    def _():
        for w, h in ((360, 640), (390, 844), (844, 390), (1280, 720)):
            pg = person(w, h)
            for n, g in enumerate(ALL):
                pg.goto("about:blank")
                pg.goto(FAST + f"#/game/{g}")
                btn = pg.wait_for_selector("[data-testid=detail-howto]")
                box = btn.bounding_box()
                assert box["y"] + box["height"] <= h and box["height"] >= 44, (g, w, box)
                btn.click()
                pg.wait_for_selector(SHEET)
                # the kind of device that somebody holds is shown first
                pg.locator(SHEET).get_by_role("radio", name="Controls").click()
                assert pg.locator(f"{SHEET} [data-testid=howto-{'phone' if w < 900 else 'computer'}]").count() == 1, (g, w)
                parts = read(pg, g, w)
                assert all(len(x) > 60 for x in parts[:3]), (g, [len(x) for x in parts])
                if n % 3 == 0:
                    pg.click("[data-testid=howto-done]")
                elif n % 3 == 1:
                    pg.keyboard.press("Escape")
                else:
                    pg.locator("[role=dialog] [aria-label=Close]").click()
                pg.wait_for_selector(SHEET, state="detached")
                assert pg.locator(f"[data-testid=howto-page][data-game={g}]").count() == 1
            pg.context.close()
        return f"{len(ALL)} games at 4 sizes"

    @check("H2 the lobby: host and guest can both read it before the match")
    def _():
        pg, code = host(FAST, "wild")
        b = join(FAST, code, "Ravi", w=1100, h=700)
        for x in (pg, b):
            vis(x, "[data-testid=lobby-howto]").click()
            x.wait_for_selector(f"{SHEET}[data-game=wild]")
            assert "Get rid of all your cards first" in x.inner_text(SHEET)
            x.screenshot(path=f"{args.shots}/lobby-{x.viewport_size['width']}.png")
            x.click("[data-testid=howto-done]")
        pg.context.close(); b.context.close()

    @check("H3 in a match: the ? is there on the smallest phone and opens on the controls")
    def _():
        for g, bots in (("ludo", 1), ("four", 1), ("quiz", 1)):
            pg, _ = host(NORMAL, g, bots, w=360, h=640)
            vis(pg, "[data-testid=start]").click()
            pg.wait_for_selector("[data-testid=game-help]", timeout=60000)
            vis(pg, "[data-testid=game-help]").click()
            pg.wait_for_selector(f"{SHEET}[data-game={g}]")
            assert pg.locator(f"{SHEET} [data-testid=howto-picture]").is_visible()
            fits(pg, g)
            pg.screenshot(path=f"{args.shots}/match-{g}.png")
            pg.keyboard.press("Escape")
            pg.wait_for_selector(SHEET, state="detached")
            pg.context.close()

    @check("H4 a phone held sideways: the ? stays when the top bar is gone and covers nothing of the game")
    def _():
        for g, bars in (("race", "race-bars"), ("rumble", "rumble-bars"), ("sky", "sky-bars")):
            pg, _ = host(NORMAL, g, 1, w=844, h=390)
            vis(pg, "[data-testid=start]").click()
            pg.wait_for_selector("[data-testid=side-help]", timeout=120000)
            pg.wait_for_timeout(1500)
            r = pg.evaluate("""()=>{const h=document.querySelector('[data-testid=side-help]').getBoundingClientRect();
              const hit=[...document.querySelector('[data-testid=side-help]').closest('[data-testid$=-view]').querySelectorAll('button,canvas,li,span,p,b,svg,[data-testid]')].filter(e=>{if(e.contains(document.querySelector('[data-testid=side-help]'))||e.dataset.testid==='side-help'||e.closest('[data-testid=side-help]')||e.tagName==='CANVAS')return false;
                const r=e.getBoundingClientRect();return r.width&&r.width<500&&getComputedStyle(e).visibility!=='hidden'&&r.left<h.right-1&&r.right>h.left+1&&r.top<h.bottom-1&&r.bottom>h.top+1}).map(e=>e.dataset.testid||e.className||e.tagName);
              return {hit,w:h.width,h:h.height,top:document.elementFromPoint(h.x+h.width/2,h.y+h.height/2)?.closest('[data-testid=side-help]')!==null}}""")
            pg.screenshot(path=f"{args.shots}/side-{g}.png")
            assert r["top"] and not r["hit"] and r["w"] >= 36, (g, r)
            pg.click("[data-testid=side-help]")
            pg.wait_for_selector(f"{SHEET}[data-game={g}]")
            fits(pg, g)
            pg.screenshot(path=f"{args.shots}/side-{g}-open.png")
            pg.click("[role=dialog] [aria-label=Close]")
            pg.wait_for_selector(SHEET, state="detached")
            pg.context.close()

    @check("H5 alone, the game waits while you read: Terrace Dash, Sky Rush and the time trial")
    def _():
        pg = person(1100, 700)
        pg.goto(FAST + "#/arcade/runner")
        vis(pg, "[data-testid=runner-start]").click()
        pg.wait_for_selector("[data-testid=runner-countdown]", state="detached", timeout=30000)
        vis(pg, "[data-testid=game-help]").click()
        pg.wait_for_selector(f"{SHEET}[data-game=runner]")
        pg.click("[data-testid=howto-done]")
        pg.wait_for_selector("[data-testid=runner-paused]")
        pg.click("[data-testid=runner-howto]")
        pg.wait_for_selector(f"{SHEET}[data-game=runner]")
        pg.click("[data-testid=howto-done]")
        pg.click("[data-testid=runner-resume]")
        pg.wait_for_selector("[data-testid=runner-paused]", state="detached")
        pg.context.close()
        pg = person(1100, 700)
        pg.goto(FAST + "#/arcade/sky")
        pg.wait_for_selector(".sky .go", timeout=120000)
        S = "document.querySelector('.sky').sky"
        pg.locator(".sky button", has_text="How to play").locator("visible=true").first.click()
        pg.wait_for_selector(f"{SHEET}[data-game=sky]")
        pg.click("[data-testid=howto-done]")
        vis(pg, ".sky .go").click()
        pg.wait_for_function(f"{S}.mode==='play'", timeout=60000)
        vis(pg, "[data-testid=game-help]").click()
        pg.wait_for_selector(f"{SHEET}[data-game=sky]")
        t = pg.evaluate(f"{S}.s.t")
        pg.wait_for_timeout(1500)
        assert pg.evaluate(f"{S}.s.t") == t and pg.evaluate(f"{S}.mode") == "paused"
        pg.click("[data-testid=howto-done]")
        pg.locator(".sky button", has_text="How to play").locator("visible=true").first.click()
        pg.wait_for_selector(f"{SHEET}[data-game=sky]")
        pg.context.close()
        pg = person(1100, 700)
        pg.goto(FAST + "#/arcade/race")
        vis(pg, "[data-testid=trial-start]").click()
        pg.wait_for_selector("[data-testid=race-view]", timeout=60000)
        clock = lambda: pg.inner_text("[data-testid=race-view] >> text=/^\\d+:\\d\\d/ >> nth=0")
        pg.wait_for_timeout(9000)
        pg.keyboard.down("ArrowUp"); pg.wait_for_timeout(1500); pg.keyboard.up("ArrowUp")
        vis(pg, "[data-testid=game-help]").click()
        pg.wait_for_selector(f"{SHEET}[data-game=race]")
        pg.wait_for_timeout(300)
        a = clock(); pg.wait_for_timeout(2500); b = clock()
        assert a == b, (a, b)
        pg.click("[data-testid=howto-done]")
        pg.wait_for_timeout(6000)
        assert clock() != b, (b, clock())
        pg.context.close()
        return f"the clock stood at {b}"

    @check("H6 no errors on any page")
    def _():
        assert not errors, errors[:6]

    browser.close()
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
