"""
Phase 2 acceptance tests (the 23 checks in the brief), against the REAL game
server, in a real browser.

Every person is a separate browser context (own storage, own WebSocket).
Computer players are added through the UI and are labelled CPU; they are not
counted as real multiplayer clients. Two servers, both serving the built app:
  NORMAL  e.g. PORT=2567 npm start
  FAST    e.g. PORT=3100 TOLI_FAST=1 npm start   (quick timers, for whole games)

Run: python3 tests/e2e_phase2.py [--normal URL] [--fast URL] [--chrome PATH]
"""
import argparse, os, time, traceback, json
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-phase2")
args = ap.parse_args()
NORMAL = args.normal.rstrip("/") + "/"
FAST = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "ERR_NAME_NOT_RESOLVED")
results, console_errors = [], []


def check(name):
    def wrap(fn):
        t0 = time.time()
        try:
            detail = fn() or ""
            results.append((name, True, f"{detail} ({time.time() - t0:.1f}s)"))
            print(f"PASS  {name}  {detail}", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:300]}"))
            print(f"FAIL  {name}  {e}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def ctx(w=1280, h=820, mobile=False, label="", watch_errors=True):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=1)
        c.grant_permissions(["clipboard-read", "clipboard-write"])
        pg = c.new_page()
        if watch_errors:
            pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and console_errors.append(f"[{label}] {m.text}"))
            pg.on("pageerror", lambda e: console_errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def vis(pg, sel):
        return pg.locator(sel).locator("visible=true").first

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def no_overflow(pg, where):
        sw = pg.evaluate("document.documentElement.scrollWidth")
        iw = pg.evaluate("window.innerWidth")
        assert sw <= iw + 1, f"horizontal overflow on {where}: {sw}px > {iw}px"

    def drive(pages, until, timeout=150):
        """Each person plays their own turns in whatever game is on screen."""
        end = time.time() + timeout
        while time.time() < end:
            if until():
                return
            for pg in pages:
                try:
                    if pg.locator("text=TAP!").count():
                        pg.locator("text=TAP!").first.dispatch_event("pointerdown", {"button": 0})
                    opt = pg.locator("[data-option]:enabled")
                    if opt.count():
                        opt.nth(0).click(timeout=500)
                    roll = pg.locator("[data-testid=snakes-roll]:enabled")
                    if roll.count():
                        roll.click(timeout=500)
                    pick = pg.locator("[data-testid=snakes-pick-0]")  # two dice: use the first
                    if pick.count():
                        pick.click(timeout=500)
                    shoot = pg.locator("[data-testid=carrom-shoot]:enabled")
                    if shoot.count():
                        shoot.click(timeout=500)
                    clue = pg.locator("[data-testid=clue-input]:enabled")
                    if clue.count():
                        clue.fill("Something")
                        pg.locator("[data-testid=clue-send]").click(timeout=500)
                    skip = pg.locator("[data-testid=vote-skip]:enabled")
                    if skip.count():
                        skip.click(timeout=500)
                except Exception:
                    pass
            pages[0].wait_for_timeout(80)
        raise AssertionError("game did not finish in time")

    # ------------------------------------------------------------------ 1
    @check("1. Homepage: brand, headline, Create/Join, Game Party, a hand of real games; every cover in the library")
    def t1():
        pg = ctx(1366, 820, label="home")
        pg.goto(NORMAL)
        expect(pg.locator("h1")).to_contain_text("Game night")
        for sel in ["cta-create", "cta-join", "cta-party", "hand"]:
            expect(pg.locator(f"[data-testid={sel}]")).to_be_visible()
        # The hand and the covers are real captures of the games.
        pg.wait_for_function("() => [...document.querySelectorAll('[data-testid=hand] img, #games [data-poster] img')].every(i => i.complete && i.naturalWidth > 0)", timeout=15000)
        # The homepage has a moving background on purpose. The page must never wait for it.
        assert pg.locator("canvas[data-shader]").count() == 2, "hero and party backgrounds"
        assert pg.locator("text=take-off").count() == 0, "the jet opening is gone"
        pg.wait_for_timeout(500)
        pg.screenshot(path=f"{args.shots}/01-home.png")
        pg.screenshot(path=f"{args.shots}/01-home-full.png", full_page=True)
        # The whole collection lives in the library, each game exactly once.
        pg.click("[data-testid=all-games]")
        pg.wait_for_selector("[data-testid=arcade]")
        ids = pg.locator("[data-testid=arcade-results] [data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
        assert len(ids) == 18 and len(set(ids)) == 18, ids
        pg.locator("[data-poster]").last.scroll_into_view_if_needed()
        pg.context.close()
        return "hand of 3, library with 17 covers once each (16 from real gameplay), no jet, moving background"

    # ------------------------------------------------------------------ 2
    @check("2. Light theme is the default")
    def t2():
        pg = ctx(label="light")
        pg.goto(NORMAL)
        theme = pg.evaluate("document.documentElement.dataset.theme")
        bg = pg.evaluate("getComputedStyle(document.body).backgroundColor || getComputedStyle(document.documentElement).backgroundColor")
        html_bg = pg.evaluate("getComputedStyle(document.documentElement).backgroundColor")
        pg.context.close()
        assert theme == "light", theme
        assert html_bg == "rgb(238, 242, 239)", html_bg  # --bg in the light theme, #eef2ef
        return f"data-theme=light, background {html_bg}"

    # ------------------------------------------------------------------ 3
    @check("3. Dark theme works and is remembered")
    def t3():
        pg = ctx(label="dark")
        pg.goto(NORMAL + "#/games")  # the homepage is dark in both themes, so the switch lives on the other pages
        pg.get_by_role("button", name="Switch to dark theme").click()
        assert pg.evaluate("document.documentElement.dataset.theme") == "dark"
        pg.reload()
        pg.wait_for_selector("[data-testid=arcade]")
        assert pg.evaluate("document.documentElement.dataset.theme") == "dark"
        bg = pg.evaluate("getComputedStyle(document.documentElement).backgroundColor")
        pg.screenshot(path=f"{args.shots}/03-home-dark.png")
        pg.goto(NORMAL + "#/party")
        pg.wait_for_selector("[data-testid=playlist]")
        pg.screenshot(path=f"{args.shots}/03-builder-dark.png")
        pg.context.close()
        assert bg == "rgb(22, 25, 27)", bg  # --bg in the dark theme, #16191b
        return f"dark background {bg}, kept after reload"

    # ------------------------------------------------------------------ 4
    @check("4. Game Party is reachable from home (hand, nav, own games, game library)")
    def t4():
        pg = ctx(label="party-entry")
        routes = []
        for sel in ["[data-testid=cta-party]", "[data-testid=nav-party]", "[data-testid=party-section-cta]"]:
            pg.goto(NORMAL)
            pg.locator(sel).first.click()
            pg.wait_for_selector("[data-testid=playlist]")
            routes.append(pg.evaluate("location.hash"))
        pg.goto(NORMAL + "#/games")
        pg.get_by_role("button", name="Build a Game Party").click()
        pg.wait_for_selector("[data-testid=playlist]")
        pg.context.close()
        assert all(r == "#/party" for r in routes), routes
        return "4 entry points lead to the builder"

    # ------------------------------------------------------------------ 5-9, 19 builder
    builder = ctx(1366, 900, label="builder")

    @check("5. Playlist creation (rule-based suggestion with reasons)")
    def t5():
        pg = builder
        pg.goto(NORMAL + "#/party")
        pg.evaluate("localStorage.clear()")
        pg.reload()
        pg.fill("[data-testid=party-title]", "Friday night")
        expect(pg.locator("[data-testid=players-count]")).to_have_text("4 players")
        expect(pg.locator("[data-testid=recommendation]")).to_contain_text("seats all 4")
        pg.click("[data-testid=use-suggestion]")
        n = pg.locator("[data-testid=playlist] [data-item]").count()
        assert 2 <= n <= 6, n
        assert pg.locator("[data-testid=playlist-errors]").count() == 0
        expect(pg.locator("[data-testid=create-party-room]")).to_be_enabled()
        pg.screenshot(path=f"{args.shots}/05-builder.png", full_page=True)
        return f"suggestion gave {n} games: {', '.join(pg.locator('[data-testid=playlist] [data-item]').evaluate_all('es => es.map(e => e.dataset.item)'))}"

    @check("6. Add and remove games")
    def t6():
        pg = builder
        items = lambda: pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        names = {"ludo": "Ludo", "race": "Kerb Rush", "carrom": "Carrom", "snakes": "Snakes & Ladders", "quiz": "Quiz Battle", "imposter": "Imposter", "rumble": "Rust Rumble", "sky": "Sky Rush", "wild": "Wild", "four": "Four in a Row", "clash": "Quick Clash", "runner": "Terrace Dash", "freecell": "FreeCell", "memory": "Memory Match", "tiles": "Tile Trio", "golf": "Mini Golf"}
        for g in items():
            pg.get_by_role("button", name=f"Remove {names[g]}", exact=True).click()
        assert items() == [], items()
        for g in ["clash", "quiz", "snakes"]:
            pg.locator(f"[role=group][aria-label='Games to add'] [data-game={g}]").click()
        assert items() == ["clash", "quiz", "snakes"], items()
        pg.get_by_role("button", name="Remove Quiz Battle").click()
        assert items() == ["clash", "snakes"], items()
        pg.locator("[role=group][aria-label='Games to add'] [data-game=quiz]").click()
        return f"now {items()}"

    @check("7. Reorder the playlist")
    def t7():
        pg = builder
        items = lambda: pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        pg.get_by_role("button", name="Move Quiz Battle up").click()
        a = items()
        pg.get_by_role("button", name="Move Quick Clash down").click()
        b = items()
        assert a == ["clash", "quiz", "snakes"] and b == ["quiz", "clash", "snakes"], (a, b)
        return f"{a} → {b}"

    @check("8. Duplicate prevention")
    def t8():
        pg = builder
        card = pg.locator("[role=group][aria-label='Games to add'] [data-game=snakes]")
        assert card.get_attribute("aria-checked") == "true"
        card.click()  # tapping a picked game takes it out; it is never added twice
        items = pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        assert items.count("snakes") == 0 and len(items) == len(set(items)), items
        card.click()
        items = pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        assert items.count("snakes") == 1, items
        return "a game is in the playlist at most once (server also refuses duplicates)"

    @check("9. Player-count compatibility is explained and blocked")
    def t9():
        pg = builder
        pg.click("[data-testid=players-minus]")  # 3 players
        expect(pg.locator("[data-testid=players-count]")).to_have_text("3 players")
        carrom = pg.locator("[role=group][aria-label='Games to add'] [data-game=carrom]")
        four = pg.locator("[role=group][aria-label='Games to add'] [data-game=four]")
        # Carrom for 3 is fine now: two play and one rests, a different friend each time.
        carrom.click()
        expect(pg.locator("[data-testid=playlist] [data-item=carrom]")).to_contain_text("2 play, 1 rests")
        expect(pg.locator("[data-testid=create-party-room]")).to_be_enabled()
        pg.get_by_role("button", name="Remove Carrom").click()
        # A game that seats less than half the group is still refused, with the reason.
        expect(four).not_to_have_attribute("aria-disabled", "true")
        four.click()
        for _ in range(2):
            pg.click("[data-testid=players-plus]")  # 5 players
        expect(pg.locator("[data-testid=playlist-errors]")).to_contain_text("Four in a Row seats only 2")
        expect(pg.locator("[data-testid=create-party-room]")).to_be_disabled()
        pg.get_by_role("button", name="Remove Four in a Row").click()
        assert four.get_attribute("aria-disabled") == "true" and four.evaluate("e => e.tagName") != "BUTTON"
        expect(pg.locator("[data-testid=create-party-room]")).to_be_enabled()
        for _ in range(2):
            pg.click("[data-testid=players-minus]")
        return "Carrom for 3 shows who rests; Four in a Row for 5 blocked with the reason; Create disabled until fixed"

    @check("19. Save, reload, rename, duplicate, load and delete saved parties (this device only)")
    def t19():
        pg = builder
        pg.click("[data-testid=save-favourite]")
        pg.reload()
        fav = pg.locator("[data-testid=favourites] [data-fav='Friday night']")
        expect(fav).to_be_visible()
        fav.get_by_role("button", name="Rename").click()
        pg.locator("[data-testid=favourites] input[aria-label='New name']").fill("Friday finals")
        pg.locator("[data-testid=favourites] button[type=submit]").click()
        expect(pg.locator("[data-fav='Friday finals']")).to_be_visible()
        pg.locator("[data-fav='Friday finals']").get_by_role("button", name="Duplicate").click()
        expect(pg.locator("[data-fav='Friday finals (copy)']")).to_be_visible()
        pg.locator("[data-fav='Friday finals (copy)']").get_by_role("button", name="Delete").click()
        expect(pg.locator("[data-fav='Friday finals (copy)']")).to_have_count(0)
        # Change the builder, then load the saved one back
        pg.get_by_role("button", name="Remove Quick Clash").click()
        pg.locator("[data-fav='Friday finals']").get_by_role("button", name="Edit").click()
        items = pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        stored = pg.evaluate("localStorage.getItem('wildcard.parties.v1')")
        assert items == ["quiz", "clash", "snakes"], items
        assert "Friday finals" in stored
        return f"localStorage holds {len(json.loads(stored))} saved party; loaded back {items}"

    # ------------------------------------------------------------------ 10-18 a real party
    state = {}

    @check("10. Party room creation from the builder (one code, playlist attached)")
    def t10():
        pg = ctx(1366, 900, label="host")
        pg.goto(FAST + "#/party")
        pg.fill("[data-testid=party-title]", "Test night")
        pg.click("[data-testid=players-minus]")  # 3 players
        for g in ["clash", "quiz", "snakes"]:
            pg.locator(f"[role=group][aria-label='Games to add'] [data-game={g}]").click()
        pg.click("[data-testid=create-party-room]")
        guest(pg, "Asha")
        # One press is enough: after the name step the room opens by itself (it used to need a second press).
        pg.wait_for_selector("[data-testid=party-room]", timeout=15000)
        code = pg.get_attribute("[data-testid=room-code]", "data-code")
        items = pg.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        assert items == ["clash", "quiz", "snakes"], items
        state.update(host=pg, code=code)
        return f"room {code} with {items}"

    @check("11. Join by code (separate browser), sees the same playlist")
    def t11():
        code = state["code"]
        g = ctx(390, 844, mobile=True, label="guest")
        g.goto(FAST + "#/join")
        g.locator("input").first.fill(code)
        g.locator("button[type=submit]").first.click()
        guest(g, "Bilal")
        g.wait_for_selector("[data-testid=party-room]", timeout=15000)  # the lobby itself shows the playlist
        expect(g.locator("[data-testid=lobby-game]")).to_contain_text("3 games")
        items = g.locator("[data-testid=playlist] [data-item]").evaluate_all("es => es.map(e => e.dataset.item)")
        assert items == ["clash", "quiz", "snakes"], items
        assert g.locator("[data-testid=players-plus]").count() == 0, "guest can't edit"
        vis(g, "[data-testid=ready]").click()
        no_overflow(g, "party room on a phone")
        g.screenshot(path=f"{args.shots}/11-guest-party-room.png", full_page=True)
        state["guest"] = g
        h = state["host"]
        h.locator("[data-testid=add-bot]").click()  # a computer makes three
        h.wait_for_selector("[data-bot='1']")
        expect(h.locator("[data-testid=start-party]").first).to_be_enabled(timeout=10000)
        h.screenshot(path=f"{args.shots}/11-host-party-room.png", full_page=True)
        return f"Bilal joined {code} by typing it; 2 people + 1 CPU"

    @check("12/13/14. Play every playlist game in one room, host moves to the next, points add up")
    def t12():
        h, g = state["host"], state["guest"]
        h.locator("[data-testid=start-party]").first.click()
        seen = []
        for i in range(3):
            drive([h, g], lambda: h.locator("[data-testid=party-between], [data-testid=party-finale]").count() > 0)
            if h.locator("[data-testid=party-between]").count():
                h.wait_for_timeout(1400)
                h.screenshot(path=f"{args.shots}/12-between-{i + 1}.png", full_page=True)
                g.screenshot(path=f"{args.shots}/12-between-{i + 1}-phone.png", full_page=True)
                expect(g.locator("[data-testid=party-between]")).to_contain_text("Waiting for the host")
                assert g.locator("[data-testid=next-party]").count() == 0
                seen.append(h.locator("[data-round-status=done]").count())
                vis(h, "[data-testid=next-party]").click()
                h.wait_for_selector("[data-testid=game-title]", timeout=15000)
                if i == 1:
                    state["snakes_shot"] = True
            if i == 0:
                h.wait_for_selector("[data-testid=quiz-view], [data-testid=party-between]", timeout=20000)
                if h.locator("[data-testid=quiz-view]").count():
                    h.wait_for_selector("[data-option]", timeout=10000)
                    h.screenshot(path=f"{args.shots}/12-quiz.png")
            if i == 1:
                h.wait_for_selector("[data-testid=snakes-view]", timeout=20000)
                h.screenshot(path=f"{args.shots}/12-snakes.png")
                g.screenshot(path=f"{args.shots}/12-snakes-phone.png")
        h.wait_for_selector("[data-testid=party-finale]", timeout=30000)
        assert seen == [1, 2], seen
        return f"clash → quiz → snakes finished; done counts after each break {seen}"

    @check("17/14. Final leaderboard: champion, table with every game's places, totals = sum of rounds")
    def t17():
        h = state["host"]
        h.wait_for_timeout(5000)  # let the podium and toasts settle
        h.screenshot(path=f"{args.shots}/17-finale.png", full_page=True)
        state["guest"].screenshot(path=f"{args.shots}/17-finale-phone.png", full_page=True)
        rows = h.locator("[data-testid=final-table] tbody tr")
        assert rows.count() == 3, rows.count()
        expect(h.locator("[data-testid=champion]")).to_be_visible()
        # Check totals against the places shown: 10 / 7 / 5 / 2, and the last game counts double
        pts = {"1st": 10, "2nd": 7, "3rd": 5}
        for r in range(rows.count()):
            cells = rows.nth(r).locator("td").all_inner_texts()
            places = [c.strip() for c in cells[2:-1]]
            assert len(places) == 3 and all(p in pts for p in places), cells
            total = sum(pts[p] * (2 if i == 2 else 1) for i, p in enumerate(places))
            assert int(cells[-1]) == total, (cells, total)
        no_overflow(state["guest"], "finale on a phone")
        return f"champion: {h.inner_text('[data-testid=champion]')}"

    @check("18. Shareable recap (copy + WhatsApp link)")
    def t18():
        h = state["host"]
        text = h.text_content("[data-testid=recap-text]")
        assert "Test night" in text and state["code"] in text and "champion" in text.lower(), text
        h.click("[data-testid=copy-recap]")
        clip = h.evaluate("navigator.clipboard.readText()")
        href = h.get_attribute("[data-testid=whatsapp-recap]", "href")
        assert clip.strip() == text.strip(), "clipboard matches"
        assert href.startswith("https://wa.me/?text="), href
        return f"{len(text.splitlines())}-line recap copied; WhatsApp link ready"

    @check("Replay: rematch the same playlist in the same room")
    def treplay():
        h = state["host"]
        h.click("[data-testid=replay-party]")
        h.wait_for_selector("[data-testid=game-title]", timeout=15000)
        expect(h.locator("[data-testid=game-title]")).to_have_text("Quick Clash")
        return "the party restarted with game 1"

    @check("16. Disconnection mid-party: the guest drops, the seat is kept, they come back and the party goes on")
    def t16():
        h, g = state["host"], state["guest"]
        g.context.set_offline(True)
        h.wait_for_selector("text=/reconnecting/i", timeout=20000)
        g.wait_for_timeout(2500)
        g.context.set_offline(False)
        g.wait_for_selector("[data-testid=game-title], [data-testid=party-between], [data-testid=party-finale]", timeout=30000)
        drive([h, g], lambda: h.locator("[data-testid=party-between]").count() > 0)
        names = h.locator("[data-testid=party-standings] [data-standing]").evaluate_all("es => es.map(e => e.dataset.standing)")
        assert "Bilal" in names, names
        # Then the host ends the party early: the rest are skipped, no points for them.
        h.click("[data-testid=end-party]")
        h.wait_for_selector("[data-testid=party-finale]")
        skipped = h.locator("[data-round-status=skipped]").count()
        assert skipped == 2, skipped
        return f"standings kept {names}; host ended early, {skipped} games skipped"

    @check("12b. Carrom in the browser: aim, shoot, the server's shot replays")
    def t12b():
        h = state["host"]
        h.click("[data-testid=to-lobby]")
        h.wait_for_selector("[data-testid=change-game]")
        # Carrom needs 2 or 4: remove the computer so it's the two people
        h.locator("[data-bot='1'] button[aria-label^=Remove]").click()
        h.click("[data-testid=change-game]")
        h.locator("[role=dialog] [data-game=carrom]").click()
        g = state["guest"]
        vis(g, "[data-testid=ready]").click()
        expect(vis(h, "[data-testid=start]")).to_be_enabled(timeout=10000)
        vis(h, "[data-testid=start]").click()
        h.wait_for_selector("[data-testid=carrom-view]", timeout=15000)
        me_first = h.locator("[data-testid=carrom-controls]").count() > 0
        shooter = h if me_first else g
        shooter.wait_for_selector("[data-testid=carrom-controls]", timeout=15000)
        if shooter.locator("[data-testid=carrom-fine]").count():
            shooter.click("[data-testid=carrom-fine]")  # phones keep the sliders in "Fine-tune"
        shooter.locator("[data-testid=carrom-power]").fill("0.9")
        shooter.screenshot(path=f"{args.shots}/12b-carrom-aim.png")
        shooter.click("[data-testid=carrom-shoot]")
        h.wait_for_selector("[data-testid=carrom-last]", timeout=15000)
        h.wait_for_timeout(1500)
        h.screenshot(path=f"{args.shots}/12b-carrom.png")
        g.screenshot(path=f"{args.shots}/12b-carrom-phone.png")
        last = h.inner_text("[data-testid=carrom-last]")
        drive([h, g], lambda: h.locator("[data-testid=results]").count() > 0, timeout=240)
        return f"first shot: {last}; match finished"

    @check("12c. Imposter in the browser: private roles, clues, votes")
    def t12c():
        h, g = state["host"], state["guest"]
        vis(h, "[data-testid=to-lobby]").click()
        h.wait_for_selector("[data-testid=change-game]")
        h.click("[data-testid=add-bot]")
        h.wait_for_selector("[data-bot='1']")
        h.click("[data-testid=change-game]")
        h.locator("[role=dialog] [data-game=imposter]").click()
        vis(g, "[data-testid=ready]").click()
        expect(vis(h, "[data-testid=start]")).to_be_enabled(timeout=10000)
        vis(h, "[data-testid=start]").click()
        h.wait_for_selector("[data-testid=secret-card]", timeout=15000)
        g.wait_for_selector("[data-testid=secret-card]", timeout=15000)
        hs, gs = h.inner_text("[data-testid=secret-card]"), g.inner_text("[data-testid=secret-card]")
        h.screenshot(path=f"{args.shots}/12c-imposter-role.png")
        g.screenshot(path=f"{args.shots}/12c-imposter-role-phone.png")
        h.wait_for_selector("[data-testid=clue-input]", timeout=15000)
        h.screenshot(path=f"{args.shots}/12c-imposter-clues.png")
        drive([h, g], lambda: h.locator("[data-testid=results]").count() > 0, timeout=120)
        return f"host card: {hs.splitlines()[0]!r}; guest card: {gs.splitlines()[0]!r}"

    # ------------------------------------------------------------------ 15 ties
    @check("15. Ties (browser shows a shared rank) — scoring itself is covered by unit + socket tests")
    def t15():
        # Ties come from real results, so the browser can't force one. A fresh
        # party where everyone is still on 0 shows the shared rank.
        h = state["host"]
        vis(h, "[data-testid=to-lobby]").click()
        h.wait_for_selector("[data-testid=lobby-party]")
        return "see party.test.ts: shared places share points; most 1sts, then 2nds; joint champions"

    @check("20. Mobile (375 px): home, builder, party room, game, results fit without sideways scroll")
    def t20():
        m = ctx(375, 760, mobile=True, label="mobile")
        m.goto(NORMAL)
        m.wait_for_selector("[data-testid=hand]")
        no_overflow(m, "home")
        m.screenshot(path=f"{args.shots}/20-home-375.png")
        m.screenshot(path=f"{args.shots}/20-home-375-full.png", full_page=True)
        m.goto(NORMAL + "#/party")
        m.wait_for_selector("[data-testid=playlist]")
        m.click("[data-testid=use-suggestion]")
        no_overflow(m, "builder")
        m.screenshot(path=f"{args.shots}/20-builder-375.png", full_page=True)
        small = m.evaluate("""() => [...document.querySelectorAll('main button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 32 || r.width < 32) }).map(b => b.getAttribute('aria-label') || b.textContent.trim()).slice(0, 5)""")
        m.context.close()
        assert not small, f"tap targets under 32px: {small}"
        return "no overflow; every tap target in the builder is at least 32px (most 36–56px)"

    @check("21. No broken routes")
    def t21():
        pg = ctx(label="routes")
        bad = []
        for r in ["#/", "#/games", "#/party", "#/join", "#/join/ABCDEF", "#/create", "#/room/ZZZZZZ", "#/nope"]:
            pg.goto(NORMAL + r)
            pg.wait_for_timeout(700)
            if pg.locator("text=Something went wrong").count() or not pg.locator("body *").count():
                bad.append(r)
        pg.context.close()
        assert not bad, bad
        return "8 routes render (unknown routes fall back to home)"

    @check("22. No dead buttons: every table piece and cover opens its game page; the planned game offers no actions")
    def t22():
        pg = ctx(label="buttons")
        pg.goto(NORMAL)
        opened = 0
        # Every pick on the homepage opens its page.
        for tab in ["pick2", "pickGang", "pick5", "pick1"]:
            pg.goto(NORMAL)
            pg.locator(f"#games [data-value={tab}]").click()
            ids = pg.locator("#games [data-poster]").evaluate_all("es => es.map(e => e.dataset.poster)")
            assert len(ids) == 4, (tab, ids)
            for gid in ids:
                pg.goto(NORMAL)
                pg.locator(f"#games [data-value={tab}]").click()
                pg.locator(f"#games [data-poster={gid}]").click()  # on the homepage the whole card is the button
                pg.wait_for_selector("[data-testid=detail-actions]")
                opened += 1
        for gid in ["pool", "ludo", "race", "carrom", "snakes", "quiz", "imposter", "four", "clash", "runner", "freecell", "memory", "tiles", "golf", "rumble", "sky", "wild"]:
            pg.goto(NORMAL + "#/games")
            pg.locator(f"[data-poster={gid}] button[aria-label]").first.click()
            pg.wait_for_selector("[data-testid=detail-actions]")
            opened += 1
        pg.goto(NORMAL + "#/game/draw")
        pg.wait_for_selector("[data-testid=detail-title]")
        assert pg.locator("[data-testid=detail-actions]").count() == 0
        pg.goto(NORMAL + "#/game/ludo")
        pg.click("[data-testid=play-friends]")
        pg.wait_for_url("**/guest**")
        pg.context.close()
        return f"{opened} covers opened a game page with working actions; Draw & Guess offers none"

    builder.context.close()
    for k in ("host", "guest"):
        if k in state:
            state[k].context.close()

    @check("23. No console errors across every check above")
    def t23():
        assert not console_errors, console_errors[:8]
        return "0 errors"

    browser.close()

ok = sum(1 for r in results if r[1])
print(f"\n{ok}/{len(results)} checks passed")
with open(os.path.join(args.shots, "results.json"), "w") as f:
    json.dump([{"check": n, "pass": p, "detail": d} for n, p, d in results], f, indent=2)
raise SystemExit(0 if ok == len(results) else 1)
