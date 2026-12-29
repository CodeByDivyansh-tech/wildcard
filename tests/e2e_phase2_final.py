"""
Phase 2 acceptance: real browsers for the flagship games, a viewport sweep of
every game, and the final screenshots.

- Pool singles and DOUBLES: every player is a separate browser context. Shots
  are played through the real on-screen controls (drag the cue ball, aim on the
  table, drag the power bar). tests/pool_coach.ts suggests each shot from the
  public table state so matches finish in reasonable time; the server still
  simulates and judges every shot.
- Carrom singles and doubles with real browsers through the real controls.
- Every game at 320–457 px, a short phone, landscape, tablet and desktop.

Run (servers up with CREATE_LIMIT raised, see README):
  python3 tests/e2e_phase2_final.py --chrome "$(which google-chrome)"
Screenshots: tests/shots-phase2-final/ (the accepted set stays in docs/screenshots/phase2-final/)  Results: tests/shots-phase2-final/results.json
"""
import argparse, json, os, random, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-phase2-final")
ap.add_argument("--only", default="")
ap.add_argument("--data", default="tests/shots-phase2-final", help="folder for results.json, viewports.json and test-only screenshots")
args = ap.parse_args()
FAST = args.fast.rstrip("/") + "/"
NORMAL = args.normal.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
os.makedirs(args.data, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
IGNORED = ("favicon", "ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "WebSocket connection", "status of 4")
results, errors = [], []
L, W, FRAME = 1980, 990, 154
coach = subprocess.Popen(["npx", "tsx", "tests/pool_coach.ts"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)


def ask_coach(state):
    coach.stdin.write(json.dumps(state) + "\n")
    coach.stdin.flush()
    return json.loads(coach.stdout.readline())


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(tuple(x + "." for x in args.only.split(","))):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append((name, True, f"{d} ({time.time() - t0:.0f}s)"))
            print(f"PASS  {name}  {d}", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:400]}"))
            print(f"FAIL  {name}  {e}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def person(label, w=1280, h=800, mobile=False):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def visible(pg, sel):
        return pg.locator(sel).locator("visible=true").first

    def host_room(name, game, size=None, base=FAST, pg=None, w=1280, h=800, mobile=False):
        pg = pg or person(name, w, h, mobile)
        pg.goto(base)
        pg.evaluate(f"location.hash = '/create?game={game}'")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        if size:
            pg.get_by_role("radiogroup").first.get_by_role("radio", name=str(size), exact=True).click()
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

    def join(code, name, base=FAST, w=1280, h=800, mobile=False):
        pg = person(name, w, h, mobile)
        pg.goto(base + f"#/join/{code}")
        guest(pg, name)
        visible(pg, "[data-testid=ready]").click()
        return pg

    def close(*pgs):
        for pg in pgs:
            try:
                pg.context.close()
            except Exception:
                pass

    # ------------------------------------------------------------ pool driver
    def to_screen(pg, x, y):
        box = pg.locator("[data-testid=pool-canvas]").bounding_box()
        v = json.loads(pg.get_attribute("[data-testid=pool-canvas]", "data-view"))
        if not v["portrait"]:
            sx, sy = v["ox"] + (x + FRAME) * v["scale"], v["oy"] + (y + FRAME) * v["scale"]
        else:
            sx, sy = v["ox"] + (y + FRAME) * v["scale"], v["oy"] + (L - x + FRAME) * v["scale"]
        return box["x"] + sx, box["y"] + sy, box

    def pool_shoot(pg, state):
        shot = ask_coach(state)
        assert "error" not in shot, shot
        if state["ballInHand"] and shot.get("cue"):
            cx, cy = [float(v) for v in pg.get_attribute("[data-testid=pool-canvas]", "data-cue").split(",")]
            fx, fy, _ = to_screen(pg, cx, cy)
            tx, ty, _ = to_screen(pg, shot["cue"]["x"], shot["cue"]["y"])
            pg.mouse.move(fx, fy)
            pg.mouse.down()
            pg.mouse.move(tx, ty, steps=6)
            pg.mouse.up()
            pg.wait_for_timeout(120)
        cx, cy = [float(v) for v in pg.get_attribute("[data-testid=pool-canvas]", "data-cue").split(",")]
        d = (shot["dx"] ** 2 + shot["dy"] ** 2) ** 0.5
        ux, uy = shot["dx"] / d, shot["dy"] / d
        for dist in (700, 450, 260, 140):
            ax, ay, box = to_screen(pg, cx + ux * dist, cy + uy * dist)
            if box["x"] + 2 < ax < box["x"] + box["width"] - 2 and box["y"] + 2 < ay < box["y"] + box["height"] - 2:
                break
        pg.mouse.move(ax, ay)
        pg.mouse.down()
        pg.mouse.move(ax + 0.01, ay)
        pg.mouse.up()
        bar = pg.locator("[data-testid=pool-power]").bounding_box()
        y = bar["y"] + bar["height"] / 2
        pg.mouse.move(bar["x"] + 2, y)
        pg.mouse.down()
        pg.mouse.move(bar["x"] + bar["width"] * max(0.03, min(1, shot["power"])), y, steps=3)
        pg.mouse.up()

    def pool_state(pg):
        el = pg.locator("[data-me-seat][data-state]")
        return json.loads(el.get_attribute("data-state")) if el.count() else None

    def play_pool(pages, limit_s=900):
        """Each browser plays its own turns through the UI until the match ends."""
        shooters, end = [], time.time() + limit_s
        while time.time() < end:
            if any(pg.locator("[data-testid=results]").count() for pg in pages):
                break
            acted = False
            for pg in pages:
                if pg.locator("[data-testid=pool-canvas][data-live='1']").count():
                    st = pool_state(pg)
                    if st is None or st["winner"] is not None:
                        continue
                    seat = int(pg.get_attribute("[data-me-seat]", "data-me-seat"))
                    if seat != st["turn"]:
                        continue
                    shooters.append(seat)
                    pool_shoot(pg, st)
                    tn = st["turnNo"]
                    pg.wait_for_function(f"() => !document.querySelector('[data-turn-no]') || Number(document.querySelector('[data-turn-no]').dataset.turnNo) > {tn}", timeout=30000)
                    acted = True
                    break
            if not acted:
                pages[0].wait_for_timeout(250)
        return shooters

    st = {}

    @check("F1. 8 Ball Pool DOUBLES with four real browsers: partners alternate, every shot through the real controls, one result everywhere")
    def f1():
        a, code = host_room("Asha", "pool", size=4)
        b, c, d = join(code, "Bilal"), join(code, "Chitra"), join(code, "Dev")
        four = [a, b, c, d]
        a.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 4", timeout=10000)
        visible(a, "[data-testid=start]").click()
        for pg in four:
            pg.wait_for_selector("[data-testid=pool-canvas]", timeout=20000)
        s0 = pool_state(a)
        assert len(s0["seats"]) == 4 and s0["teams"] == [0, 1, 0, 1], s0["teams"]
        shooters = play_pool(four)
        for pg in four:
            pg.wait_for_selector("[data-testid=results]", timeout=30000)
        names = {a: "Asha", b: "Bilal", c: "Chitra", d: "Dev"}
        text = {names[pg]: pg.inner_text("[data-testid=winner]").strip() for pg in four}
        winners_side = [n for n, t in text.items() if t == "Your team wins!"]
        losers_side = [n for n, t in text.items() if t != "Your team wins!"]
        # Partners are seats 0 & 2 (Asha, Chitra) or 1 & 3 (Bilal, Dev); losers name exactly the winning pair.
        assert sorted(winners_side) in (["Asha", "Chitra"], ["Bilal", "Dev"]), text
        assert all(text[n] == f"{' & '.join(w for w in names.values() if w in winners_side)} win!" for n in losers_side), text
        winners = {f"{' & '.join(sorted(winners_side))} won"}
        # Every seat shot at least once, and turns passed between teams (0,1,0,1 seat order).
        # A good pair can win before the fourth person's first turn. Then play again until everyone has shot.
        everyone = set(shooters)
        for _ in range(3):
            if everyone == {0, 1, 2, 3}:
                break
            visible(a, "[data-testid=rematch]").click()
            for pg in four:
                pg.wait_for_selector("[data-testid=pool-canvas]", timeout=20000)
            everyone |= set(play_pool(four))
            for pg in four:
                pg.wait_for_selector("[data-testid=results]", timeout=30000)
        assert everyone == {0, 1, 2, 3}, everyone
        changes = [(x, y) for x, y in zip(shooters, shooters[1:]) if x != y]
        assert all((x + 1) % 4 == y for x, y in changes), changes[:12]
        for pg, n in zip(four, "abcd"):
            pg.screenshot(path=f"{args.data}/f1-doubles-{n}.png")
        st["doubles"] = four
        return f"{len(shooters)} shots, seats {sorted(everyone)}, turn changes always to the next seat; result on all four: {sorted(winners)}"

    @check("F2. 8 Ball Pool 1 v 1, a phone and a laptop: full match through the real controls, same result, then a rematch")
    def f2():
        close(*st.get("doubles", []))
        a, code = host_room("Asha", "pool", size=2)
        b = join(code, "Bilal", w=430, h=932, mobile=True)
        visible(a, "[data-testid=start]").click()
        for pg in (a, b):
            pg.wait_for_selector("[data-testid=pool-canvas]", timeout=20000)
        a.screenshot(path=f"{args.shots}/pool-1v1-desktop.png")
        b.screenshot(path=f"{args.shots}/pool-1v1-mobile.png")
        shooters = play_pool([a, b])
        for pg in (a, b):
            pg.wait_for_selector("[data-testid=results]", timeout=30000)
        wa = a.inner_text("[data-testid=winner]").strip().replace("You win!", "Asha wins!")
        wb = b.inner_text("[data-testid=winner]").strip().replace("You win!", "Bilal wins!")
        assert wa == wb, (wa, wb)
        a.screenshot(path=f"{args.shots}/pool-results-desktop.png")
        b.screenshot(path=f"{args.shots}/pool-results-mobile.png")
        a.click("[data-testid=rematch]")
        for pg in (a, b):
            pg.wait_for_selector("[data-testid=pool-canvas]", timeout=20000)
        assert pool_state(b)["shotNo"] == 0 and pool_state(b)["breakShot"]
        close(a, b)
        return f"{len(shooters)} shots; {wa}; rematch racked a new game on both"

    def play_carrom(pages, limit_s=900, shots_cap=None):
        end, shots, who = time.time() + limit_s, 0, []
        while time.time() < end:
            if any(pg.locator("[data-testid=results]").count() for pg in pages):
                break
            if shots_cap and shots >= shots_cap:
                break
            acted = False
            for pg in pages:
                view = pg.locator("[data-testid=carrom-view]")
                if not view.count():
                    continue
                attrs = view.evaluate("v => ({ my: v.dataset.myTurn, tn: Number(v.dataset.turnNo), turn: Number(v.dataset.turn) })")
                if attrs["my"] != "1":
                    continue
                tn = attrs["tn"]
                fine = pg.locator("[data-testid=carrom-fine]")
                if fine.count() and fine.get_attribute("aria-expanded") == "false":
                    fine.click()
                # Range inputs normalise their value ("0.40" becomes "0.4"), so send it in that form.
                tidy = lambda v: (f"{v:.2f}".rstrip("0").rstrip(".") or "0").replace("-0", "0") if abs(v) < 0.005 else f"{v:.2f}".rstrip("0").rstrip(".")
                num = lambda lo, hi: tidy(random.uniform(lo, hi))
                pg.locator("[data-testid=carrom-aim]").fill(num(-0.6, 0.6))
                pg.locator("[data-testid=carrom-power]").fill(num(0.55, 0.95))
                shoot = visible(pg, "[data-testid=carrom-shoot]")
                if not shoot.is_enabled():
                    # The striker slider moves in steps of 0.02: give it a value on a step.
                    pg.locator("[data-testid=carrom-pos]").fill(tidy(round(random.uniform(-0.9, 0.9) / 0.02) * 0.02))
                if shoot.is_enabled():
                    shoot.click()
                    shots += 1
                    who.append(attrs["turn"])
                    pg.wait_for_function(f"() => Number(document.querySelector('[data-testid=carrom-view]')?.dataset.turnNo ?? 1e9) > {tn} || document.querySelector('[data-testid=results]')", timeout=30000)
                    acted = True
                    break
            if not acted:
                pages[0].wait_for_timeout(250)
        return shots, who

    def carrom_snapshot(pg):
        v = pg.locator("[data-testid=carrom-view]")
        return "/".join(v.get_attribute(k) or "" for k in ("data-turn-no", "data-turn", "data-coins", "data-queen")) if v.count() else "gone"

    @check("F3. Carrom singles, two real browsers, real controls: a whole match to the server's result")
    def f3():
        a, code = host_room("Asha", "carrom", size=2)
        b = join(code, "Bilal", w=390, h=844, mobile=True)
        visible(a, "[data-testid=start]").click()
        for pg in (a, b):
            pg.wait_for_selector("[data-testid=carrom-view]", timeout=20000)
        a.wait_for_timeout(1500)
        a.screenshot(path=f"{args.shots}/carrom-desktop.png")
        b.screenshot(path=f"{args.shots}/carrom-mobile.png")
        shots, _ = play_carrom([a, b])
        for pg in (a, b):
            pg.wait_for_selector("[data-testid=results]", timeout=40000)
        wa = a.inner_text("[data-testid=winner]").strip().replace("You win!", "Asha wins!")
        wb = b.inner_text("[data-testid=winner]").strip().replace("You win!", "Bilal wins!")
        assert wa == wb, (wa, wb)
        close(a, b)
        return f"{shots} shots from the browsers; {wa}"

    @check("F4. Carrom doubles with four real browsers: four sides, turns rotate through every seat, the same board everywhere")
    def f4():
        a, code = host_room("Asha", "carrom", size=4)
        b, c, d = join(code, "Bilal"), join(code, "Chitra", w=390, h=844, mobile=True), join(code, "Dev")
        four = [a, b, c, d]
        a.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 4", timeout=10000)
        visible(a, "[data-testid=start]").click()
        for pg in four:
            pg.wait_for_selector("[data-testid=carrom-view]", timeout=20000)
        shots, who = play_carrom(four, limit_s=300, shots_cap=8)
        a.wait_for_timeout(3000)
        snaps = {carrom_snapshot(pg) for pg in four}
        assert len(snaps) == 1, snaps
        assert len(set(who)) == 4, who
        for pg, n in zip(four, "abcd"):
            pg.screenshot(path=f"{args.data}/f4-carrom-doubles-{n}.png")
        close(*four)
        return f"{shots} shots by seats {who}; every screen shows {snaps.pop()} (turn no/turn/coins left/queen)"

    # ------------------------------------------------------------ viewport sweep
    SIZES = [(320, 568), (360, 740), (375, 667), (390, 844), (414, 896), (430, 932), (457, 800), (375, 560), (844, 390), (768, 1024), (1440, 900)]
    MEASURE = """() => {
      const vw = innerWidth, vh = innerHeight, de = document.documentElement;
      const frame = document.querySelector('.game-frame') || document.body;
      // A control below or beside the screen is "scrolled" if a scrollable game area can bring it into view,
      // otherwise it is cut off. Cut-off controls fail; scrolled ones are reported.
      const scroller = (e) => { for (let s = e.parentElement; s && s !== document.body; s = s.parentElement) { const o = getComputedStyle(s).overflowY; if ((o === 'auto' || o === 'scroll') && s.scrollHeight > s.clientHeight + 1) return s; } return null; };
      const all = [...frame.querySelectorAll('button, input, [role=slider]')].filter(e => {
        const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[role=dialog]');
      });
      const off = all.filter(e => { const r = e.getBoundingClientRect(); return r.bottom > vh + 0.5 || r.right > vw + 0.5 || r.left < -0.5; });
      const cut = off.filter(e => { const r = e.getBoundingClientRect(); return r.right > vw + 0.5 || r.left < -0.5 || !scroller(e); });
      const scrolled = off.length - cut.length;
      const ctrls = all.filter(e => !off.includes(e) || cut.includes(e)).map(e => e.getBoundingClientRect());
      const header = document.querySelector('header');
      const hb = header ? header.getBoundingClientRect().bottom : 0;
      const stage = document.querySelector('[data-testid=game-stage]') || frame;
      const sr = stage.getBoundingClientRect();
      return { vw, vh, sw: de.scrollWidth, sh: de.scrollHeight,
        cb: ctrls.length ? Math.max(...ctrls.map(r => r.bottom)) : 0, cr: ctrls.length ? Math.max(...ctrls.map(r => r.right)) : 0,
        cl: ctrls.length ? Math.min(...ctrls.map(r => r.left)) : 0, stageTop: sr.top, stageH: sr.height, hb, scrolled };
    }"""

    def sweep(pg, label, rows, shots=False):
        for w, h in SIZES:
            pg.set_viewport_size({"width": w, "height": h})
            pg.wait_for_timeout(350)
            m = pg.evaluate(MEASURE)
            ok = m["sw"] <= w + 1 and m["sh"] <= h + 1 and m["cb"] <= h + 0.5 and m["cr"] <= w + 0.5 and m["cl"] >= -0.5 and m["stageTop"] >= m["hb"] - 1
            rows.append((label, f"{w}x{h}", ok, m))
            if shots and (w, h) in ((375, 667), (1440, 900)):
                pg.screenshot(path=f"{args.shots}/{label}-{'mobile' if w < 900 else 'desktop'}.png")

    @check("F5. Every game at 11 viewports (320–457, short, landscape, tablet, desktop): no sideways scroll, no page scroll, no control off screen, nothing over the header")
    def f5():
        rows = []
        for gid in ["runner", "freecell", "memory", "tiles", "golf", "pool"]:
            pg = person(gid, 390, 844, True)
            pg.goto(NORMAL + f"#/arcade/{gid}")
            pg.wait_for_timeout(900)
            if gid == "runner":
                pg.click("[data-testid=runner-start]")
                pg.wait_for_timeout(3600)
            sweep(pg, f"{gid}-solo", rows, shots=gid in ("runner", "pool", "freecell", "golf"))
            close(pg)
        for gid in ["ludo", "race", "carrom", "snakes", "quiz", "clash", "four", "pool"]:
            pg = person(gid, 390, 844, True)
            pg.goto(NORMAL + f"#/quick/{gid}?level=medium")
            guest(pg, "Asha")
            pg.wait_for_url("**/play", timeout=25000)
            pg.wait_for_timeout(2500 if gid != "race" else 5000)
            sweep(pg, f"{gid}", rows, shots=gid in ("ludo", "race", "snakes", "quiz"))
            close(pg)
        for gid, bots in (("imposter", 3), ("runner", 1), ("memory", 1)):
            pg, code = host_room("Asha", gid, base=NORMAL, w=390, h=844, mobile=True)
            for _ in range(bots):
                visible(pg, "[data-testid=add-bot]").click()
                pg.wait_for_timeout(200)
            visible(pg, "[data-testid=start]").click()
            pg.wait_for_url("**/play", timeout=25000)
            pg.wait_for_timeout(2500)
            sweep(pg, f"{gid}-room", rows, shots=gid == "imposter")
            close(pg)
        json.dump([{"game": g, "size": s, "ok": ok, **m} for g, s, ok, m in rows], open(f"{args.data}/viewports.json", "w"), indent=1)
        bad = [(g, s, m) for g, s, ok, m in rows if not ok]
        assert not bad, bad[:6]
        scrolls = sorted({f"{g} {s}" for g, s, ok, m in rows if m.get("scrolled")})
        # Controls that need scrolling to reach count as failures too.
        assert not scrolls, scrolls
        return f"{len(rows)} game×viewport combinations: nothing cut off, overlapping or needing a scroll to reach"

    @check("F6. Final screenshots: home, arcade, detail pages, lobby with match history, Game Party builder and final results (phone + desktop)")
    def f6():
        for (w, h, kind, mobile) in ((390, 844, "mobile", True), (1440, 900, "desktop", False)):
            pg = person(f"shots-{kind}", w, h, mobile)
            for path, name in (("", "home"), ("games", "arcade"), ("game/pool", "detail-pool"), ("game/carrom", "detail-carrom"), ("game/runner", "detail-runner"), ("party", "party-builder")):
                pg.goto(NORMAL + "#/" + path)
                pg.wait_for_timeout(1300)
                pg.screenshot(path=f"{args.shots}/{name}-{kind}.png", full_page=False)
            close(pg)
        # A short Game Party against computers, to the final standings, then the lobby with this room's history.
        for (w, h, kind, mobile) in ((390, 844, "mobile", True), (1440, 900, "desktop", False)):
            pg = person(f"party-{kind}", w, h, mobile)
            pg.goto(FAST + "#/party")
            pg.wait_for_timeout(800)
            pg.screenshot(path=f"{args.shots}/party-builder-filled-{kind}.png")
            pg.close()
            pg, code = host_room("Asha", "four", pg=pg.context.new_page())
            visible(pg, "[data-testid=add-bot]").click()
            pg.wait_for_timeout(300)
            visible(pg, "[data-testid=start]").click()
            pg.wait_for_url("**/play", timeout=20000)
            # Play our own moves (the computer plays its own) until the result.
            end = time.time() + 120
            while time.time() < end and not pg.locator("[data-testid=results]").count():
                cols = pg.locator("[aria-label^='Column']:enabled")
                if cols.count():
                    cols.nth(random.randrange(cols.count())).click()
                pg.wait_for_timeout(600)
            pg.wait_for_selector("[data-testid=results]", timeout=20000)
            pg.wait_for_timeout(1500)
            pg.screenshot(path=f"{args.shots}/results-{kind}.png")
            pg.click("[data-testid=to-lobby]")
            pg.wait_for_selector("[data-testid=room-history]", timeout=15000)
            pg.locator("[data-testid=room-history]").scroll_into_view_if_needed()
            pg.screenshot(path=f"{args.shots}/lobby-{kind}.png")
            close(pg)
        return f"screenshots in {args.shots}"

    @check("F8. Carrom replay plays at real-time speed (about 60 replay frames per second) on 30, 60 and 120 Hz screens")
    def f8():
        # The replay reports its own progress (frames shown / total) on the view. Speed is measured as
        # replay frames per real second during the replay, which doesn't depend on which shot it is.
        raf = "(hz) => { const ms = 1000 / hz; window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), ms); window.cancelAnimationFrame = (id) => clearTimeout(id); }"
        sample = """async () => { const v = document.querySelector('[data-testid=carrom-view]'); const pts = [];
          const t0 = performance.now();
          while (performance.now() - t0 < 20000) {
            const r = v.getAttribute('data-replay');
            if (r) { const [f, n] = r.split('/').map(Number); pts.push([performance.now(), f, n]); if (f >= n) break; }
            else if (pts.length > 3) break;
            await new Promise(res => setTimeout(res, 40));
          }
          return pts; }"""
        rates = {}
        for hz in (30, 60, 120):
            c = browser.new_context(viewport={"width": 1280, "height": 820})
            c.add_init_script(f"({raf})({hz})")
            pg = c.new_page()
            pg.goto(FAST + "#/quick/carrom?level=easy")
            guest(pg, "Asha")
            pg.wait_for_selector("[data-testid=carrom-shoot]:enabled", timeout=30000)
            pg.wait_for_timeout(500)
            pg.click("[data-testid=carrom-shoot]")
            pts = pg.evaluate(sample)
            c.close()
            # Use the part of the replay before it reaches its last frame.
            pts = [p for p in pts if p[1] < p[2]]
            assert len(pts) >= 5, (hz, pts[:5])
            (t1, f1, _), (t2, f2, _) = pts[0], pts[-1]
            rates[hz] = round((f2 - f1) / ((t2 - t1) / 1000), 1)
        # A frame-counted replay would play at the screen's rate (30, 60, 120); a time-based one at about 60 everywhere.
        assert all(50 <= r <= 70 for r in rates.values()), rates
        return f"replay frames per real second by screen rate: {rates}"

    @check("F9. Quiz Battle and Imposter fit every viewport: the game area never scrolls and no control leaves the screen, over several questions and every phase seen (Imposter with 4 and with 12 players)")
    def f9():
        fit = """() => { const st = document.querySelector('[data-testid=game-stage]'); const vh = innerHeight, vw = innerWidth;
          const sel = '[data-option],[data-testid=quiz-question],[data-testid=secret-card],[data-testid=clue-input],[data-testid=clue-send],[data-testid=vote-skip],[data-testid=imposter-next],[data-testid=imposter-result]';
          const off = [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && (r.bottom > vh + 0.5 || r.right > vw + 0.5 || r.top < 0); }).map(e => e.dataset.testid || 'answer');
          const ul = document.querySelector('[data-testid=imposter-players]');
          return { stage: st ? st.scrollHeight - st.clientHeight : 0, off, list: ul ? ul.scrollHeight - ul.clientHeight : 0 }; }"""
        problems, samples = [], 0

        def sweep_now(label, allow_list_scroll):
            nonlocal samples
            for w, h in SIZES:
                pg.set_viewport_size({"width": w, "height": h})
                pg.wait_for_timeout(120)
                m = pg.evaluate(fit)
                samples += 1
                if m["stage"] > 1 or m["off"] or (m["list"] > 1 and not allow_list_scroll):
                    problems.append(f"{label} {w}x{h}: {m}")
            pg.set_viewport_size({"width": 390, "height": 844})

        # Quiz: a quick game against computers, measured on several different questions.
        pg = person("quiz-fit", 390, 844, True)
        pg.goto(FAST + "#/quick/quiz?level=medium")
        guest(pg, "Asha")
        pg.wait_for_selector("[data-testid=quiz-question]", timeout=30000)
        seen = set()
        end = time.time() + 90
        while len(seen) < 4 and time.time() < end:
            q = pg.inner_text("[data-testid=quiz-question]") if pg.locator("[data-testid=quiz-question]").count() else ""
            if q and q not in seen:
                seen.add(q)
                sweep_now(f"quiz {q[:30]!r}", False)
            pg.wait_for_timeout(400)
        close(pg)
        assert len(seen) >= 3, seen
        # Imposter: 4 players (the list must fit too) and 12 players (only the list may scroll, on its own).
        phases = {}
        for total in (4, 12):
            pg, code = host_room("Asha", "imposter", size=12 if total > 8 else None, w=390, h=844, mobile=True)
            for _ in range(total - 1):
                visible(pg, "[data-testid=add-bot]").click()
                pg.wait_for_timeout(150)
            visible(pg, "[data-testid=start]").click()
            pg.wait_for_url("**/play", timeout=25000)
            got = set()
            end = time.time() + 150
            while time.time() < end and not pg.locator("[data-testid=results]").count():
                ph = pg.evaluate("() => document.querySelector('[data-testid=imposter-phase]')?.innerText")
                if ph and ph not in got:
                    got.add(ph)
                    sweep_now(f"imposter {total}p {ph!r}", total > 6)
                pg.wait_for_timeout(250)
            phases[total] = len(got)
            close(pg)
        assert not problems, problems[:6]
        return f"{samples} measurements (quiz: {len(seen)} questions; imposter phases seen: {phases}); the game area never scrolled and no control left the screen"

    @check("F10. Computer players joining raise no notices (they would stack over the game's turn banner); a person joining still does")
    def f10():
        pg = person("toasts", 390, 844, True)
        pg.goto(FAST + "#/quick/ludo?level=medium")
        guest(pg, "Asha")
        pg.wait_for_selector("[data-testid=ludo-view]", timeout=30000)
        seen = []
        for _ in range(16):
            t = pg.evaluate("() => [...document.querySelectorAll('[role=status]')].map(e => e.innerText).join(' | ')")
            if "(CPU) joined" in t:
                seen.append(t)
            pg.wait_for_timeout(250)
        close(pg)
        assert not seen, seen[:2]
        h, code = host_room("Hari", "snakes")
        visible(h, "[data-testid=add-bot]").click()
        h.wait_for_timeout(1500)
        bot_note = "(CPU) joined" in h.inner_text("body")
        join(code, "Isha")
        h.wait_for_function("() => document.body.innerText.includes('Isha joined')", timeout=10000)
        close(h)
        assert not bot_note
        return "no notice for computer players in Quick Start or the lobby; 'Isha joined' shown for a person"

    @check("F11. Kerb Rush: with Gas held, all four buttons stay on screen on every phone held sideways (the speed readout never pushes them off)")
    def f11():
        sizes = [(568, 320), (640, 360), (667, 375), (740, 360), (844, 390), (896, 414), (932, 430)]  # upright, a phone is asked to turn: e2e_phone_controls.py
        off_js = """() => { const vw = innerWidth, vh = innerHeight;
          const speed = [...document.querySelectorAll('span')].map(e => e.innerText).find(t => / km\\/h$/.test(t));
          const off = [...document.querySelectorAll('[aria-label="Accelerate"],[aria-label="Brake"],[aria-label="Steer left"],[aria-label="Steer right"]')]
            .map(e => [e.getAttribute('aria-label'), e.getBoundingClientRect()]).filter(([, r]) => r.right > vw + 0.5 || r.left < -0.5 || r.bottom > vh + 0.5)
            .map(([n, r]) => n + ' ' + r.right.toFixed(1));
          return { speed, off, buttons: document.querySelectorAll('[data-control]').length }; }"""
        pg = person("race-speed", 844, 390, True)
        pg.add_init_script("try{localStorage.setItem('toli.steerBy','buttons')}catch(e){}")  # these checks press the on-screen buttons; tilting and sliding are in e2e_phone_controls.py
        pg.goto(NORMAL + "#/quick/race?level=medium")
        guest(pg, "Asha")
        pg.wait_for_url("**/play", timeout=25000)
        pg.wait_for_timeout(5000)
        bad, top = [], 0
        for w, h in sizes:
            pg.set_viewport_size({"width": w, "height": h})
            pg.keyboard.press("KeyR")
            pg.wait_for_timeout(300)
            pg.keyboard.down("ArrowUp")
            for _ in range(16):
                pg.wait_for_timeout(250)
                m = pg.evaluate(off_js)
                top = max(top, int((m["speed"] or "0 ").split()[0]))
                if m["off"] or m["buttons"] != 4:
                    bad.append((f"{w}x{h}", m))
            pg.keyboard.up("ArrowUp")
        close(pg)
        assert not bad, bad[:4]
        return f"{len(sizes)} sizes x 16 samples while accelerating (top speed {top} km/h): no pedal off screen"

    @check("F12. Earning a badge: no notice covers the results; the badge is shown on the results screen (two real browsers, desktop and phone)")
    def f12():
        overlap = """() => { const notes = [...document.querySelectorAll('[role=status] > div')].filter(e => e.getBoundingClientRect().height > 0);
          const content = [...document.querySelectorAll('[data-testid=results] h1, [data-testid=results] section, [data-testid=results] button')].filter(e => e.getBoundingClientRect().height > 0);
          const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          return notes.some(n => content.some(c => hit(n.getBoundingClientRect(), c.getBoundingClientRect()))); }"""
        seen = {}
        for label, (w, h, mob) in {"desktop": (1440, 900, False), "phone": (390, 844, True)}.items():
            hp, code = host_room("Asha", "four", w=w, h=h, mobile=mob)
            g = join(code, "Bilal", w=390, h=844, mobile=True)  # join() also taps Ready
            visible(hp, "[data-testid=start]").click()
            hp.wait_for_url("**/play", timeout=20000)
            g.wait_for_url("**/play", timeout=20000)
            k, end = 0, time.time() + 60
            while time.time() < end and not hp.locator("[data-testid=results]").count():
                hb = hp.get_by_role("button", name=re.compile(r"^Column 1,")).first
                gb = g.get_by_role("button", name=re.compile(rf"^Column {2 + k % 2},")).first
                if hb.count() and hb.is_enabled():
                    hb.click(); hp.wait_for_timeout(500)
                elif gb.count() and gb.is_enabled():
                    gb.click(); k += 1; g.wait_for_timeout(500)
                else:
                    hp.wait_for_timeout(150)
            hp.wait_for_selector("[data-testid=results-badges]", timeout=20000)
            covered = False
            for _ in range(20):
                covered = covered or hp.evaluate(overlap)
                hp.wait_for_timeout(200)
            seen[label] = hp.inner_text("[data-testid=results-badges]").strip()
            close(hp, g)
            assert not covered, f"{label}: a notice covered the results"
            assert "First Victory" in seen[label], seen
        return f"badges on the results screen: {seen}; no notice over the results in 4 s"

    @check("F7. No unexpected console errors in any browser")
    def f7():
        assert not errors, errors[:10]
        return "0"

    browser.close()

coach.kill()
passed = sum(1 for r in results if r[1])
print(f"\n{passed}/{len(results)} checks passed")
json.dump([{"check": n, "ok": ok, "detail": d} for n, ok, d in results], open(f"{args.data}/results.json", "w"), indent=1)
