"""
Arcade acceptance tests, against the real game server in a real browser.

Every person is a separate browser context. Computer players are added by
the app and labelled CPU; they are never counted as real clients.
Needs the same two servers as the other suites (see tests/e2e_phase2.py).
Run: python3 tests/e2e_arcade.py
"""
import argparse, os, time, traceback, json
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-arcade")
args = ap.parse_args()
NORMAL = args.normal.rstrip("/") + "/"
FAST = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED")
results, errors = [], []


def check(name):
    def wrap(fn):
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


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def ctx(w=1280, h=860, mobile=False, label=""):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile)
        c.add_init_script("try{localStorage.setItem('toli.runPads','1')}catch(e){}")  # these checks press Terrace Dash's optional buttons; swipes are in e2e_terrace_dash.py
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def no_overflow(pg, where):
        sw = pg.evaluate("document.documentElement.scrollWidth")
        iw = pg.evaluate("window.innerWidth")
        assert sw <= iw + 1, f"horizontal overflow on {where}: {sw}px > {iw}px"

    def play_runner(pg, until_sel, timeout=60):
        """Presses keys like a person until the run ends."""
        end = time.time() + timeout
        k = 0
        while time.time() < end and not pg.locator(until_sel).count():
            pg.keyboard.press(["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"][k % 5])
            k += 1
            pg.wait_for_timeout(180)
        assert pg.locator(until_sel).count(), "the run didn't end"

    def play_tiles(pg, until_sel, timeout=60):
        end = time.time() + timeout
        while time.time() < end and not pg.locator(until_sel).count():
            # Prefer a tile matching something in the tray
            t = pg.locator("[data-free='1']")
            if t.count():
                t.first.click()
            pg.wait_for_timeout(90)
        assert pg.locator(until_sel).count(), "tiles round didn't end"

    def play_memory(pg, until_sel, timeout=90):
        """Remembers faces it has seen (data-face) and matches pairs."""
        seen = {}
        end = time.time() + timeout
        while time.time() < end and not pg.locator(until_sel).count():
          try:
              for el in pg.locator("[data-card-index][data-face]").all():
                  seen[int(el.get_attribute("data-card-index", timeout=1500))] = el.get_attribute("data-face", timeout=1500)
              # Cards you can tap: face down, or the two shown after a miss (they flip back on the next tap)
              closed = [int(e.get_attribute("data-card-index", timeout=1500)) for e in pg.locator("[data-card-index]:enabled").all()]
              if not closed:
                  pg.wait_for_timeout(100)
                  continue
              by = {}
              pair = None
              for i, f in seen.items():
                  if i in closed:
                      if f in by:
                          pair = (by[f], i)
                          break
                      by[f] = i
              picks = list(pair) if pair else [c for c in closed if c not in seen][:2] or closed[:2]
              for i in picks:
                  el = pg.locator(f"[data-card-index='{i}']")
                  if el.is_enabled(timeout=1500):
                      el.click(timeout=2000)
                      pg.wait_for_timeout(120)
                      f = el.get_attribute("data-face", timeout=1500)
                      if f is not None:
                          seen[i] = f
              pg.wait_for_timeout(80)
          except Exception:
              pg.wait_for_timeout(150)  # the board changed under us (round over); look again
        assert pg.locator(until_sel).count(), "memory game didn't end"

    # ------------------------------------------------------------- library
    @check("A1. Library: every game once, two facts on each card, ways to play on its page")
    def a1():
        pg = ctx(label="arcade")
        pg.goto(NORMAL + "#/games")
        pg.wait_for_selector("[data-testid=arcade]")
        ids = pg.locator("[data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
        assert len(ids) == 17 and len(set(ids)) == 17, sorted(ids)  # no game is listed twice
        groups = pg.locator("[data-group]").evaluate_all("es => es.map(e => [e.dataset.group, e.querySelectorAll('[data-poster]').length])")
        assert groups == [["board", 4], ["party", 4], ["action", 6], ["puzzle", 3]], groups
        draw = pg.locator("[data-poster=draw]").first
        expect(draw).to_contain_text("Next planned")
        # Single-player games never claim VS CPU; room games never claim SOLO
        # (cards show two facts only; the ways to play are listed on each game's own page)
        runner = pg.locator("[data-poster=runner]").first.inner_text()
        ways = {}
        for g in ("runner", "ludo"):
            d = ctx(label=f"ways-{g}")
            d.goto(NORMAL + f"#/game/{g}")
            d.wait_for_selector("[data-testid=detail-actions]")
            ways[g] = [t for t in ("play-solo", "play-cpu", "play-friends") if d.locator(f"[data-testid={t}]").count() == 1]
            d.context.close()
        assert ways == {"runner": ["play-solo", "play-friends"], "ludo": ["play-cpu", "play-friends"]}, ways
        assert "1+" in runner and "3 min" in runner and "play" not in runner.lower(), runner
        pg.screenshot(path=f"{args.shots}/a1-arcade.png")
        pg.screenshot(path=f"{args.shots}/a1-arcade-full.png", full_page=True)
        pg.context.close()
        return f"{len(ids)} covers; Draw & Guess marked next planned; modes match each game"

    @check("A2. Search, and 'How many of you?' (with one or two players split by how you play)")
    def a2():
        pg = ctx(label="filters")
        pg.goto(NORMAL + "#/games")
        pg.fill("[data-testid=arcade-search]", "golf")
        names = lambda: pg.locator("[data-testid=arcade-results] [data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
        assert names() == ["golf"], names()
        pg.fill("[data-testid=arcade-search]", "")
        # Family names work in the search box
        pg.fill("[data-testid=arcade-search]", "puzzle")
        assert sorted(names()) == ["freecell", "memory", "tiles"], names()
        pg.fill("[data-testid=arcade-search]", "zzz")
        expect(pg.locator("[data-testid=arcade-results]")).to_contain_text("No game matches")
        pg.get_by_role("button", name="Show every game").click()
        assert len(names()) == 17, names()
        inside = lambda g: pg.locator(f"[data-group={g}] [data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
        pg.locator("[data-testid=filter-players] [data-value='1']").click()
        assert sorted(inside("solo")) == sorted(["pool", "sky", "runner", "freecell", "golf", "tiles", "memory"]), inside("solo")  # pool practice is solo too
        assert "ludo" in inside("cpu") and "imposter" not in names(), names()
        pg.locator("[data-testid=filter-players] [data-value='2']").click()
        assert inside("local") == ["four"], inside("local")
        assert "imposter" not in names() and "draw" not in names(), names()
        pg.locator("[data-testid=filter-players] [data-value='5+']").click()
        five = names()
        assert "four" not in five and "carrom" not in five and "pool" not in five and "quiz" in five, five
        pg.context.close()
        return "search by name and family; just me → 7 solo games; 2 → Four in a Row on one phone; 5+ leaves out 2-player games"

    @check("A3. Game detail screens show only the modes each game really has")
    def a3():
        pg = ctx(label="detail")
        expect_buttons = {
            "ludo": (["play-cpu", "play-friends", "add-party"], ["play-solo", "play-local", "play-daily"]),
            "runner": (["play-solo", "play-friends", "add-party", "play-daily"], ["play-cpu", "play-local"]),
            "freecell": (["play-solo", "play-daily"], ["play-cpu", "play-local"]),
            "four": (["play-cpu", "play-local", "play-friends"], ["play-solo"]),
            "imposter": (["play-friends", "add-party"], ["play-cpu", "play-solo"]),
            "draw": ([], ["play-solo", "play-cpu", "play-friends", "add-party", "detail-fav"]),
        }
        for gid, (yes, no) in expect_buttons.items():
            pg.goto(NORMAL + f"#/game/{gid}")
            pg.wait_for_selector("[data-testid=detail-title]")
            for t in yes:
                expect(pg.locator(f"[data-testid={t}]")).to_be_visible()
            for t in no:
                assert pg.locator(f"[data-testid={t}]").count() == 0, f"{gid} shows {t}"
        pg.goto(NORMAL + "#/game/runner")
        pg.screenshot(path=f"{args.shots}/a3-detail-runner.png", full_page=True)
        pg.goto(NORMAL + "#/game/ludo")
        pg.screenshot(path=f"{args.shots}/a3-detail-ludo.png", full_page=True)
        pg.context.close()
        return "6 games checked: no solo button on Ludo, no vs-computer on Terrace Dash, none on Draw & Guess"

    # ------------------------------------------------------------- solo games
    solo = ctx(1280, 860, label="solo")

    @check("A4. Terrace Dash solo: run, crash, score, personal best, run again")
    def a4():
        pg = solo
        pg.goto(NORMAL + "#/game/runner")
        pg.click("[data-testid=play-solo]")
        pg.click("[data-testid=runner-start]")
        pg.wait_for_timeout(2400)
        pg.screenshot(path=f"{args.shots}/a4-runner.png")
        play_runner(pg, "[data-testid=runner-final]")
        score = pg.inner_text("[data-testid=runner-final]")
        pg.screenshot(path=f"{args.shots}/a4-runner-over.png")
        best = pg.evaluate("JSON.parse(localStorage.getItem('wildcard.arcade.v1')).best.runner")
        assert best and best["value"] > 0, best
        pg.click("[data-testid=runner-again]")
        pg.wait_for_timeout(2600)
        assert pg.locator("[data-testid=runner-final]").count() == 0
        return f"scored {score}; best kept on this device"

    @check("A5. FreeCell: a move, undo, restart; the game in progress shows first under Your games and on the homepage")
    def a5():
        pg = solo
        pg.goto(NORMAL + "#/arcade/freecell")
        pg.wait_for_selector("[data-testid=freecell-game]")
        pg.screenshot(path=f"{args.shots}/a5-freecell.png")
        # Move the bottom card of column 0 to a free cell
        pg.locator("[data-col='0'] [data-card]").last.click()
        pg.click("[data-testid=cell-0]")
        pg.wait_for_timeout(500)
        assert pg.locator("[data-testid=cell-0] [data-card]").count() == 1
        pg.click("[data-testid=fc-undo]")
        pg.wait_for_timeout(400)
        assert pg.locator("[data-testid=cell-0] [data-card]").count() == 0
        pg.locator("[data-col='1'] [data-card]").last.click()
        pg.click("[data-testid=cell-1]")
        pg.wait_for_timeout(400)
        pg.goto(NORMAL + "#/games")
        row = pg.locator("[data-testid=row-yours] [data-poster]")
        row.first.wait_for()
        assert row.first.get_attribute("data-poster") == "freecell", row.first.get_attribute("data-poster")
        assert "Played lately" in pg.locator("[data-testid=row-yours] [data-poster=runner]").inner_text()
        pg.goto(NORMAL)
        expect(pg.locator("[data-testid=home-continue]")).to_contain_text("FreeCell")
        pg.locator("[data-testid=home-continue] button").first.click()
        pg.wait_for_selector("[data-testid=freecell-game]")
        assert pg.locator("[data-testid=cell-1] [data-card]").count() == 1, "the saved move is still there"
        return "move, undo and saved progress work"

    @check("A6. Tile Trio, Memory Match and Mini Golf play to the end on their own screens")
    def a6():
        pg = solo
        pg.goto(NORMAL + "#/arcade/tiles")
        play_tiles(pg, "[data-testid=tiles-over]")
        tiles = pg.inner_text("[data-testid=tiles-over]").splitlines()[0]
        pg.screenshot(path=f"{args.shots}/a6-tiles.png")
        pg.goto(NORMAL + "#/arcade/memory")
        pg.wait_for_selector("[data-testid=memory-board]")
        play_memory(pg, "[data-testid=memory-done]")
        mem = " ".join(x for x in pg.inner_text("[data-testid=memory-done]").splitlines() if x.strip())
        pg.screenshot(path=f"{args.shots}/a6-memory.png")
        pg.goto(NORMAL + "#/arcade/golf")
        pg.wait_for_selector("[data-testid=golf-game]")
        pg.fill("[data-testid=golf-power]", "0.62")
        holes = 0
        end = time.time() + 120
        while time.time() < end and not pg.locator("[data-testid=golf-finished]").count():
            if pg.locator("[data-testid=golf-next]").count():
                pg.click("[data-testid=golf-next]")
                holes += 1
            elif pg.locator("[data-testid=golf-putt]:enabled").count():
                pg.click("[data-testid=golf-putt]")
            pg.wait_for_timeout(250)
        pg.screenshot(path=f"{args.shots}/a6-golf.png")
        assert pg.locator("[data-testid=golf-finished]").count(), "golf round didn't finish"
        return f"Tile Trio: {tiles}; Memory: {mem}; Mini Golf: {pg.inner_text('[data-testid=golf-finished]').splitlines()[0]}"

    @check("A7. Four in a Row on one device: two people take turns to a result")
    def a7():
        m = ctx(390, 844, mobile=True, label="local")
        m.goto(NORMAL + "#/game/four")
        m.click("[data-testid=play-local]")
        m.wait_for_selector("[data-testid=local-four]")
        for c in [3, 2, 3, 2, 3, 2, 3]:
            m.locator("[aria-label^='Column']").nth(c).click()
            m.wait_for_timeout(250)
        expect(m.locator("[data-testid=local-four]")).to_contain_text("connects four")
        m.screenshot(path=f"{args.shots}/a7-local-four.png")
        no_overflow(m, "local four")
        m.context.close()
        return "Player 1 connects four"

    @check("A8. Favourites: heart a game, it is marked under Your games and survives a reload")
    def a8():
        pg = solo
        pg.goto(NORMAL + "#/game/golf")
        pg.click("[data-testid=detail-fav]")
        pg.goto(NORMAL + "#/games")
        pg.reload()
        expect(pg.locator("[data-testid=row-yours] [data-poster=golf]")).to_contain_text("Favourite")
        pg.goto(NORMAL + "#/game/golf")
        pg.click("[data-testid=detail-fav]")
        pg.goto(NORMAL + "#/games")
        pg.wait_for_selector("[data-testid=arcade]")
        expect(pg.locator("[data-testid=row-yours] [data-poster=golf]")).not_to_contain_text("Favourite")
        return "saved on this device"

    @check("A9. Play counts on a game page are real plays counted by the server")
    def a9():
        pg = solo
        stats = pg.evaluate("fetch('/api/stats').then(r => r.json())")
        assert stats["plays"].get("runner", 0) >= 1, stats
        n = stats["plays"]["runner"]
        pg.goto(NORMAL + "#/game/runner")
        expect(pg.locator("[data-testid=detail-facts]")).to_contain_text(f"{n} play")
        # A game nobody has played shows no count at all.
        never = next(g for g in ("snakes", "imposter", "carrom") if not stats["plays"].get(g))
        pg.goto(NORMAL + f"#/game/{never}")
        pg.wait_for_timeout(600)
        assert "play" not in pg.inner_text("[data-testid=detail-facts]").replace("players", ""), pg.inner_text("[data-testid=detail-facts]")
        return f"server counts: {stats['plays']}"

    solo.context.close()

    # ------------------------------------------------------------- vs computer
    @check("A10. Play vs computer: one tap makes a private room with computers and starts")
    def a10():
        pg = ctx(label="cpu")
        pg.goto(FAST + "#/game/ludo")
        pg.locator("[data-testid=detail-actions] [role=radio]", has_text="Hard").click()
        pg.click("[data-testid=play-cpu]")
        guest(pg, "Asha")
        pg.wait_for_url("**/play", timeout=20000)
        pg.wait_for_selector("text=/Kiran|Meera|Arjun/", timeout=15000)
        pg.screenshot(path=f"{args.shots}/a10-vs-computer.png")
        url = pg.url
        pg.context.close()
        return f"started at {url.split('#')[1]}"

    # ------------------------------------------------------------- challenges with friends
    st = {}

    @check("A11. Challenge friends: Terrace Dash in a room, two people play in their own browsers, server-checked results")
    def a11():
        h = ctx(1280, 860, label="host")
        h.goto(FAST + "#/game/runner")
        h.click("[data-testid=play-friends]")
        guest(h, "Asha")
        h.wait_for_url("**/create**")
        h.click("button[type=submit]")
        h.wait_for_selector("[data-testid=room-code]", timeout=15000)
        code = h.get_attribute("[data-testid=room-code]", "data-code")
        g = ctx(390, 844, mobile=True, label="guest")
        g.goto(FAST + f"#/join/{code}")
        guest(g, "Bilal")
        g.locator("[data-testid=ready]").locator("visible=true").first.click()
        h.locator("[data-testid=start]").locator("visible=true").first.click()
        h.wait_for_selector("[data-testid=challenge-view]", timeout=15000)
        g.wait_for_selector("[data-testid=challenge-view]", timeout=15000)
        h.wait_for_timeout(2600)
        h.screenshot(path=f"{args.shots}/a11-challenge-runner.png")
        g.screenshot(path=f"{args.shots}/a11-challenge-runner-phone.png")
        # Both run; the phone uses the on-screen buttons
        end = time.time() + 60
        k = 0
        while time.time() < end and not h.locator("[data-testid=results]").count():
            h.keyboard.press(["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"][k % 4])
            btn = g.locator(f"[data-control={'JLSR'[k % 4]}]:enabled")
            if btn.count():
                try:  # the run can end between the count and the tap; then the button is disabled, so skip it
                    btn.first.dispatch_event("pointerdown", timeout=1000)
                except Exception:
                    pass
            k += 1
            h.wait_for_timeout(200)
        h.wait_for_selector("[data-testid=results]", timeout=20000)
        h.wait_for_timeout(1500)  # let the ranking finish animating in
        h.screenshot(path=f"{args.shots}/a11-challenge-results.png", full_page=True)
        text = h.inner_text("[data-testid=results]")
        assert text.count("pts") >= 2, text[:400]
        st.update(h=h, g=g, code=code)
        return f"both runs verified by the server: {[l for l in text.splitlines() if 'pts' in l][:2]}"

    @check("A12. Game Party with a challenge round: Memory Match (cards kept on the server) then Tile Trio")
    def a12():
        h, g = st["h"], st["g"]
        h.locator("[data-testid=to-lobby]").locator("visible=true").first.click()
        h.wait_for_selector("[data-testid=lobby-party]")
        h.locator("[data-testid=lobby-party]").click()
        h.wait_for_selector("[data-testid=party-editor]")
        for gid in ["memory", "tiles"]:
            h.locator(f"[role=group][aria-label='Games to add'] [data-game={gid}]").click()
        h.click("[data-testid=party-done]")
        h.wait_for_selector("[data-testid=party-room]")
        g.locator("[data-testid=ready]").locator("visible=true").first.click()
        start = h.locator("[data-testid=start-party]").locator("visible=true").first
        expect(start).to_be_enabled(timeout=10000)
        start.click()
        h.wait_for_selector("[data-testid=memory-board]", timeout=15000)
        g.wait_for_selector("[data-testid=memory-board]", timeout=15000)
        # The board starts face down for everyone: no faces in the page.
        assert h.locator("[data-card-index][data-face]").count() == 0
        h.screenshot(path=f"{args.shots}/a12-party-memory.png")
        import threading
        play_memory(h, "[data-testid=challenge-waiting], [data-testid=party-between]")
        play_memory(g, "[data-testid=challenge-waiting], [data-testid=party-between]")
        h.wait_for_selector("[data-testid=party-between]", timeout=30000)
        h.wait_for_timeout(1200)
        h.screenshot(path=f"{args.shots}/a12-party-between.png", full_page=True)
        h.locator("[data-testid=next-party]").locator("visible=true").first.click()
        h.wait_for_selector("[data-testid=tiles-game]", timeout=15000)
        play_tiles(h, "[data-testid=challenge-waiting], [data-testid=party-finale]")
        play_tiles(g, "[data-testid=challenge-waiting], [data-testid=party-finale]")
        h.wait_for_selector("[data-testid=party-finale]", timeout=40000)
        h.wait_for_timeout(2500)
        h.screenshot(path=f"{args.shots}/a12-party-finale.png", full_page=True)
        rows = h.locator("[data-testid=final-table] tbody tr").count()
        assert rows == 2, rows
        return "memory and tiles rounds scored into Party Points; finale shown"

    @check("A13. Phones (375 px): arcade, detail and game screens fit without sideways scroll")
    def a13():
        m = ctx(375, 760, mobile=True, label="mobile")
        for r in ["#/games", "#/game/freecell", "#/arcade/freecell", "#/arcade/runner", "#/arcade/golf", "#/arcade/tiles"]:
            m.goto(NORMAL + r)
            m.wait_for_timeout(700)
            no_overflow(m, r)
        m.goto(NORMAL + "#/games")
        m.screenshot(path=f"{args.shots}/a13-arcade-375.png")
        m.goto(NORMAL + "#/arcade/freecell")
        m.wait_for_timeout(500)
        m.screenshot(path=f"{args.shots}/a13-freecell-375.png")
        m.goto(NORMAL + "#/arcade/runner")
        m.wait_for_timeout(500)
        m.screenshot(path=f"{args.shots}/a13-runner-375.png")
        m.context.close()
        return "6 screens fit"

    for k in ("h", "g"):
        if k in st:
            st[k].context.close()

    @check("A14. No console errors")
    def a14():
        assert not errors, errors[:6]
        return "0 errors"

    browser.close()

ok = sum(1 for r in results if r[1])
print(f"\n{ok}/{len(results)} checks passed")
with open(os.path.join(args.shots, "results.json"), "w") as f:
    json.dump([{"check": n, "pass": p, "detail": d} for n, p, d in results], f, indent=2)
raise SystemExit(0 if ok == len(results) else 1)
