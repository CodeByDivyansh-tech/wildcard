"""
Every round different, and harder: levels in the solo games, what a room gets
the second and third time, all ten Quick Clash challenges, and the new screens
of Quiz Battle and Imposter.

Run: python3 tests/e2e_levels.py [--fast URL] [--normal URL] [--chrome PATH] [--shots DIR]
"""
import argparse, json, os, re, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-levels")
args = ap.parse_args()
FAST, NORMAL = args.fast.rstrip("/") + "/", args.normal.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
results, errors = [], []


def check(name):
    def wrap(fn):
        t0 = time.time()
        try:
            d = fn() or ""
            results.append(True)
            print(f"PASS  {name}  {d} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append(False)
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:500]}", flush=True)
            traceback.print_exc()
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person(w=390, h=844, levels=None, calm=False):
        phone = w < 900
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=phone, has_touch=phone, reduced_motion="reduce" if calm else "no-preference")
        if levels:
            c.add_init_script(f"try{{if(!localStorage.getItem('wildcard.arcade.v1'))localStorage.setItem('wildcard.arcade.v1',{json.dumps(json.dumps({'favourites': [], 'recent': [], 'best': {}, 'progress': {}, 'levels': levels}))})}}catch(e){{}}")
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and errors.append(m.text))
        pg.on("pageerror", lambda e: errors.append(str(e)))
        return pg

    vis = lambda pg, s: pg.locator(s).locator("visible=true").first

    def quick(game, base=FAST, **kw):
        pg = person(**kw)
        pg.goto(base + f"#/quick/{game}?level=medium")
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        return pg

    def room(game, bots, base=FAST, **kw):
        pg = person(**kw)
        pg.goto(base + f"#/create?game={game}")
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
        for _ in range(bots):
            vis(pg, "[data-testid=add-bot]").click()
            pg.wait_for_timeout(150)
        vis(pg, "[data-testid=start]").click()
        return pg

    def fits(pg, where):
        a = pg.evaluate("() => { const s = document.querySelector('[data-testid=game-stage]'); return [s.scrollHeight - s.clientHeight, document.documentElement.scrollWidth - innerWidth] }")
        assert a[0] <= 1 and a[1] <= 0, (where, a)

    def again(pg):
        pg.wait_for_selector("[data-testid=results]", timeout=90000)
        vis(pg, "[data-testid=rematch]").click()
        pg.wait_for_selector("[data-testid=results]", state="detached", timeout=20000)

    # What a careful player does, from what the page shows.
    PLAY = """async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), rack = [];
      for (let k = 0; k < 90; k++) {
        if (document.querySelector('[data-testid=tiles-over]')) break;
        const free = [...document.querySelectorAll("[data-free='1']")]; if (!free.length) break;
        const n = (e) => e.getAttribute('aria-label'), open = (x) => free.filter((e) => n(e) === x).length, have = (x) => rack.filter((y) => y === x).length;
        const worth = (e) => (have(n(e)) + open(n(e)) >= 3 ? 20 : 0) + have(n(e)) * 6 + open(n(e)) * 2 - (rack.length > 4 && !have(n(e)) ? 12 : 0) + Math.random() * 5;
        const best = free.map((e) => [worth(e), e]).sort((a, b) => b[0] - a[0])[0][1], x = n(best); best.click(); rack.push(x);
        if (have(x) === 3) for (let i = rack.length - 1; i >= 0; i--) if (rack[i] === x) rack.splice(i, 1);
        await wait(12);
      }
      const over = document.querySelector('[data-testid=tiles-over]'); return over ? over.innerText : 'not over'; }"""

    @check("1. Tile Trio: clearing level 1 opens level 2, which has another shape; level 3 stays locked")
    def _():
        pg = person()
        pg.goto(FAST + "#/arcade/tiles")
        pg.wait_for_selector("[data-tile]")
        assert pg.locator("[data-tile]").count() == 36
        tries, end = 0, time.time() + 150
        while time.time() < end:
            tries += 1
            if "clear!" in pg.evaluate(PLAY):
                break
            pg.click("[data-testid=tiles-again]")
            pg.wait_for_timeout(120)
        assert "Two Towers" in pg.inner_text("[data-testid=tiles-next]")
        pg.screenshot(path=f"{args.shots}/tiles-1-clear.png")
        pg.click("[data-testid=tiles-next]")
        pg.wait_for_timeout(300)
        assert pg.locator("[data-tile]").count() == 48 and "Level 2" in pg.inner_text("[data-testid=level-button]")
        pg.click("[data-testid=level-button]")
        assert pg.locator("[data-level='2']").is_enabled() and pg.locator("[data-level='3']").is_disabled()
        pg.locator("[data-level='1']").click()
        pg.wait_for_timeout(300)
        assert pg.locator("[data-tile]").count() == 36
        pg.reload()
        pg.wait_for_selector("[data-tile]")
        assert pg.locator("[data-tile]").count() == 36, "the chosen level wasn't remembered"
        pg.context.close()
        return f"cleared on try {tries}"

    @check("2. Tile Trio: all ten boards fit a small phone, and hidden faces show once they are free")
    def _():
        hidden = 0
        for lv in range(1, 11):
            pg = person(360, 640, {"tiles": {"at": lv, "open": lv}})
            pg.goto(FAST + "#/arcade/tiles")
            pg.wait_for_selector("[data-tile]")
            fits(pg, lv)
            out = pg.evaluate("() => { const t = document.querySelector('[data-tile]').parentElement.getBoundingClientRect(); return [...document.querySelectorAll('[data-tile]')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < t.left - 1 || r.right > t.right + 1 || r.top < t.top - 3 || r.bottom > t.bottom + 1 }).length }")
            assert not out, (lv, out)
            secret = pg.locator("[aria-label='Covered tile, face hidden']").count()
            hidden += secret
            assert (secret > 0) == (lv >= 4), (lv, secret)
            assert pg.locator("[data-free='1'][aria-label*=hidden]").count() == 0
            pg.context.close()
        return f"{hidden} hidden faces on levels 4 to 10"

    @check("3. Memory Match: two closed cards change places after the misses it says, and a game can be lost")
    def _():
        pg = person(levels={"memory": {"at": 4, "open": 4}})
        pg.goto(FAST + "#/arcade/memory")
        pg.wait_for_selector("[data-card-index]")
        assert pg.locator("[data-card-index]").count() == 24
        face, misses, swaps = {}, 0, 0
        open_now = lambda: [int(x.get_attribute("data-card-index")) for x in pg.locator("[data-card-index][data-face]:enabled").all()]
        for turn in range(40):
            if pg.locator("[data-testid=memory-lost], [data-testid=memory-done]").count():
                break
            shut = [i for i in range(24) if pg.locator(f"[data-card-index='{i}']").is_enabled()]
            a = shut[turn % len(shut)]
            pg.locator(f"[data-card-index='{a}']").click()
            fa = pg.get_attribute(f"[data-card-index='{a}']", "data-face")
            # Miss on purpose: a card known to be different, or any other.
            rest = [i for i in shut if i != a]
            b = next((i for i in rest if i in face and face[i] != fa), rest[-1])
            pg.locator(f"[data-card-index='{b}']").click()
            fb = pg.get_attribute(f"[data-card-index='{b}']", "data-face")
            face[a], face[b] = fa, fb
            if fa != fb:
                misses += 1
                sw = pg.get_attribute("[data-testid=memory-board]", "data-swap")
                assert bool(sw) == (misses % 4 == 0), (misses, sw)
                if sw:
                    swaps += 1
                    x, y = map(int, sw.split(","))
                    assert x not in (a, b) and y not in (a, b)
                    face[x], face[y] = face.get(y), face.get(x)
                    face = {k: v for k, v in face.items() if v is not None}
            # Every card is what we know it to be, also after it moved.
            for i in open_now():
                assert pg.get_attribute(f"[data-card-index='{i}']", "data-face") == face[i]
        assert pg.locator("[data-testid=memory-lost]").count(), "68 flips and still going"
        pg.wait_for_timeout(400)
        pg.screenshot(path=f"{args.shots}/memory-lost.png")
        fits(pg, "memory lost")
        pg.get_by_role("button", name="Try again").click()
        assert pg.locator("[data-testid=memory-lost]").count() == 0
        pg.context.close()
        return f"{misses} misses, {swaps} swaps, then out of flips"

    @check("4. FreeCell with three and two cells: the closed places can't be used, and the game is remembered with its cells")
    def _():
        pg = person()
        pg.goto(FAST + "#/arcade/freecell")
        pg.wait_for_selector("[data-card]")
        for lv, cells in ((2, 3), (3, 2)):
            pg.click("[data-testid=level-button]")
            pg.locator(f"[data-level='{lv}']").click()
            pg.wait_for_timeout(900)
            assert pg.locator("[data-testid^=cell-]").count() == cells and pg.locator("[data-shut]").count() == 4 - cells
            assert pg.locator("[data-card]").count() >= 40
        pg.locator("[data-col='2'] [data-card]").last.click()
        pg.click("[data-testid=cell-0]")
        pg.wait_for_timeout(500)
        deal = re.search(r"Deal #(\d+)", pg.inner_text("[data-testid=freecell-game]")).group(1)
        pg.reload()
        pg.wait_for_selector("[data-card]")
        assert pg.locator("[data-testid^=cell-]").count() == 2 and f"#{deal}." in pg.inner_text("[data-testid=freecell-game]")
        fits(pg, "freecell")
        pg.context.close()
        return f"deal {deal}"

    @check("5. In a room, playing again is different: Tile Trio, Memory Match and FreeCell over three rounds")
    def _():
        out = []
        for game, sel, want in (("tiles", "[data-tile]", [48, 48, 54]), ("memory", "[data-card-index]", [20, 24, 30]), ("freecell", "[data-testid^=cell-]", [4, 3, 2])):
            pg = room(game, 1)
            got = []
            for k in range(3):
                pg.wait_for_selector(sel, timeout=20000)
                pg.wait_for_timeout(300)
                got.append(pg.locator(sel).count())
                note = pg.inner_text("[data-testid=challenge-info]")
                assert f"Round {k + 1}" in note, note
                fits(pg, f"{game} {k}") if game != "freecell" else None
                if k < 2:
                    again(pg)
            assert got == want, (game, got)
            out.append(f"{game} {got}")
            pg.context.close()
        return "; ".join(out)

    @check("6. Tile Trio in a room: a finished board is accepted by the server")
    def _():
        pg = room("tiles", 1)
        pg.wait_for_selector("[data-tile]", timeout=20000)
        pg.evaluate(PLAY)
        pg.wait_for_selector("[data-testid=challenge-waiting], [data-testid=results]", timeout=20000)
        pg.wait_for_selector("[data-testid=results]", timeout=60000)
        text = pg.inner_text("[data-testid=results]")
        assert "check out" not in text and re.search(r"(Cleared in|\d+/48 cleared)", text), text[:300]
        pg.context.close()

    @check("7. Snakes & Ladders: three boards in turn, each with its own picture; the counters go where that board says")
    def _():
        pg = quick("snakes")
        names = []
        for k in range(3):
            pg.wait_for_selector("[data-board]", timeout=20000)
            names.append(pg.get_attribute("[data-board]", "data-board"))
            want = "/boards/snakes.webp" if k == 0 else f"/boards/snakes-{k + 1}.webp"
            pg.wait_for_selector(f"[data-testid=snakes-fit] image[href='{want}']", timeout=15000)
            fits(pg, names[-1])
            if k == 2:
                break
            end = time.time() + 200
            while time.time() < end and not pg.locator("[data-testid=results]").count():
                pg.keyboard.press("Space")
                pg.keyboard.press("1")
                pg.wait_for_timeout(80)
            assert names[-1] in pg.inner_text("[data-testid=results]")
            again(pg)
        assert names == ["Garden", "Snow Peak", "Desert"], names
        pg.context.close()
        return " → ".join(names)

    @check("8. Kerb Rush: the lobby says that a picked map is for one race (that the next race is elsewhere: apps/server/src/rounds.test.ts)")
    def _():
        pg = person()
        pg.goto(FAST + "#/create?game=race")
        pg.wait_for_url("**/guest**", timeout=15000)
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=change-map]", timeout=20000)
        pg.click("[data-testid=change-map]")
        pg.locator("[role=dialog]").get_by_text("Harbour Run").first.click()
        pg.click("[data-testid=map-done]")
        pg.wait_for_function("document.querySelector('[data-testid=race-map]').innerText.includes('Harbour Run')", timeout=5000)
        pg.screenshot(path=f"{args.shots}/race-map.png")
        assert "a new map" in pg.inner_text("[data-testid=race-map]")
        pg.context.close()

    @check("9. Imposter: a table with everyone round it; nobody covers anybody; a vote, a result and the reveal")
    def _():
        seen, shape = [], {}
        for people, (w, h) in ((6, (390, 844)), (10, (1280, 800)), (12, (360, 640))):
            pg = person(w, h)
            pg.goto(NORMAL + "#/create?game=imposter")
            pg.wait_for_url("**/guest**", timeout=15000)
            pg.fill("input", "Asha")
            pg.click("button[type=submit]")
            pg.wait_for_url("**/create**")
            if people > 8:
                big = pg.locator("[role=radio]", has_text="12")
                (big.first if big.count() else pg.get_by_role("button", name="12").first).click()
            pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=20000)
            for _ in range(people - 1):
                vis(pg, "[data-testid=add-bot]").click()
                pg.wait_for_timeout(150)
            vis(pg, "[data-testid=start]").click()
            pg.wait_for_selector("[data-testid=imposter-players]", timeout=20000)
            shape[people] = pg.get_attribute("[data-testid=imposter-players]", "data-shape")
            assert pg.locator("[data-vote]").count() == people
            if shape[people] == "table":
                over = pg.evaluate("() => { const r = [...document.querySelectorAll('[data-testid=imposter-players] li')].map((e) => e.getBoundingClientRect()); let n = 0; r.forEach((a, i) => r.slice(0, i).forEach((b) => { if (a.left < b.right - 3 && b.left < a.right - 3 && a.top < b.bottom - 3 && b.top < a.bottom - 3) n++ })); return [n, r.filter((a) => a.left < 0 || a.right > innerWidth || a.bottom > innerHeight).length] }")
                assert over == [0, 0], (people, over)
            fits(pg, people)
            if people == 6:
                end = time.time() + 150
                while time.time() < end and not pg.locator("[data-testid=results]").count():
                    ph = pg.evaluate("document.querySelector('[data-testid=imposter-phase]')?.innerText || ''")
                    if ph and ph not in seen:
                        seen.append(ph)
                        pg.wait_for_timeout(500)
                        pg.screenshot(path=f"{args.shots}/imposter-{len(seen)}.png")
                        fits(pg, ph)
                    if "clues" in ph and pg.locator("[data-testid=clue-input]:enabled").count():
                        pg.fill("[data-testid=clue-input]", "Nice one")
                        pg.click("[data-testid=clue-send]")
                    if "talk" in ph and pg.locator("[data-testid=imposter-next]").count():
                        pg.click("[data-testid=imposter-next]")
                    if ph.endswith("vote") and pg.locator("[data-vote]:enabled").count():
                        pg.locator("[data-vote]:enabled").first.click()
                    pg.wait_for_timeout(200)
                assert any("win" in s for s in seen), seen
            else:
                pg.screenshot(path=f"{args.shots}/imposter-{people}.png")
            pg.context.close()
        assert shape[6] == "table" and shape[10] == "table" and shape[12] == "rows", shape
        return f"{shape}; {len(seen)} phases"

    @check("10. Quiz Battle: the last questions are marked hard, more of them the second time; a right answer shows its points")
    def _():
        pg = quick("quiz")
        hard, right = [], 0
        for match in range(2):
            n, last = 0, ""
            end = time.time() + 200
            while time.time() < end and not pg.locator("[data-testid=results]").count():
                q = pg.evaluate("() => [document.querySelector('[data-testid=quiz-question]')?.innerText || '', !!document.querySelector('[data-testid=quiz-hard]'), document.querySelector('[data-testid=quiz-verdict]')?.innerText || '']")
                if q[0] and q[0] != last:
                    last = q[0]
                    n += q[1]
                    fits(pg, last)
                    if match == 0:
                        for w, h in ((360, 640), (412, 760), (470, 760), (844, 390), (1366, 700), (390, 844)):
                            pg.set_viewport_size({"width": w, "height": h})
                            pg.wait_for_timeout(60)
                            gap = pg.evaluate("() => { const q = document.querySelector('[data-testid=quiz-question]'), t = document.querySelector('[data-testid=quiz-view] [role=timer]'); return t ? [t.getBoundingClientRect().top - q.getBoundingClientRect().bottom, innerHeight - Math.max(...[...document.querySelectorAll('[data-option]')].map((e) => e.getBoundingClientRect().bottom))] : [0, 0] }")
                            assert min(gap) >= -0.5, (w, h, last, gap)
                    pg.keyboard.press("1")
                if q[2].startswith("+"):
                    right += 1
                pg.wait_for_timeout(40)
            hard.append(n)
            if match == 0:
                again(pg)
        assert hard[0] == 3 and hard[1] == 4, hard
        assert right, "never a right answer in 16 tries"
        pg.context.close()
        return f"hard ones: {hard}"

    @check("11. Quick Clash: all ten challenges come up within four matches, and each fits a phone, upright and sideways")
    def _():
        got = set()
        for w, h in ((390, 844), (844, 390)):
            pg = quick("clash", w=w, h=h)
            mine = set()
            for match in range(4):
                end = time.time() + 60
                while time.time() < end and not pg.locator("[data-testid=results]").count():
                    m = pg.evaluate("() => { const e = document.querySelector('[data-testid=clash-mode]'); return e ? [e.dataset.mode, !!document.querySelector('[data-testid=clash-reveal]')] : null }")
                    if m:
                        mine.add(m[0])
                        # A result list may scroll on a phone held sideways; the challenge itself never may.
                        if not m[1]:
                            try:
                                fits(pg, (w, m[0]))
                            except AssertionError:
                                if pg.locator("[data-testid=clash-reveal]").count() == 0:
                                    raise
                    pg.wait_for_timeout(60)
                if match < 3:
                    again(pg)
            got |= mine
            assert len(mine) == 10, (w, sorted(mine))
            pg.context.close()
        return ", ".join(sorted(got))

    print("errors:", errors[:6])
    results.append(not errors)
print(f"{sum(results)}/{len(results)}")
raise SystemExit(0 if all(results) else 1)
