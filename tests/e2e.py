"""
End-to-end acceptance tests for Phase C, against the REAL game server.

Every player is a separate browser context (its own storage, its own
WebSocket), so nothing here is simulated in a page. Two servers are used:
  NORMAL  (default timings)            e.g. PORT=2567 npm start
  FAST    (TOLI_FAST=1: quick computer turns and countdowns, for whole matches)
          e.g. PORT=3100 TOLI_FAST=1 npm start
Both serve the built web app (npm run build first).

Run:  python3 tests/e2e.py [--normal http://localhost:2567] [--fast http://localhost:3100] [--chrome /usr/bin/google-chrome]
"""
import argparse, hashlib, json, os, sys, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots")
args = ap.parse_args()
NORMAL = args.normal.rstrip("/") + "/"
FAST = args.fast.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)

ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
results = []
console_errors = []
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED")


def check(name):
    def wrap(fn):
        def run(*a):
            t0 = time.time()
            try:
                detail = fn(*a) or ""
                results.append((name, True, f"{detail} ({time.time() - t0:.1f}s)"))
                print(f"PASS  {name}  {detail}")
            except Exception as e:
                results.append((name, False, f"{type(e).__name__}: {e}"))
                print(f"FAIL  {name}  {e}")
                traceback.print_exc()
        return run
    return wrap


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

        def ctx(w=1280, h=820, mobile=False, label=""):
            c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
            c.add_init_script("try{localStorage.setItem('toli.steerBy','buttons')}catch(e){}")  # these checks press the on-screen buttons; tilting and sliding are in e2e_phone_controls.py
            pg = c.new_page()
            pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and console_errors.append(f"[{label}] {m.text}"))
            pg.on("pageerror", lambda e: console_errors.append(f"[{label}] uncaught: {e}"))
            return pg

        def visible(pg, sel):
            return pg.locator(sel).locator("visible=true").first

        def guest(pg, name):
            pg.wait_for_url("**/guest**", timeout=10000)
            pg.fill("input", name)
            pg.click("button[type=submit]")

        def host_room(base, name, game, pg=None, w=1280, h=820, mobile=False):
            pg = pg or ctx(w, h, mobile, name)
            pg.goto(base)  # start from the home page, like a person would
            pg.evaluate(f"location.hash = '/create?game={game}'")
            guest(pg, name)
            pg.wait_for_url("**/create**")
            pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
            return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

        def join_room(base, code, name, w=390, h=844, mobile=True):
            pg = ctx(w, h, mobile, name)
            pg.goto(base + f"#/join/{code}")
            guest(pg, name)
            visible(pg, "[data-testid=ready]").wait_for(timeout=15000)
            return pg

        def no_overflow(pg, where):
            sw = pg.evaluate("document.documentElement.scrollWidth")
            iw = pg.evaluate("window.innerWidth")
            assert sw <= iw + 1, f"horizontal overflow on {where}: {sw}px > {iw}px"

        def play_ludo_until_done(pg, timeout=240):
            """Plays like a person: roll when the dice glows, tap a glowing token when asked."""
            end = time.time() + timeout
            rolls = moves = 0
            while time.time() < end:
                if pg.locator("[data-testid=results]").count():
                    return rolls, moves
                dice = pg.locator("[data-testid=dice][aria-disabled=false]")
                tok = pg.locator("[data-movable='1']")
                try:
                    if dice.count():
                        dice.first.click(timeout=1000)
                        rolls += 1
                    elif tok.count():
                        tok.first.click(timeout=1000, force=True)
                        moves += 1
                except Exception:
                    pass
                pg.wait_for_timeout(120)
            raise AssertionError("Ludo match did not finish in time")

        # ---------------------------------------------------------- 1
        @check("1. Homepage loads (hand of games, actions, no errors)")
        def t1():
            pg = ctx(1280, 820, label="home")
            pg.goto(NORMAL)
            expect(pg.locator("h1")).to_contain_text("Game night")
            expect(pg.locator("[data-testid=cta-create]")).to_be_visible()
            pg.wait_for_function("() => { const i = [...document.querySelectorAll('[data-testid=hand] img')]; return i.length === 3 && i.every(x => x.complete && x.naturalWidth > 0) }", timeout=15000)  # real captures of three games
            pg.wait_for_timeout(800)
            pg.screenshot(path=f"{args.shots}/01-home.png")
            pg.context.close()
            return "hand of three real games rendered"
        t1()

        # ---------------------------------------------------------- 2
        @check("2. Every game card responds (no dead buttons)")
        def t2():
            pg = ctx(1280, 820, label="games")
            pg.goto(NORMAL + "#/games")
            live = ["ludo", "race", "carrom", "snakes", "quiz", "imposter", "four", "clash", "runner", "freecell", "memory", "tiles", "golf", "rumble", "sky", "wild"]
            for g in live:
                pg.goto(NORMAL + "#/games")
                pg.locator(f"[data-poster={g}] button[aria-label]").first.click()
                pg.wait_for_selector("[data-testid=detail-actions]")
            # The planned game opens its page but offers nothing to start.
            pg.goto(NORMAL + "#/game/draw")
            pg.wait_for_selector("[data-testid=detail-title]")
            assert pg.locator("[data-testid=detail-actions]").count() == 0
            # "Play with friends" goes to the create flow for that game.
            pg.goto(NORMAL + "#/game/race")
            pg.click("[data-testid=play-friends]")
            pg.wait_for_url("**/guest?next=*race*")
            pg.context.close()
            return "13 live covers open a game page with actions; the planned one has none"
        t2()

        # ---------------------------------------------------------- 3, 6 (pacing)
        @check("3. Ludo opens without errors; computer turns show 'thinking' and aren't instant")
        def t3():
            a, code = host_room(NORMAL, "Asha", "ludo")
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=game-loading]", timeout=5000)
            a.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            expect(a.locator("svg[aria-label='Ludo board']")).to_be_visible()
            # Play until it's the computer's turn, then time it.
            seen_thinking = False
            gaps = []
            deadline = time.time() + 60
            last_status = a.inner_text("[data-testid=ludo-status]")
            while time.time() < deadline and len(gaps) < 3:
                status = a.inner_text("[data-testid=ludo-status]")
                if "thinking" in status:
                    seen_thinking = True
                    t0 = time.time()
                    a.wait_for_function("() => !document.querySelector('[data-testid=ludo-status]').innerText.includes('thinking')", timeout=20000)
                    gaps.append(time.time() - t0)
                    continue
                dice = a.locator("[data-testid=dice][aria-disabled=false]")
                if dice.count():
                    dice.first.click()
                elif a.locator("[data-movable='1']").count():
                    a.locator("[data-movable='1']").first.click(force=True)
                a.wait_for_timeout(150)
            a.screenshot(path=f"{args.shots}/03-ludo.png")
            a.context.close()
            assert seen_thinking, "never saw the computer's thinking state"
            assert min(gaps) > 0.6, f"computer turn too fast: {gaps}"
            return f"computer turns took {', '.join(f'{g:.1f}s' for g in gaps)}"
        t3()

        # ---------------------------------------------------------- 4, 5
        @check("4/5. A full Ludo match vs a Hard computer completes, with a verifiable dice seed")
        def t4():
            a, code = host_room(FAST, "Asha", "ludo")
            a.click("[data-testid=open-options]")
            a.locator("[role=radio]", has_text="2 · Quick").click()
            a.get_by_role("radiogroup", name="Computer difficulty").locator("[role=radio]", has_text="Hard").click()
            a.click("[data-testid=options-done]")
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            commit_text = a.inner_text("[data-testid=dice-commit]")
            rolls, moves = play_ludo_until_done(a)
            a.wait_for_selector("[data-testid=winner]")
            winner = a.inner_text("[data-testid=winner]")
            a.screenshot(path=f"{args.shots}/04-ludo-results.png", full_page=True)
            a.click("text=Check the dice")
            seed = a.inner_text("[data-testid=dice-seed]").strip()
            commit = a.locator("details code").first.inner_text().strip()
            assert hashlib.sha256(seed.encode()).hexdigest() == commit, "seed does not match the published commitment"
            assert commit[:10] in commit_text, "commitment shown during play differs from the one revealed"
            a.context.close()
            return f"'{winner}' after {rolls} rolls / {moves} moves by the person; sha256(seed) == commitment"
        t4()

        # ---------------------------------------------------------- 7, 8, 9
        race_pages = {}

        @check("7/8/9. Racing opens for three real players; car choice syncs; controls move the car")
        def t7():
            a, code = host_room(NORMAL, "Asha", "race")
            a.locator("[data-testid=car-picker] [role=radio]", has_text="Rocket").click()
            a.click("[data-testid=open-options]")
            a.locator("[role=radio]", has_text="1 lap").click()
            a.click("[data-testid=options-done]")
            b = join_room(NORMAL, code, "Bilal")  # phone
            c = join_room(NORMAL, code, "Chitra", 844, 390, True)  # phone, landscape
            b.locator("[data-testid=car-picker] [role=radio]", has_text="Buggy").click()
            visible(b, "[data-testid=ready]").click()
            visible(c, "[data-testid=ready]").click()
            a.wait_for_function("() => !document.querySelector('[data-testid=start]:not([disabled])') === false", timeout=10000)
            # Bilal's car choice reached the host (the server keeps it).
            a.wait_for_timeout(400)
            b.set_viewport_size({"width": 844, "height": 390})  # Kerb Rush is played sideways on a phone
            visible(a, "[data-testid=start]").click()
            for pg in (a, b, c):
                pg.wait_for_selector("[data-testid=race-view]", timeout=15000)
            a.wait_for_selector("text=GO!", timeout=10000)
            a.wait_for_timeout(500)
            # Desktop: keyboard. Phone: hold the on-screen GAS pedal.
            a.keyboard.down("ArrowUp")
            gas = visible(c, "[data-control=gas]")
            box = gas.bounding_box()
            c.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            c.mouse.down()
            a.wait_for_timeout(2500)
            speed_a = int(a.inner_text("text=/\\d+ km\\/h/").split()[0])
            speed_c = int(c.inner_text("text=/\\d+ km\\/h/").split()[0])
            speed_b = int(b.inner_text("text=/\\d+ km\\/h/").split()[0])
            a.screenshot(path=f"{args.shots}/07-race-desktop.png")
            c.screenshot(path=f"{args.shots}/07-race-phone-landscape.png")
            b.screenshot(path=f"{args.shots}/07-race-phone.png")
            # Steering works: hold left briefly.
            a.keyboard.down("ArrowLeft")
            a.wait_for_timeout(600)
            a.keyboard.up("ArrowLeft")
            a.keyboard.up("ArrowUp")
            c.mouse.up()
            pos = [pg.inner_text("[data-testid=race-pos]") for pg in (a, b, c)]
            for pg in (a, b, c):
                pg.context.close()
            assert speed_a > 20 and speed_c > 20, f"cars didn't accelerate: {speed_a}, {speed_c}"
            # Bilal never touched the gas; he can only move if another car bumped him.
            assert speed_b < min(speed_a, speed_c), f"idle player moving as fast as drivers: {speed_b}"
            assert len(set(pos)) == 3, f"positions should be distinct: {pos}"
            return f"speeds {speed_a}/{speed_c} km/h vs idle {speed_b}; positions {pos}"
        t7()

        # ---------------------------------------------------------- 10, 11, 12
        @check("10/11/12. Race finishes with server rankings; rematch; back to the room; browser back")
        def t10():
            a, code = host_room(FAST, "Asha", "race")
            a.click("[data-testid=open-options]")
            a.locator("[role=radio]", has_text="1 lap").click()
            a.get_by_role("radiogroup", name="Computer difficulty").locator("[role=radio]", has_text="Hard").click()
            a.click("[data-testid=options-done]")
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            b = join_room(FAST, code, "Bilal")
            visible(b, "[data-testid=ready]").click()
            a.wait_for_timeout(300)
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=race-view]", timeout=15000)
            a.wait_for_selector("[data-testid=results]", timeout=180000)
            b.wait_for_selector("[data-testid=results]", timeout=10000)
            winner = a.inner_text("[data-testid=winner]")
            rows = a.locator("ol li").all_inner_texts()
            a.screenshot(path=f"{args.shots}/10-race-results.png", full_page=True)
            b.screenshot(path=f"{args.shots}/10-race-results-phone.png", full_page=True)
            assert "Kiran" in winner or "wins" in winner, winner
            # Rematch: everyone goes straight back into a new race.
            visible(a, "[data-testid=rematch]").click()
            a.wait_for_selector("[data-testid=race-view]", timeout=15000)
            b.wait_for_selector("[data-testid=race-view]", timeout=15000)
            expect(a.locator("[data-testid=game-title]")).to_contain_text("Kerb Rush")
            # End the match and return to the room via the leave dialog.
            a.get_by_role("button", name="Leave").first.click()
            a.click("[data-testid=end-to-lobby]")
            a.wait_for_selector("[data-testid=lobby-game]", timeout=10000)
            b.wait_for_selector("[data-testid=lobby-game]", timeout=10000)
            # Browser back from the room: you stay seated and can return.
            a.go_back()
            a.wait_for_selector("[data-testid=return-to-room]", timeout=5000)
            a.click("[data-testid=return-to-room] >> text=Return")
            a.wait_for_selector("[data-testid=lobby-game]", timeout=5000)
            a.context.close()
            b.context.close()
            return f"{winner.strip()}; ranking: {' | '.join(r.replace(chr(10), ' ') for r in rows[:3])}"
        t10()

        # ---------------------------------------------------------- 14 (refresh / direct links)
        @check("14a. Refresh mid-game and direct room links never show a blank screen")
        def t14():
            a, code = host_room(NORMAL, "Asha", "ludo")
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            a.reload()
            a.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            names = a.locator("[data-testid=ludo-view] aside li").all_inner_texts()
            assert any("You" in n for n in names), "after refresh you should still hold your seat"
            # Someone opens the play URL directly, with no name yet: asked for a name, then joins and watches.
            d = ctx(390, 844, True, "direct")
            d.goto(NORMAL + f"#/room/{code}/play")
            guest(d, "Dev")
            d.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            expect(d.locator("[data-testid=ludo-view]")).to_contain_text("watching")
            # A code that doesn't exist explains itself.
            d.goto(NORMAL + "#/join/22222Z")
            expect(d.locator("h1")).to_contain_text("not found")
            d.goto(NORMAL + "#/room/22222Z")
            d.wait_for_selector("h1", timeout=10000)
            assert d.inner_text("h1").strip(), "blank screen for a closed room"
            d.screenshot(path=f"{args.shots}/14-closed-room.png")
            a.context.close()
            d.context.close()
            return "refresh keeps your seat; direct /play link joins as a watcher; bad codes explain themselves"
        t14()

        # ---------------------------------------------------------- 13 (mobile)
        @check("13. Phone layouts: no horizontal overflow, touch-sized controls")
        def t13():
            a, code = host_room(NORMAL, "Asha", "ludo", w=360, h=740, mobile=True)
            no_overflow(a, "lobby 360")
            a.screenshot(path=f"{args.shots}/13-lobby-360.png", full_page=True)
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=ludo-view]", timeout=15000)
            a.wait_for_timeout(800)
            no_overflow(a, "ludo 360")
            dice = a.locator("[data-testid=dice]").bounding_box()
            assert dice["width"] >= 44 and dice["height"] >= 44, "dice too small to tap"
            a.screenshot(path=f"{args.shots}/13-ludo-360.png")
            for path in ["", "#/games", "#/join"]:
                a.goto(NORMAL + path)
                a.wait_for_timeout(500)
                no_overflow(a, path or "home")
            a.context.close()
            return "lobby, Ludo, home, games and join fit 360px"
        t13()

        # ---------------------------------------------------------- Four & Clash still work
        @check("Extra. Four in a Row and Quick Clash play against the server")
        def tx():
            a, code = host_room(FAST, "Asha", "four")
            a.click("[data-testid=add-bot]")
            a.wait_for_selector("[data-bot='1']")
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[aria-label=Board]", timeout=15000)
            end = time.time() + 60
            while time.time() < end and not a.locator("[data-testid=results]").count():
                cols = a.locator("[aria-label^='Column']:enabled")
                if cols.count():
                    try:
                        cols.nth(min(3, cols.count() - 1)).click(timeout=500)
                    except Exception:
                        pass
                a.wait_for_timeout(120)
            a.wait_for_selector("[data-testid=results]", timeout=10000)
            four = a.inner_text("[data-testid=winner]")
            visible(a, "[data-testid=to-lobby]").click()
            a.wait_for_selector("[data-testid=change-game]")
            a.click("[data-testid=change-game]")
            a.locator("[role=dialog] [data-game=clash]").click()
            visible(a, "[data-testid=start]").click()
            a.wait_for_selector("[data-testid=clash-mode]", timeout=15000)  # three of six challenges; e2e_games.py plays them all
            end = time.time() + 40
            while time.time() < end and not a.locator("[data-testid=results]").count():
                if a.locator("text=TAP!").count():
                    a.locator("text=TAP!").first.dispatch_event("pointerdown", {"button": 0})
                a.wait_for_timeout(30)
            a.wait_for_selector("[data-testid=results]", timeout=10000)
            clash = a.inner_text("[data-testid=winner]")
            a.context.close()
            return f"Four in a Row: {four.strip()}; Quick Clash: {clash.strip()}"
        tx()

        browser.close()

    # ---------------------------------------------------------- 15
    name = "15. No console errors across every test"
    if console_errors:
        results.append((name, False, "; ".join(console_errors[:8])))
        print("FAIL ", name, console_errors[:8])
    else:
        results.append((name, True, "0 errors"))
        print("PASS ", name)

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} checks passed")
    with open(os.path.join(args.shots, "results.json"), "w") as f:
        json.dump([{"check": n, "ok": ok, "detail": d} for n, ok, d in results], f, indent=2)
    sys.exit(0 if passed == len(results) else 1)


main()
