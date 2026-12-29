"""
Phase 4 acceptance: rooms and Game Party with REAL, separate browsers.

Five people, five browsers (own storage, own WebSocket) play Kerb Rush, Carrom
and Ludo in one party. Nobody is a computer player. One of them loses the
connection in the second game and comes back.

Run (server with TOLI_FAST=1 for quick timers):
  python3 tests/e2e_party.py [--fast URL] [--chrome PATH] [--only P1]
"""
import argparse, json, os, re, subprocess, time, traceback
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-party")
ap.add_argument("--only", default="")
args = ap.parse_args()
FAST = args.fast.rstrip("/") + "/"
HERE = os.path.dirname(os.path.abspath(__file__))
os.makedirs(args.shots, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_INTERNET_DISCONNECTED", "ERR_NAME_NOT_RESOLVED")
results, errors = [], []
TRACK = subprocess.check_output(
    ["npx", "tsx", "-e", "import {Race} from '@toli/shared'; console.log(JSON.stringify(Object.fromEntries(Race.TRACK_IDS.map(id=>[id,{pts:Race.TRACKS[id].pts,tan:Race.TRACKS[id].tan,hazards:Race.TRACKS[id].hazards,half:Race.TRACKS[id].half,maxSpeed:Race.PHYS.maxSpeed}]))))"],
    cwd=os.path.join(HERE, "..", "apps", "server"), text=True).strip()
DRIVER = open(os.path.join(HERE, "autodriver.js")).read()
POINTS = {4: [10, 7, 5, 2], 5: [10, 7, 5, 3, 1]}


def check(name):
    def wrap(fn):
        if args.only and args.only not in name.split(".")[0]:
            return fn
        t0 = time.time()
        try:
            detail = fn() or ""
            results.append((name, True))
            print(f"PASS  {name}  {detail} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append((name, False))
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:500]}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def person(label, w=390, h=844, low=False, driver=False, dark=False):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700, accept_downloads=True)
        c.grant_permissions(["clipboard-read", "clipboard-write"])
        c.add_init_script(f"try{{if({json.dumps(low)})localStorage.setItem('toli.lowData','1');if({json.dumps(dark)})localStorage.setItem('toli.theme','dark')}}catch(e){{}}")
        if driver:
            c.add_init_script(f"window.__track={TRACK};" + DRIVER)
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(f"[{label}] {m.text}"))
        pg.on("pageerror", lambda e: errors.append(f"[{label}] uncaught: {e}"))
        return pg

    def vis(pg, sel):
        return pg.locator(sel).locator("visible=true").first

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host_room(name, game="four", **kw):
        pg = person(name, **kw)
        pg.goto(FAST + f"#/create?game={game}")
        guest(pg, name)
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
        return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

    def join(code, name, **kw):
        pg = person(name, **kw)
        pg.goto(FAST + f"#/join/{code}")
        guest(pg, name)
        vis(pg, "[data-testid=ready]").wait_for(timeout=20000)
        return pg

    def no_overflow(pg, where):
        sw, iw = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
        assert sw <= iw + 1, f"sideways scroll on {where}: {sw} > {iw}"

    def close(*pgs):
        for pg in pgs:
            pg.context.close()

    def choose(pg, games, title=""):
        pg.click("[data-testid=lobby-party]")
        pg.wait_for_selector("[data-testid=party-editor]")
        for g in games:
            pg.locator(f"[aria-label='Games to add'] [data-game={g}]").click()
        if title:
            pg.fill("[data-testid=party-title]", title)
        vis(pg, "[data-testid=party-done]").click()
        pg.wait_for_selector("[data-testid=party-room]")

    def play(pages, until, timeout):
        """Everyone takes their own turns by pressing what their own screen offers."""
        end = time.time() + timeout
        while time.time() < end:
            if until():
                return
            for pg in pages:
                try:
                    pg.evaluate("""() => {
                      const on = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e : null; };
                      if (on('[data-testid=carrom-shoot]:not([disabled])')) return on('[data-testid=carrom-shoot]').click();
                      const t = on("[data-movable='1']");
                      if (t) return t.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                      const d = on('[data-testid=dice][aria-disabled=false]');
                      if (d) return d.click();
                      const tap = [...document.querySelectorAll('button')].find((b) => /TAP!/.test(b.innerText));
                      if (tap) return tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
                      const q = on('[data-option]:not([disabled])');
                      if (q) q.click();
                    }""")
                except Exception:
                    pass
            pages[0].wait_for_timeout(120)
        raise AssertionError("the game did not finish in time")

    @check("P1. Lobby: friends around the table, one Start button, one place for settings, votes only when the host asks")
    def p1():
        h, code = host_room("Asha", "race", w=1280, h=800)
        assert h.locator("[data-testid=start]").count() == 1, "exactly one Start button"
        assert h.locator("[data-testid=vote-panel], [data-testid=room-history]").count() == 0, "nothing shown before it's needed"
        expect(h.locator("[data-testid=start-hint]")).to_contain_text("Invite a friend")
        g = join(code, "Bilal")
        assert g.locator("[data-testid=ready]").count() == 1
        assert g.locator("[data-testid=change-game], [data-testid=add-bot], [data-testid=lobby-party]").count() == 0, "guests see no host buttons"
        h.click("[data-testid=open-options]")
        h.get_by_role("radio", name="1 lap").click()
        h.get_by_role("switch", name="Ask friends to vote").click()
        h.click("[data-testid=options-done]")
        g.click("[data-testid=open-options]")
        expect(g.get_by_role("radio", name="1 lap")).to_be_checked()
        assert g.get_by_role("radio", name="2 laps").is_disabled(), "guests can look, not change"
        g.click("[data-testid=options-done]")
        g.locator("[data-vote-game=quiz]").click()
        expect(h.locator("[data-testid=vote-panel]")).to_contain_text("Quiz Battle (1 vote)")
        h.click("[data-testid=pick-voted]")
        expect(g.locator("[data-testid=selected-game]")).to_have_text("Quiz Battle")
        for pg, w in ((g, 320), (g, 390), (g, 768)):
            pg.set_viewport_size({"width": w, "height": 844}); pg.wait_for_timeout(200); no_overflow(pg, f"lobby {w}")
        # A full table: 8 people and computers on the smallest phone.
        for _ in range(6):
            h.click("[data-testid=add-bot]"); h.wait_for_timeout(120)
        g.wait_for_function("document.querySelectorAll('[data-player]').length === 8")
        g.set_viewport_size({"width": 320, "height": 640}); g.wait_for_timeout(300); no_overflow(g, "full lobby 320")
        g.screenshot(path=f"{args.shots}/p1-full-320.png", full_page=True)
        h.screenshot(path=f"{args.shots}/p1-full.png", full_page=True)
        assert h.locator("[data-testid=add-bot]").count() == 0, "no empty chair when full"
        close(h, g)
        return "1 Start, settings in Room options, vote opened by the host, 8 at the table on 320 px"

    @check("P2. Warming up: someone in a solo game is brought to the match when the host starts")
    def p2():
        h, code = host_room("Asha", "four", w=1280, h=800)
        g = join(code, "Bilal")
        vis(g, "[data-testid=ready]").click()
        g.click("[data-testid=warm-up]")
        g.wait_for_selector("[data-testid=arcade]")
        g.goto(FAST + "#/arcade/memory")
        g.wait_for_selector("[data-testid=memory-board]", timeout=15000)
        expect(h.locator("[data-testid=start]")).to_be_enabled(timeout=10000)
        h.click("[data-testid=start]")
        g.wait_for_url(f"**/room/{code}/play", timeout=15000)
        expect(g.locator("[data-testid=game-title]")).to_have_text("Four in a Row")
        close(h, g)
        return "from Memory Match straight into Four in a Row"

    @check("P3. FIVE browsers finish Kerb Rush, Carrom and Ludo in one party; one drops out and returns; the table adds up")
    def p3():
        h, code = host_room("Asha", "race", w=1024, h=720, low=True, driver=True)
        names = ["Bilal", "Chitra", "Dev", "Esha"]
        pages = [h] + [join(code, n, low=True, driver=True) for n in names]
        choose(h, ["race", "carrom", "ludo"], "Friday finals")
        h.click("[data-testid=open-options]")
        h.get_by_role("radio", name="1 lap").click()
        h.get_by_role("radio", name="2 · Quick").click()
        h.click("[data-testid=options-done]")
        rests = h.locator("[data-testid=playlist] [data-rest]").evaluate_all("es => es.map(e => Number(e.dataset.rest))")
        assert rests == [0, 1, 1], rests
        expect(pages[1].locator("[data-testid=playlist] [data-item]")).to_have_count(3)
        expect(pages[1].locator("[data-testid=playlist] [data-item=ludo]")).to_contain_text("Counts double")
        for pg in pages[1:]:
            vis(pg, "[data-testid=ready]").click()
        expect(h.locator("[data-testid=start-party]")).to_be_enabled(timeout=15000)
        h.click("[data-testid=start-party]")
        rested = []
        for i, game in enumerate(["race", "carrom", "ludo"]):
            for pg in pages:
                pg.wait_for_selector(f"[data-testid={game}-view]", timeout=30000)
            out = [n for n, pg in zip(["Asha"] + names, pages) if pg.locator("[data-testid=resting-note]").count()]
            assert len(out) == (0 if i == 0 else 1), (game, out)
            rested += out
            pages[1].screenshot(path=f"{args.shots}/p3-{i + 1}-{game}.png")
            if i == 1:  # someone who is playing loses the network, then comes back to the same seat
                k = next(k for k in (2, 3, 4) if (["Asha"] + names)[k] not in out)
                pages[k].context.set_offline(True)
                h.wait_for_function("(n) => window.__room.players.find((p) => p.name === n).connection !== 'online'", arg=(["Asha"] + names)[k], timeout=30000)
                pages[k].wait_for_timeout(1500)
                pages[k].context.set_offline(False)
                h.wait_for_function("(n) => window.__room.players.find((p) => p.name === n).connection === 'online'", arg=(["Asha"] + names)[k], timeout=40000)
                pages[k].wait_for_selector("[data-testid=carrom-view]", timeout=20000)
                dropped = (["Asha"] + names)[k]
            play(pages, lambda: h.locator("[data-testid=party-between], [data-testid=party-finale]").count() > 0, 330)
            if i == 0:
                fin = h.evaluate("window.__room.party.rounds[0].placings.length")
                laps = h.evaluate("window.__room.lastResult.placings.filter((p) => !p.detail.startsWith('DNF')).length")
                assert fin == 5 and laps >= 1, (fin, laps)
            if i < 2:
                h.wait_for_timeout(2200)
                order = h.locator("[data-testid=party-standings] [data-standing]").evaluate_all("es => es.map(e => e.dataset.standing)")
                assert len(order) == 5, order
                for nm, pg in (("host", h), ("phone", pages[1])):
                    no_overflow(pg, "between games")
                    pg.screenshot(path=f"{args.shots}/p3-between-{i + 1}-{nm}.png", full_page=True)
                h.click("[data-testid=next-party]")
        assert len(set(rested)) == 2, f"a different friend rests each time: {rested}"
        for pg in pages:
            pg.wait_for_selector("[data-testid=party-finale]", timeout=30000)
        party = h.evaluate("window.__room.party")
        # Work the whole table out again from the places alone.
        want = {}
        for pid, who in party["people"].items():
            pts, played, rest = 0, [], []
            for r in party["rounds"]:
                w = r.get("weight", 1)
                pl = next((x for x in r["placings"] if x["playerId"] == pid), None)
                if pl:
                    base = POINTS[len(r["placings"])][pl["place"] - 1]
                    played.append(base); pts += base * w
                else:
                    rest.append(w)
            pts += sum(int(sum(played) / len(played) * w + 0.5) for w in rest)
            want[who["name"]] = pts
        assert [r.get("weight") for r in party["rounds"]] == [1, 1, 2]
        for pg in pages:
            shown = pg.locator("[data-testid=final-table] tbody tr").evaluate_all("es => es.map(e => [e.dataset.playerRow, parseInt(e.lastElementChild.innerText)])")
            assert dict(shown) == want, (shown, want)
        h.wait_for_selector("[data-testid=result-picture]", timeout=15000)
        h.wait_for_timeout(2500)
        for nm, pg in (("host", h), ("phone", pages[1])):
            no_overflow(pg, "final screen")
            pg.screenshot(path=f"{args.shots}/p3-finale-{nm}.png", full_page=True)
        with h.expect_download(timeout=15000) as d:
            h.click("[data-testid=share-picture]")
        d.value.save_as(f"{args.shots}/p3-result-picture.png")
        # A new hand for the same five, seen before it starts.
        h.click("[data-testid=deal-new-hand]")
        hand = h.get_attribute("[data-testid=new-hand]", "data-hand").split(",")
        assert len(set(hand)) == 3, hand
        h.click("[data-testid=play-new-hand]")
        for pg in pages:
            pg.wait_for_selector("[data-testid=game-title]", timeout=30000)
        assert h.evaluate("window.__room.party.queue") == hand
        close(*pages)
        return f"rested: {rested}; {dropped} dropped and came back; table {want}; next hand {hand}"

    @check("P4. No console errors in any browser")
    def p4():
        assert not errors, errors[:5]

    browser.close()

ok = sum(1 for _, g in results if g)
print(f"\n{ok}/{len(results)} checks passed")
raise SystemExit(0 if ok == len(results) else 1)
