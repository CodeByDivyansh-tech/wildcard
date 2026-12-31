"""
Sky Rush in real browsers: alone (speed race, armed race, Be the Shark), two friends in one
room, coming back after a reload, every screen size, a rematch, and a Game Party.

Run: python3 tests/e2e_sky.py [--fast URL] [--normal URL] [--chrome PATH] [--shots DIR] [--only NAME]
"""
import argparse, json, os, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-sky")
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


P = "document.querySelector('.sky').sky"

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

    def host(base, bots=0, name="Asha", **kw):
        pg = person(**kw)
        pg.goto(base + "#/create?game=sky")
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

    stage = lambda pg, s, ms=120000: pg.wait_for_selector(f"[data-testid=sky-view][data-stage={s}]", timeout=ms)
    seen = lambda pg: pg.wait_for_selector("[data-testid=sky-view][data-loaded]", timeout=120000)
    plane = lambda pg, i="me": pg.evaluate(f"(i=>{{const g={P},f=g.s.flyers[i==='me'?g.me:i];return {{x:f.x,y:f.y,z:f.z,h:f.h,v:f.v,d:f.d,t:g.s.t,n:g.s.flyers.length,shots:f.shots,heat:f.heat}}}})({json.dumps(i)})")

    def solo(game="speed", **kw):
        pg = person(**kw)
        pg.goto(FAST + "#/arcade/sky")
        pg.wait_for_selector(".sky .go", timeout=120000)
        pg.locator(f".sky label[for=mode-{game}], .sky #mode-{game} + span").first.click()
        vis(pg, ".sky .go").click()
        pg.wait_for_function(f"{P}.mode==='play'", timeout=60000)
        return pg

    @check("S1 alone on a phone held sideways: steer and boost with two thumbs, a whole race, the next level")
    def _():
        pg = solo(w=844, h=390)
        a = plane(pg)
        cdp = pg.context.new_cdp_session(pg)
        T = lambda k, pts: cdp.send("Input.dispatchTouchEvent", {"type": k, "touchPoints": pts})
        at = lambda s: pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}", s)
        s, b = {"x": 150, "y": 250, "id": 1}, {**at(".sky #boost"), "id": 2}
        T("touchStart", [s])
        T("touchMove", [{**s, "x": 205, "y": 215}])
        T("touchStart", [{**s, "x": 205, "y": 215}, b])
        pg.wait_for_timeout(900)
        c, boosting = plane(pg), pg.evaluate(f"{P}.s.flyers[{P}.me].boosting")
        T("touchEnd", [])
        assert boosting and c["h"] < a["h"] - 0.03 and c["y"] > a["y"] + 0.3, (boosting, a, c)
        pg.screenshot(path=f"{args.shots}/alone.png")
        pg.evaluate(f"{P}.skip(260)")
        pg.wait_for_selector(".sky .score", timeout=60000)
        txt = pg.inner_text(".sky .sheet")
        assert "Gates missed" in txt and ("Next level" in txt or "Fly again" in txt), txt[:300]
        pg.screenshot(path=f"{args.shots}/alone-end.png")
        pg.context.close()

    @check("S2 alone, armed and as the shark: the F key fires, the space bar jumps, leaving frees the page")
    def _():
        pg = solo("armed", w=1100, h=640)
        pg.keyboard.down("KeyF")
        pg.wait_for_function(f"{P}.s.flyers[{P}.me].heat>.15", timeout=20000)
        pg.keyboard.up("KeyF")
        assert pg.locator(".sky #sight").is_visible()
        pg.screenshot(path=f"{args.shots}/armed.png")
        pg.context.close()
        pg = solo("shark", w=1100, h=640)
        pg.wait_for_timeout(500)
        pg.keyboard.press("Space", delay=200)
        pg.wait_for_function(f"{P}.s.hunt.leaps>=1", timeout=20000)
        pg.screenshot(path=f"{args.shots}/shark.png")
        pg.click("[aria-label^='Back to']")
        pg.wait_for_selector("[data-testid=detail-actions]")
        assert not pg.locator(".sky").count()
        pg.context.close()

    @check("S3 two friends in one room: both see the same race, and one comes back after a reload")
    def _():
        a, code = host(NORMAL, w=1100, h=640)
        b = join(NORMAL, code, "Bilal", w=844, h=390)
        vis(b, "[data-testid=ready]").click()
        a.wait_for_function("!document.querySelector('[data-testid=start]')?.disabled")
        vis(a, "[data-testid=start]").click()
        for pg in (a, b):
            seen(pg)
            stage(pg, "playing")
        assert plane(a)["n"] == 4
        me_a, me_b = a.evaluate(f"{P}.me"), b.evaluate(f"{P}.me")
        assert me_a != me_b
        assert a.evaluate(f"{P}.s.course.seed") == b.evaluate(f"{P}.s.course.seed")
        h0 = plane(a)["h"]
        a.keyboard.down("ArrowRight")
        a.wait_for_timeout(900)
        a.keyboard.up("ArrowRight")
        h1 = plane(a)["h"]
        assert h1 < h0 - 0.05, ("Asha's plane did not turn", h0, h1)
        b.wait_for_timeout(500)
        gaps = []
        for _ in range(12):
            for who in (me_a, me_b):
                m, n = plane(a, who), plane(b, who)
                gaps.append(max(0, ((m["x"] - n["x"]) ** 2 + (m["y"] - n["y"]) ** 2 + (m["z"] - n["z"]) ** 2) ** 0.5 - abs(m["t"] - n["t"]) * 95))
            a.wait_for_timeout(120)
        gaps.sort()
        assert gaps[len(gaps) // 2] < 6, gaps
        a.screenshot(path=f"{args.shots}/friend-a.png")
        b.screenshot(path=f"{args.shots}/friend-b.png")
        b.reload()
        seen(b)
        b.wait_for_function(f"{P}.s.t>3&&{P}.mode==='play'", timeout=60000)
        assert b.evaluate(f"{P}.me") == me_b
        q = plane(b)["d"]
        b.wait_for_timeout(2500)
        assert plane(b)["d"] > q + 20, "stands still after coming back"
        a.context.close()
        b.context.close()
        return f"typical gap {gaps[len(gaps) // 2]:.1f} m"

    @check("S4 every screen size, armed: nothing sticks out, no button covers another")
    def _():
        out = []
        for w, h in ((360, 640), (390, 844), (740, 360), (844, 390), (820, 1180), (1366, 768)):
            pg, code = host(NORMAL, 1, w=w, h=h)
            vis(pg, "[data-testid=open-options]").click()
            pg.locator("[role=radiogroup][aria-label=Race] [role=radio]").nth(1).click()
            pg.click("[data-testid=options-done]")
            vis(pg, "[data-testid=start]").click()
            seen(pg)
            stage(pg, "playing")
            assert pg.get_attribute("[data-testid=sky-view]", "data-armed")
            pg.wait_for_timeout(700)
            bad = pg.evaluate("""()=>{const out=[],R=e=>e.getBoundingClientRect(),shown=e=>e&&e.offsetWidth>0&&getComputedStyle(e).visibility!=='hidden',all=s=>[...document.querySelectorAll(s)].filter(shown),box=R(document.querySelector('.sky'));
              const list=all('.sky .place,.sky .top,.sky #map,.sky .gauge,.sky #energy,.sky .speed,.sky #boost,.sky #fire,.sky #rocket,.sky #stick,[data-testid=sky-bars]');for(const e of list){const r=R(e);if(r.left<box.left-1||r.right>box.right+1||r.top<box.top-1||r.bottom>box.bottom+1)out.push(['outside',e.id||e.className,Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)])}
              for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const a=R(list[i]),b=R(list[j]);if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>9&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>9)out.push(['overlap',list[i].id||list[i].className,list[j].id||list[j].className])}
              if(document.documentElement.scrollWidth>innerWidth)out.push('wide');for(const b of all('.sky #boost,.sky #fire,.sky #rocket')){const r=R(b);if(r.width<44||r.height<44)out.push('small')}return out}""")
            pg.screenshot(path=f"{args.shots}/size-{w}x{h}.png")
            assert not bad, (w, h, bad)
            out.append(f"{w}x{h}")
            pg.context.close()
        return ", ".join(out)

    @check("S5 results, a harder rematch, and one round in a Game Party")
    def _():
        pg, code = host(FAST, 3, w=1100, h=700)
        vis(pg, "[data-testid=start]").click()
        pg.wait_for_selector("[data-testid=results]", timeout=120000)
        txt = pg.inner_text("[data-testid=results]")
        assert "Emerald River" in txt and "km" in txt, txt[:400]
        pg.screenshot(path=f"{args.shots}/results.png")
        vis(pg, "[data-testid=rematch]").click()
        pg.wait_for_selector("[data-testid=sky-view]", timeout=60000)
        pg.wait_for_function(f"document.querySelector('.sky')?.sky?.s?.course.level===1", timeout=60000)
        pg.context.close()
        pg, code = host(FAST, 3, w=1100, h=700)
        pg.click("[data-testid=lobby-party]")
        pg.wait_for_selector("[data-testid=party-editor]")
        for g in ("sky", "quiz"):
            pg.locator(f"[aria-label='Games to add'] [data-game={g}]").click()
        vis(pg, "[data-testid=party-done]").click()
        pg.wait_for_selector("[data-testid=party-room]")
        vis(pg, "[data-testid=start-party]").click()
        stage(pg, "playing")
        pg.wait_for_function("!document.querySelector('[data-testid=sky-view]')", timeout=60000)
        pg.wait_for_timeout(500)
        txt = pg.inner_text("body")
        assert "+10" in txt, txt[:600]
        pg.context.close()

    @check("S6 the library, the game page and how to play know the game")
    def _():
        pg = person(1200, 800)
        pg.goto(FAST + "#/games")
        pg.wait_for_selector("text=Sky Rush")
        assert pg.evaluate("""async()=>{const i=[...document.images].find(i=>i.src.includes('posters/sky'));if(!i)return 'no poster';i.scrollIntoView();await i.decode();return i.naturalWidth}""") == 480
        pg.goto(FAST + "#/game/sky")
        pg.wait_for_selector("text=First at the sea wins")
        assert pg.locator("[data-testid=play-solo]").is_visible()
        pg.screenshot(path=f"{args.shots}/game-page.png")
        pg.context.close()

    @check("S7 no errors on any page")
    def _():
        assert not errors, errors[:6]

    browser.close()
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
