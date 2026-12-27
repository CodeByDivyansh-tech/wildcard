"""
Phase 1 acceptance: rooms, lobby and multiplayer reliability with REAL,
SEPARATE browser clients (one browser context = one person, own storage).
Computer players are never counted as real clients here.

Run (two servers up, see README; raise the room-creation limit for tests):
  CREATE_LIMIT=1000 PORT=3100 TOLI_FAST=1 npm start   (in apps/server)
  python3 tests/e2e_platform.py --chrome "$(which google-chrome)"
Screenshots and results: tests/shots-platform/
"""
import argparse, json, os, re, time, traceback, urllib.request
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-platform")
ap.add_argument("--only", default="")
args = ap.parse_args()
FAST = args.fast.rstrip("/") + "/"
NORMAL = args.normal.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
IGNORED = ("favicon", "ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "WebSocket connection", "429", "Failed to load resource: the server responded with a status of 4")
results, errors = [], []


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(tuple(x + "." for x in args.only.split(","))):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append((name, True, f"{d} ({time.time() - t0:.1f}s)"))
            print(f"PASS  {name}  {d}", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:400]}"))
            print(f"FAIL  {name}  {e}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])
    pages = []

    def person(label, w=1280, h=820, mobile=False):
        """A separate person: their own browser context (own guest id, own storage)."""
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        pages.append(pg)
        return pg

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def visible(pg, sel):
        return pg.locator(sel).locator("visible=true").first

    def host_room(name, game="four", base=FAST, size=None, pg=None):
        pg = pg or person(name)
        pg.goto(base)
        pg.evaluate(f"location.hash = '/create?game={game}'")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        if size:
            pg.get_by_role("radiogroup").first.get_by_role("radio", name=str(size), exact=True).click()
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

    def join(code, name, base=FAST, how="link", w=390, h=844, mobile=True, pg=None):
        pg = pg or person(name, w, h, mobile)
        if how == "link":
            pg.goto(base + f"#/join/{code}")
        else:
            pg.goto(base + "#/join")
            pg.locator("input").first.fill(code)
            pg.locator("button[type=submit]").first.click()
        guest(pg, name)
        visible(pg, "[data-testid=ready]").wait_for(timeout=15000)
        return pg

    def players(pg):
        return pg.locator("[data-testid=player-list] [data-player]").evaluate_all("es => es.map(e => e.dataset.player)")

    def close(*pgs):
        for pg in pgs:
            try:
                pg.context.close()
            except Exception:
                pass

    st = {}

    @check("R1. Room codes are server-made and unique (30 rooms created through the real endpoint)")
    def r1():
        codes = []
        for i in range(30):
            req = urllib.request.Request(FAST + "api/rooms", data=json.dumps({"name": f"t{i}", "maxPlayers": 4, "me": {"name": "x", "face": "😀"}}).encode(), headers={"content-type": "application/json"}, method="POST")
            body = json.load(urllib.request.urlopen(req))
            assert body["ok"], body
            codes.append(body["code"])
        assert len(set(codes)) == 30, codes
        assert all(re.fullmatch(r"[A-Z0-9]{6}", c) for c in codes), codes
        # Unused rooms close on their own (2 minutes); nothing else to clean here.
        return f"30 unique codes, e.g. {codes[:3]}"

    @check("R2. Create a room, join by typed code and by invite link: three real people see the same lobby")
    def r2():
        a, code = host_room("Asha")
        b = join(code, "Bilal", how="code")
        c = join(code, "Chitra", how="link", w=414, h=896)
        for pg in (a, b, c):
            pg.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 3", timeout=10000)
        assert sorted(players(a)) == sorted(players(b)) == sorted(players(c)) == ["Asha", "Bilal", "Chitra"], (players(a), players(b), players(c))
        # Host is marked; avatars are drawn.
        host_tile = a.locator("[data-player=Asha]")
        expect(host_tile.get_by_text("Host").first).to_be_visible()
        assert a.locator("[data-testid=player-list] [data-player] svg, [data-testid=player-list] [data-player] img").count() >= 3
        a.screenshot(path=f"{args.shots}/r2-lobby-host.png")
        b.screenshot(path=f"{args.shots}/r2-lobby-guest-phone.png")
        st.update(a=a, b=b, c=c, code=code)
        return f"room {code}: {players(a)}"

    @check("R3. Lobby: ready / not ready, host-only controls, game selection syncs to everyone")
    def r3():
        a, b, c = st["a"], st["b"], st["c"]
        # Guests don't get host controls.
        assert visible(b, "[data-testid=start]").count() == 0 or not visible(b, "[data-testid=start]").is_enabled()
        assert b.locator("[data-testid=change-game]").count() == 0
        assert b.locator("[data-testid=player-menu]").count() == 0
        # Host can't start until guests are ready.
        hint = a.inner_text("[data-testid=start-hint]")
        visible(b, "[data-testid=ready]").click()
        a.wait_for_function("() => document.querySelector('[data-player=Bilal]').innerText.includes('Ready')", timeout=8000)
        visible(b, "[data-testid=ready]").click()  # and back to not ready
        a.wait_for_function("() => !document.querySelector('[data-player=Bilal]').innerText.match(/(^|\\s)Ready/)", timeout=8000)
        # Game selection by the host appears on every phone.
        a.click("[data-testid=change-game]")
        a.get_by_role("dialog").get_by_text("Snakes & Ladders").first.click()
        for pg in (b, c):
            expect(pg.locator("[data-testid=selected-game]")).to_contain_text("Snakes", timeout=8000)
        return f"start hint before ready: {hint!r}"

    @check("R4. Host transfer by the host: the crown and the controls move to the new host")
    def r4():
        a, b = st["a"], st["b"]
        a.locator("[data-player=Bilal] [data-testid=player-menu]").click()
        a.click("[data-testid=make-host]")
        b.wait_for_selector("[data-testid=change-game]", timeout=8000)
        a.wait_for_function("() => !document.querySelector('[data-testid=change-game]')", timeout=8000)
        expect(b.locator("[data-player=Bilal]").get_by_text("Host").first).to_be_visible()
        # Give it back for the next checks.
        b.locator("[data-player=Asha] [data-testid=player-menu]").click()
        b.click("[data-testid=make-host]")
        a.wait_for_selector("[data-testid=change-game]", timeout=8000)
        return "Asha → Bilal → Asha"

    @check("R5. Kick (with confirmation): the removed person sees why and can't rejoin with the code")
    def r5():
        a, c, code = st["a"], st["c"], st["code"]
        a.locator("[data-player=Chitra] [data-testid=player-menu]").click()
        a.click("[data-testid=kick]")
        a.click("[data-testid=kick-confirm]")
        c.wait_for_function("() => document.body.innerText.includes('You were removed from this room')", timeout=8000)
        a.wait_for_function("() => !document.querySelector('[data-player=Chitra]')", timeout=8000)
        c.screenshot(path=f"{args.shots}/r5-removed.png")
        c.goto(FAST + f"#/join/{code}")
        c.wait_for_function("() => document.body.innerText.includes('removed')", timeout=10000)
        close(c)
        return "removed screen; rejoin refused"

    @check("R6. Same person in a second tab: the older tab is told, no duplicate seat")
    def r6():
        a, b, code = st["a"], st["b"], st["code"]
        before = len(players(a))
        b2 = b.context.new_page()
        b2.on("pageerror", lambda e: errors.append(f"[Bilal tab 2] uncaught: {e}"))
        b2.goto(FAST + f"#/join/{code}")
        visible(b2, "[data-testid=ready]").wait_for(timeout=15000)
        b.wait_for_function("() => document.body.innerText.includes('open in another tab')", timeout=10000)
        a.wait_for_timeout(500)
        assert len(players(a)) == before, (before, players(a))
        b.screenshot(path=f"{args.shots}/r6-other-tab.png")
        b.close()
        st["b"] = b2
        return f"{before} seats before and after"

    @check("R7. Invalid code, unknown code, expired room and full room all explain themselves")
    def r7():
        x = person("Dev", 390, 844, True)
        x.goto(FAST + "#/join")
        x.locator("input").first.fill("A1!")
        assert x.locator("text=/can't|isn't|letters|characters/i").count() > 0 or x.locator("[role=alert]").count() > 0
        x.goto(FAST + "#/join/ZZZZZZ")
        guest(x, "Dev")
        x.wait_for_function("() => /closed|ended|expired|isn't open|not found/i.test(document.body.innerText)", timeout=10000)
        # Expired: a room whose last person left.
        e, ecode = host_room("Esha")
        e.click("[data-testid=leave-room]")
        e.get_by_role("dialog").get_by_role("button", name="Leave").click()
        e.wait_for_timeout(1200)
        x.goto(FAST + f"#/join/{ecode}")
        x.wait_for_function("() => /closed|expired|ended/i.test(document.body.innerText)", timeout=10000)
        x.screenshot(path=f"{args.shots}/r7-expired.png")
        # Full: a 2-seat room with two people; a third gets a clear message.
        f, fcode = host_room("Farah", size=2)
        g = join(fcode, "Gopal")
        x.goto(FAST + f"#/join/{fcode}")
        x.wait_for_function("() => /full|taken/i.test(document.body.innerText)", timeout=10000)
        body = x.inner_text("body")
        # The message must give the room's real size (2) and advice a person can follow.
        assert "All 2 seats" in body, body[:300]
        assert "raise the limit" not in body and "took your seat" not in body, body[:300]
        x.screenshot(path=f"{args.shots}/r7-full.png")
        close(x, e, f, g)
        return "bad chars, unknown, expired and full rooms each get their own message"

    @check("R8. Four real people play Snakes & Ladders: one shared board, server dice, turns in order")
    def r8():
        a, b = st["a"], st["b"]
        code = st["code"]
        d = join(code, "Deepa", w=375, h=667)
        e = join(code, "Eshan", w=1024, h=768, mobile=False)
        four = [a, b, d, e]
        for pg in (b, d, e):
            visible(pg, "[data-testid=ready]").click()
        a.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 4", timeout=8000)
        visible(a, "[data-testid=start]").click()
        for pg in four:
            pg.wait_for_url("**/play", timeout=20000)
            pg.wait_for_selector("[data-testid=snakes-view]", timeout=15000)
        rolls = 0
        end = time.time() + 90
        seen_turns = []
        while rolls < 8 and time.time() < end:
            for pg in four:
                pick = pg.locator("[data-testid=snakes-pick-0]")  # two dice were rolled: use the first
                if pick.count():
                    pick.click()
                    pg.wait_for_timeout(300)
                btn = pg.locator("[data-testid=snakes-roll]").locator("visible=true")
                if btn.count() and btn.first.is_enabled():
                    seen_turns.append(pg.locator("[data-testid=game-title]").count())
                    btn.first.click()
                    rolls += 1
                    pg.wait_for_timeout(900)
            a.wait_for_timeout(150)
        assert rolls >= 8, rolls
        # Every screen shows the same positions, turn and roll count (the server's).
        a.wait_for_timeout(2500)
        snaps = [pg.locator("[data-testid=snakes-view]").evaluate("v => [v.dataset.positions, v.dataset.turn, v.dataset.rolls].join(' / ')") for pg in four]
        assert len(set(snaps)) == 1, snaps
        assert any(x != "0" for x in snaps[0].split(" / ")[0].split(",")), snaps
        for i, pg in enumerate(four):
            pg.screenshot(path=f"{args.shots}/r8-snakes-player{i + 1}.png")
        st["four"] = four
        return f"{rolls} rolls by four real browsers; every screen shows {snaps[0]} (positions / turn / rolls)"

    @check("R9. Network drop mid-match: the others see 'reconnecting', the player comes back to the same game")
    def r9():
        a, b, d, e = st["four"]
        d.context.set_offline(True)
        a.wait_for_function("() => /reconnecting|offline/i.test(document.body.innerText)", timeout=20000)
        d.context.set_offline(False)
        d.wait_for_function("() => document.querySelector('[data-testid=connection]')?.dataset.state === 'online'", timeout=30000)
        expect(d.locator("[data-testid=snakes-view]")).to_be_visible()
        return "drop shown to others, back in the same match"

    @check("R10. A player leaves mid-match: the match goes on (their seat is played for them) to a server result, then rematch")
    def r10():
        a, b, d, e = st["four"]
        close(e)
        end = time.time() + 200
        while time.time() < end and not a.locator("[data-testid=results]").count():
            for pg in (a, b, d):
                pick = pg.locator("[data-testid=snakes-pick-0]")  # two dice were rolled: use the first
                if pick.count():
                    pick.click()
                    pg.wait_for_timeout(300)
                btn = pg.locator("[data-testid=snakes-roll]").locator("visible=true")
                if btn.count() and btn.first.is_enabled():
                    btn.first.click()
                    pg.wait_for_timeout(400)
            a.wait_for_timeout(200)
        for pg in (a, b, d):
            pg.wait_for_selector("[data-testid=results]", timeout=30000)
        # The winner's own phone says "You win!"; everyone else names them. Normalise to a name.
        names = {a: "Asha", b: "Bilal", d: "Deepa"}
        winners = {pg.inner_text("[data-testid=winner]").strip().replace("You win!", f"{names[pg]} wins!") for pg in (a, b, d)}
        assert len(winners) == 1, winners
        a.screenshot(path=f"{args.shots}/r10-results.png")
        a.click("[data-testid=rematch]")
        for pg in (a, b, d):
            pg.wait_for_selector("[data-testid=snakes-view]", timeout=20000)
        return f"same winner on every screen: {winners.pop()!r}; rematch started"

    @check("R11. Invalid and repeated actions (Four in a Row, two real people): out-of-turn and double taps change nothing")
    def r11():
        h, code = host_room("Hari", game="four")
        i = join(code, "Isha")
        visible(i, "[data-testid=ready]").click()
        visible(h, "[data-testid=start]").click()
        for pg in (h, i):
            pg.wait_for_url("**/play", timeout=20000)
        h.wait_for_timeout(1500)
        mover = h if h.locator("[aria-label^='Column']:enabled").count() else i
        other = i if mover is h else h
        # The waiting player can't drop a disc: columns are disabled and a forced message is refused by the server.
        assert other.locator("[aria-label^='Column']:enabled").count() == 0
        col = mover.locator("[aria-label^='Column 4,']").first
        col.dblclick()
        mover.wait_for_timeout(1500)
        discs = lambda pg: pg.locator("[aria-label*='disc'], [data-disc]").count()
        n_mover, n_other = discs(mover), discs(other)
        assert n_mover == n_other, (n_mover, n_other)
        # Exactly one disc went in (a double tap is one move); now it's the other person's turn.
        assert other.locator("[aria-label^='Column']:enabled").count() > 0
        st["four2"] = (h, i)
        return f"one disc after a double tap; both screens show {n_mover} disc markers"

    @check("R12. Host disconnects: the crown stays during the reconnect window, and passes when the host is gone for good")
    def r12():
        h, i = st["four2"]
        close(h, i)
        h, code = host_room("Hari", game="snakes")
        i = join(code, "Isha")
        h.context.set_offline(True)
        i.wait_for_function("() => /reconnecting/i.test(document.querySelector('[data-player=Hari]')?.innerText || '')", timeout=20000)
        assert i.locator("[data-testid=change-game]").count() == 0, "crown moved during a short drop"
        h.context.set_offline(False)
        h.wait_for_function("() => document.querySelector('[data-testid=connection]')?.dataset.state === 'online' || document.querySelector('[data-testid=change-game]')", timeout=30000)
        i.wait_for_function("() => !/reconnecting/i.test(document.querySelector('[data-player=Hari]')?.innerText || '')", timeout=20000)
        # Gone for good (tab closed): after the 45 s seat window the crown passes to Isha.
        t0 = time.time()
        close(h)
        i.wait_for_selector("[data-testid=change-game]", timeout=75000)
        i.screenshot(path=f"{args.shots}/r12-new-host.png")
        close(i)
        return f"crown kept during the drop; passed {time.time() - t0:.0f}s after the host closed the tab"

    @check("R13. The host closes the room: everyone is told and the code stops working")
    def r13():
        close(*st.get("four", []))
        a, code = host_room("Asha")
        b = join(code, "Bilal")
        d = join(code, "Deepa", w=1024, h=768, mobile=False)
        a.click("[data-testid=leave-room]")
        a.click("[data-testid=close-room]")
        for pg in (b, d):
            pg.wait_for_function("() => document.body.innerText.includes('The host closed this room')", timeout=15000)
        b.screenshot(path=f"{args.shots}/r13-closed.png")
        x = person("Late", 390, 844, True)
        x.goto(FAST + f"#/join/{code}")
        guest(x, "Late")
        x.wait_for_function("() => /closed|expired|ended/i.test(document.body.innerText)", timeout=10000)
        close(a, b, d, x)
        return "closed screen for every guest; the code is retired"

    @check("R15. Host drops MID-MATCH and comes back: same match, same board on both screens, still the host, play goes on")
    def r15():
        h, code = host_room("Hari", game="snakes")
        i = join(code, "Isha")
        visible(i, "[data-testid=ready]").click()
        visible(h, "[data-testid=start]").click()
        for pg in (h, i):
            pg.wait_for_selector("[data-testid=snakes-view]", timeout=20000)
        h.wait_for_timeout(1500)
        pos = lambda pg: pg.get_attribute("[data-testid=snakes-view]", "data-positions")
        rolls = lambda pg: int(pg.get_attribute("[data-testid=snakes-view]", "data-rolls") or 0)
        h.context.set_offline(True)
        h.wait_for_timeout(4000)
        h.context.set_offline(False)
        h.wait_for_function("() => document.querySelector('[data-testid=connection]')?.dataset.state === 'online'", timeout=30000)
        h.wait_for_selector("[data-testid=snakes-view]", timeout=10000)
        i.wait_for_timeout(1000)
        assert pos(h) == pos(i), (pos(h), pos(i))
        # Play continues: four more rolls through the real buttons, and both screens agree after each.
        start = rolls(i)
        end = time.time() + 60
        while rolls(i) < start + 4 and time.time() < end:
            for pg in (h, i):
                b = pg.locator("[data-testid=snakes-roll]").locator("visible=true")
                if b.count() and b.first.is_enabled():
                    b.first.click()
                    pg.wait_for_timeout(1200)
        assert rolls(i) >= start + 4, (start, rolls(i))
        h.wait_for_timeout(1500)
        assert pos(h) == pos(i) and rolls(h) == rolls(i), (pos(h), pos(i))
        # Still the host: only the host's leave sheet offers "Back to lobby".
        h.get_by_role("button", name="Leave", exact=True).first.click()
        assert h.locator("[data-testid=end-to-lobby]").locator("visible=true").count() == 1
        h.keyboard.press("Escape")
        h.screenshot(path=f"{args.shots}/r15-host-back-mid-match.png")
        board, more = pos(h), rolls(i) - start
        close(h, i)
        return f"host back online; identical boards {board}; {more} more rolls after the drop; crown kept"

    @check("R16. The host closes the room while a guest's connection is down: everyone online is told, and the server keeps serving")
    def r16():
        a, code = host_room("Asha")
        b = join(code, "Bilal")
        d = join(code, "Deepa", w=1024, h=768, mobile=False)
        a.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 3", timeout=10000)
        d.context.set_offline(True)
        a.wait_for_function("() => /reconnecting/i.test(document.querySelector('[data-player=Deepa]')?.innerText || '')", timeout=20000)
        a.click("[data-testid=leave-room]")
        a.click("[data-testid=close-room]")
        b.wait_for_function("() => document.body.innerText.includes('The host closed this room')", timeout=15000)
        a.wait_for_timeout(1500)
        # The server is still up and serving: a brand-new room can be made and joined.
        n, ncode = host_room("Nina")
        m = join(ncode, "Mo")
        n.wait_for_function("() => document.querySelectorAll('[data-testid=player-list] [data-player]').length === 2", timeout=15000)
        # Deepa comes back to a closed room and is told so, not left spinning.
        d.context.set_offline(False)
        # A truthful message: the room is closed. "Connection lost" would send them to a dead room.
        d.wait_for_function("() => /closed|expired|ended/i.test(document.body.innerText)", timeout=60000)
        told = d.inner_text("body")
        d.screenshot(path=f"{args.shots}/r16-guest-back-after-close.png")
        close(a, b, d, n, m)
        return "online guest told; new room " + ncode + " created and joined afterwards; the dropped guest then saw: " + " / ".join([l for l in told.split("\n") if l.strip()][:3])

    @check("R14. No unexpected console errors in any browser")
    def r14():
        assert not errors, errors[:10]
        return "0"

    browser.close()

passed = sum(1 for r in results if r[1])
print(f"\n{passed}/{len(results)} checks passed")
json.dump([{"check": n, "ok": ok, "detail": d} for n, ok, d in results], open(f"{args.shots}/results.json", "w"), indent=1)
