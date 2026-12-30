"""
Rust Rumble in real browsers: against computers, two friends, coming back after a
reload, every screen size, the scores between rounds, and a Game Party.

Run: python3 tests/e2e_rumble.py [--fast URL] [--normal URL] [--chrome PATH] [--shots DIR] [--only NAME]
"""
import argparse, json, os, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-rumble")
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


P = "document.querySelector('.rumble').play"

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

    def quick(base, level="easy", **kw):
        pg = person(**kw)
        pg.goto(base + f"#/quick/rumble?level={level}")
        named(pg, "Asha")
        return pg

    def host(base, bots=0, name="Asha", **kw):
        pg = person(**kw)
        pg.goto(base + "#/create?game=rumble")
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

    stage = lambda pg, s, ms=90000: pg.wait_for_selector(f"[data-testid=rumble-view][data-stage={s}]", timeout=ms)
    seen = lambda pg: pg.wait_for_function(f"document.querySelector('.rumble')?.play?.loaded", timeout=120000)
    truck = lambda pg, i="me": pg.evaluate(f"(i=>{{const p={P},k=i==='me'?p.o.me:i,c=p.state.trucks[k],q=p.poses[k];return {{x:q.x,z:q.z,h:q.h,v:Math.hypot(c.vx,c.vz),scrap:c.scrap,cool:c.cool,t:p.state.t}}}})({json.dumps(i)})")

    @check("R1 against computers on a phone held sideways: drive, steer and ram with two thumbs, three places, results")
    def _():
        pg = quick(FAST, w=844, h=390)
        stage(pg, "playing")
        # Every place and stage shown from here on, in order.
        pg.evaluate("""()=>{const w=window,seen=w.__places=[];w.__scores=0;setInterval(()=>{const v=document.querySelector('[data-testid=rumble-view]');if(!v)return;
          if(seen.at(-1)!==v.dataset.place)seen.push(v.dataset.place);if(v.dataset.stage==='between'&&v.querySelectorAll('[data-testid=rumble-scores] li').length>=6)w.__scores|=1<<seen.length},30)}""")
        seen(pg)
        # A round of the fast server lasts nine seconds, and loading can eat it: drive from the start of the next one.
        stage(pg, "countdown")
        stage(pg, "playing")
        a = truck(pg)
        cdp = pg.context.new_cdp_session(pg)
        at = lambda k: pg.evaluate("k=>{const r=document.querySelector(`.rr-pads [data-key=${k}]`).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}}", k)
        l, r = {**at("left"), "id": 1}, {**at("ram"), "id": 2}
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [l]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [l, r]})
        pg.wait_for_timeout(700)
        on = pg.evaluate("[...document.querySelectorAll('.rr-pads [data-on]')].map(b=>b.dataset.key).sort()")
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        b = truck(pg)
        now = pg.get_attribute("[data-testid=rumble-view]", "data-stage")
        assert on == ["left", "ram"], (on, "stage", now)
        assert ((b["x"] - a["x"]) ** 2 + (b["z"] - a["z"]) ** 2) ** 0.5 > 1, (a, b)
        assert abs(b["h"] - a["h"]) > 0.05, ("did not turn", a, b)
        pg.screenshot(path=f"{args.shots}/sideways.png")
        pg.wait_for_selector("[data-testid=results]", timeout=90000)
        txt = pg.inner_text("[data-testid=results]")
        assert "scrap" in txt and "Most hits" in txt, txt[:300]
        pg.screenshot(path=f"{args.shots}/results.png")
        places, scores = pg.evaluate("[window.__places, window.__scores]")
        assert sorted(places) == ["hall", "ship", "yard"], places
        assert bin(scores).count("1") == 2, ("scores after rounds one and two", scores)
        pg.context.close()
        return " > ".join(places)

    @check("R2 two friends in one room: both see the same match, and computers fill it to four trucks")
    def _():
        a, code = host(NORMAL, w=1100, h=640)
        b = join(NORMAL, code, "Bilal", w=844, h=390)
        vis(b, "[data-testid=ready]").click()
        a.wait_for_function("!document.querySelector('[data-testid=start]')?.disabled")
        vis(a, "[data-testid=start]").click()
        for pg in (a, b):
            stage(pg, "playing", 120000)
            seen(pg)
        assert a.evaluate(f"{P}.state.trucks.length") == 4
        me_b = b.evaluate(f"{P}.o.me")
        a.keyboard.down("ArrowUp")
        a.wait_for_timeout(5000)
        a.keyboard.up("ArrowUp")
        me_a = a.evaluate(f"{P}.o.me")
        gaps = []
        for _ in range(12):
            # Both phones at (almost) the same moment; compare at the same time of the round.
            x, y = truck(a, me_b), truck(b, me_b)
            u, v = truck(a, me_a), truck(b, me_a)
            for m, n in ((x, y), (u, v)):
                far = ((m["x"] - n["x"]) ** 2 + (m["z"] - n["z"]) ** 2) ** 0.5
                gaps.append(max(0, far - abs(m["t"] - n["t"]) * 37))
            a.wait_for_timeout(150)
        gaps.sort()
        assert gaps[len(gaps) // 2] < 1.5, gaps
        s = [pg.evaluate(f"{P}.state.trucks.map(c=>c.scrap).reduce((a,b)=>a+b,0)") for pg in (a, b)]
        assert abs(s[0] - s[1]) <= 6, s
        a.screenshot(path=f"{args.shots}/friend-a.png")
        b.screenshot(path=f"{args.shots}/friend-b.png")
        # Coming back after a reload: same truck, same match, all the scrap.
        b.reload()
        stage(b, "playing", 60000)
        seen(b)
        b.wait_for_function(f"{P}.state.t>1&&{P}.state.trucks.length===4")
        b.wait_for_timeout(1500)
        assert b.evaluate(f"{P}.o.me") == me_b
        n = [pg.evaluate(f"{P}.state.bits.length") for pg in (a, b)]
        assert abs(n[0] - n[1]) <= 6, n
        w0 = truck(b)
        # Back out of wherever the truck stands: into a wall it drives by itself.
        k = b.evaluate("(()=>{const r=document.querySelector('.rr-pads [data-key=back]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:1}})()")
        cdp = b.context.new_cdp_session(b)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [k]})
        b.wait_for_timeout(2200)
        w1 = truck(b)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        assert ((w1["x"] - w0["x"]) ** 2 + (w1["z"] - w0["z"]) ** 2) ** 0.5 > 0.5 or w1["v"] > 1, ("can't drive after reload", w0, w1)
        a.context.close()
        b.context.close()
        return f"typical gap {gaps[len(gaps) // 2]:.2f} m, pieces {n}"

    @check("R3 every screen size: nothing sticks out, nothing covers the buttons")
    def _():
        out = []
        for w, h in ((360, 640), (390, 844), (740, 360), (844, 390), (820, 1180), (1366, 768)):
            pg = quick(NORMAL, w=w, h=h)
            stage(pg, "playing", 120000)
            seen(pg)
            pg.wait_for_timeout(500)
            bad = pg.evaluate("""()=>{const out=[],R=e=>e.getBoundingClientRect(),shown=e=>e&&e.offsetWidth>0,all=s=>[...document.querySelectorAll(s)].filter(shown),box=R(document.querySelector('.rumble'));
              for(const e of all('.rr-board,.rr-clock,.rr-map,.rr-mine,.rr-pads button')){const r=R(e);if(r.left<box.left-1||r.right>box.right+1||r.top<box.top-1||r.bottom>box.bottom+1)out.push(['outside',e.className||e.dataset.key,Math.round(r.left),Math.round(r.top)])}
              const list=all('.rr-board,.rr-clock,.rr-map,.rr-mine b,.rr-pads button,[data-testid=rumble-bars]');for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const a=R(list[i]),b=R(list[j]);if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)out.push(['overlap',list[i].className||list[i].dataset.key||list[i].tagName,list[j].className||list[j].dataset.key||list[j].tagName])}
              if(document.documentElement.scrollWidth>innerWidth)out.push('wide');for(const b of all('.rr-pads button')){const r=R(b);if(r.width<44||r.height<44)out.push('small')}return out}""")
            pg.screenshot(path=f"{args.shots}/size-{w}x{h}.png")
            assert not bad, (w, h, bad)
            out.append(f"{w}x{h}")
            pg.context.close()
        return ", ".join(out)

    @check("R4 a rematch starts in another place, and in a Game Party Rust Rumble is one round")
    def _():
        pg, code = host(FAST, 3, w=1100, h=700)
        vis(pg, "[data-testid=start]").click()
        pg.wait_for_selector("[data-testid=results]", timeout=120000)
        vis(pg, "[data-testid=rematch]").click()
        stage(pg, "playing", 60000)
        first = pg.get_attribute("[data-testid=rumble-view]", "data-place")
        assert first == "yard", first
        pg.context.close()

        pg, code = host(FAST, 3, w=1100, h=700)
        pg.click("[data-testid=lobby-party]")
        pg.wait_for_selector("[data-testid=party-editor]")
        for g in ("rumble", "quiz"):
            pg.locator(f"[aria-label='Games to add'] [data-game={g}]").click()
        vis(pg, "[data-testid=party-done]").click()
        pg.wait_for_selector("[data-testid=party-room]")
        vis(pg, "[data-testid=start-party]").click()
        stage(pg, "playing", 60000)
        assert "of" not in pg.inner_text(".rr-clock span"), pg.inner_text(".rr-clock span")
        pg.wait_for_function("!document.querySelector('[data-testid=rumble-view]')", timeout=60000)
        pg.wait_for_timeout(500)
        pg.screenshot(path=f"{args.shots}/party.png")
        txt = pg.inner_text("body")
        assert "+10" in txt, txt[:600]
        pg.context.close()
        return "second match starts in the yard; party: one round, winner gets 10 points"

    @check("R5 the library, the game page, how to play and the settings know the game")
    def _():
        pg = person(1200, 800)
        pg.goto(FAST + "#/games")
        pg.wait_for_selector("text=Rust Rumble")
        assert pg.evaluate("""async()=>{const i=[...document.images].find(i=>i.src.includes('posters/rumble'));if(!i)return 'no poster';i.scrollIntoView();await i.decode();return i.naturalWidth}""") in (480, 960)
        pg.goto(FAST + "#/game/rumble")
        pg.wait_for_selector("text=Scrap is your score")
        pg.screenshot(path=f"{args.shots}/game-page.png")
        pg.context.close()

    @check("R6 no errors on any page")
    def _():
        assert not errors, errors[:6]

    browser.close()
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
