"""
Wild in real browsers: friends in one room who each see only their own cards, a whole
match with house rules, choosing a suit / a person / a card, "Last card!", coming back
after a reload, every screen size, watching, a Game Party, and the library.

Run: python3 tests/e2e_wild.py [--fast URL] [--normal URL] [--chrome PATH] [--shots DIR] [--only NAME]
"""
import argparse, json, os, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-wild")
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


VIEW = "[data-testid=wild-view]"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person(w=390, h=844):
        phone = w < 900
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=phone, has_touch=phone)
        pg = c.new_page()
        pg.set_default_timeout(30000)
        pg.frames_in = []
        pg.on("websocket", lambda ws: ws.on("framereceived", lambda data: pg.frames_in.append(data)))
        pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and errors.append(m.text[:400]))
        pg.on("pageerror", lambda e: errors.append(str(e)[:400]))
        return pg

    vis = lambda pg, s: pg.locator(s).locator("visible=true").first

    def named(pg, name):
        pg.wait_for_url("**/guest**", timeout=20000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host(base, bots=0, rounds=3, house=True, name="Asha", **kw):
        pg = person(**kw)
        pg.goto(base + "#/create?game=wild")
        named(pg, name)
        pg.wait_for_url("**/create**")
        pg.locator("button[type=submit]").first.click()
        pg.wait_for_url("**/room/**")
        code = pg.url.split("/room/")[1].split("/")[0].split("?")[0]
        if rounds == 1 or not house:
            pg.click("[data-testid=open-options]")
            if rounds == 1:
                pg.get_by_role("radio", name="1 · Quick").click()
            if not house:
                pg.get_by_role("radio", name="None", exact=True).click()
            pg.keyboard.press("Escape")
        for _ in range(bots):
            pg.locator("[data-testid=add-bot]").first.click()
            pg.wait_for_timeout(150)
        return pg, code

    def guest(base, code, name, **kw):
        pg = person(**kw)
        pg.goto(f"{base}#/join/{code}")
        named(pg, name)
        pg.wait_for_url("**/room/**")
        return pg

    def start(*pages):
        for g in pages[1:]:
            vis(g, "[data-testid=ready]").click()
        pages[0].wait_for_function("() => [...document.querySelectorAll('[data-testid=start]')].some(b => b.offsetParent && !b.disabled)")
        vis(pages[0], "[data-testid=start]").click()
        for g in pages:
            g.wait_for_selector(VIEW)

    def at(pg):
        v = pg.locator(VIEW)
        if not v.count():
            return None
        try:
            return v.evaluate("e => ({phase: e.dataset.phase, turn: +e.dataset.turn, me: +e.dataset.me})", timeout=1500)
        except Exception:
            return None

    hand = lambda pg: pg.locator(".wild-card").evaluate_all("es => es.map(e => +e.dataset.card)")
    asked = set()

    def move(pg):
        """One turn, by tapping what a person can see."""
        can = pg.locator(".wild-card[data-can='1']")
        try:
            if pg.locator("[data-testid=wild-say]").count():
                pg.locator("[data-testid=wild-say]").click(timeout=800, force=True)
                asked.add("last card")
            if can.count():
                can.last.click(timeout=1500, position={"x": 9, "y": 12})
                for step in ("suit", "give", "who"):
                    box = pg.locator(f"[data-testid=wild-ask-{step}]")
                    if box.count():
                        asked.add(step)
                        box.locator({"suit": "[data-testid=wild-suit-2]", "give": "[data-testid=wild-give]", "who": "[data-testid=wild-who]"}[step]).first.click(timeout=1500)
                        pg.wait_for_timeout(60)
            elif pg.locator("[data-testid=wild-keep]").count():
                pg.locator("[data-testid=wild-keep]").click(timeout=800)
            elif pg.locator("[data-testid=wild-take]").count():
                pg.locator("[data-testid=wild-take]").click(timeout=800)
        except Exception:
            pass  # the turn was over already: look again
        pg.wait_for_timeout(40)

    def play(pages, stop, seconds=240):
        end = time.time() + seconds
        while time.time() < end:
            if stop():
                return
            for g in pages:
                s = at(g)
                if s and s["phase"] == "play" and s["turn"] == s["me"]:
                    move(g)
            pages[0].wait_for_timeout(25)
        raise AssertionError(f"not finished: {[at(g) for g in pages]}")

    @check("W1. Two friends and a computer play a whole match of three rounds, with house rules, to the results")
    def w1():
        a, code = host(FAST, bots=1)
        b = guest(FAST, code, "Bilal", w=1366, h=768)
        start(a, b)
        rules = set()

        def done():
            for g in (a, b):
                rules.update(g.locator("[data-testid=wild-rules] span span, [data-testid=wild-rules] .bg-\\[\\#ffb52b\\]").all_inner_texts())
            return a.locator("[data-testid=results]").count() and b.locator("[data-testid=results]").count()

        play([a, b], done, 300)
        text = a.inner_text("body")
        assert "point" in text, text[:400]
        assert rules, "no house rule was ever shown"
        a.context.close(); b.context.close()
        return f"house rules seen: {sorted(rules)}; choices made: {sorted(asked)}"

    @check("W2. Each phone gets only its own cards: nothing of the other hand is sent or shown")
    def w2():
        a, code = host(NORMAL, rounds=1, house=False)
        b = guest(NORMAL, code, "Bilal")
        start(a, b)
        for g in (a, b):
            g.wait_for_function("() => document.querySelectorAll('.wild-card').length === 7 && document.querySelector('[data-testid=wild-view]').dataset.phase === 'play'")
        ha, hb = hand(a), hand(b)
        assert len(ha) == len(hb) == 7 and not set(ha) & set(hb), (ha, hb)
        assert a.locator("[data-testid=wild-count]").inner_text() == "7"
        # The raw messages (msgpack: 0x97 starts a list of seven): the other hand's seven cards appear nowhere, in any order.
        for pg, other in ((a, hb), (b, ha)):
            blob = b"".join(x for x in pg.frames_in if isinstance(x, bytes))
            for i in range(len(blob) - 8):
                if blob[i] == 0x97 and sorted(blob[i + 1:i + 8]) == sorted(other):
                    raise AssertionError("the other player's hand was in a message")
        # And the same search does find a player's own hand, so it looks in the right place.
        found = 0
        for pg, own in ((a, ha), (b, hb)):
            blob = b"".join(x for x in pg.frames_in if isinstance(x, bytes))
            found += any(blob[i] == 0x97 and sorted(blob[i + 1:i + 8]) == sorted(own) for i in range(len(blob) - 8))
        assert found == 2, f"own hands found: {found}"
        a.context.close(); b.context.close()
        return "own hand found in the messages, the other one never"

    @check("W3. A card that doesn't fit stays, says why, and the clock belongs to the right player")
    def w3():
        a, code = host(NORMAL, rounds=1, house=False)
        b = guest(NORMAL, code, "Bilal")
        start(a, b)
        a.wait_for_function("() => document.querySelector('[data-testid=wild-view]').dataset.phase === 'play'")
        b.wait_for_function("() => document.querySelector('[data-testid=wild-view]').dataset.phase === 'play'")
        on, off = (a, b) if at(a)["turn"] == at(a)["me"] else (b, a)
        assert on.locator("[data-testid=wild-take]").count() == 1 and off.locator("[data-testid=wild-take]").count() == 0
        n = len(hand(on))
        bad = on.locator(".wild-card[data-can='0']")
        if bad.count():
            bad.first.click(position={"x": 9, "y": 12}, force=True)
            on.wait_for_timeout(250)
            assert "doesn't fit" in on.inner_text("[data-testid=wild-line]"), on.inner_text("[data-testid=wild-line]")
        assert len(hand(on)) == n
        off.locator(".wild-card").first.click(position={"x": 9, "y": 12}, force=True)
        off.wait_for_timeout(300)
        assert len(hand(off)) == 7
        # Taking a card: one more in the hand, and the friend sees the new number.
        on.locator("[data-testid=wild-deck]").click()
        on.wait_for_function(f"() => document.querySelectorAll('.wild-card').length === {n + 1}")
        off.wait_for_function(f"() => document.querySelector('[data-testid=wild-count]').textContent === '{n + 1}'")
        a.context.close(); b.context.close()
        return "refused with a reason; a taken card shows on both screens"

    @check("W4. Reload in the middle: the same hand comes back")
    def w4():
        a, code = host(NORMAL, rounds=1, house=False)
        b = guest(NORMAL, code, "Bilal")
        start(a, b)
        off = None
        a.wait_for_function("() => document.querySelector('[data-testid=wild-view]').dataset.phase === 'play'")
        b.wait_for_function("() => document.querySelector('[data-testid=wild-view]').dataset.phase === 'play'")
        off = b if at(a)["turn"] == at(a)["me"] else a
        before = hand(off)
        off.reload()
        off.wait_for_selector(".wild-card")
        off.wait_for_timeout(500)
        assert hand(off) == before, (before, hand(off))
        a.context.close(); b.context.close()

    @check("W5. Six screen sizes with 2 to 8 players: every card can be tapped, nothing is cut off or overlaps")
    def w5():
        out = []
        for w, h, bots in ((320, 568, 1), (360, 640, 7), (390, 844, 3), (844, 390, 7), (820, 1180, 5), (1366, 768, 7)):
            pg, _ = host(NORMAL, bots=bots, rounds=1, w=w, h=h)
            start(pg)
            pg.wait_for_function("() => { const v = document.querySelector('[data-testid=wild-view]'); return v.dataset.phase === 'play' && v.dataset.turn === v.dataset.me }", timeout=90000)
            pg.wait_for_timeout(900)
            pg.screenshot(path=f"{args.shots}/play-{w}x{h}.png")
            bad = pg.evaluate("""() => {
              const bad = [], W = innerWidth, H = innerHeight, r = (e) => e.getBoundingClientRect();
              const cards = [...document.querySelectorAll('.wild-card')];
              for (const c of cards) {
                const b = r(c), hit = document.elementFromPoint(b.left + Math.min(12, b.width / 4), b.top + 14);
                if (hit?.closest('.wild-card') !== c) bad.push('card ' + c.dataset.card + ' is covered');
                if (b.left < -1 || b.right > W + 1 || b.bottom > H + 1) bad.push('card off screen');
              }
              const lefts = cards.map((c) => r(c).left).sort((a, b) => a - b);
              const seats = [...document.querySelectorAll('[data-testid=wild-seat]')], deck = r(document.querySelector('[data-testid=wild-deck]')), pile = r(document.querySelector('[data-testid=wild-pile]'));
              for (const s of seats) for (const t of [deck, pile]) { const b = r(s); if (b.bottom > t.top + 3 && b.top < t.bottom && b.right > t.left && b.left < t.right) bad.push('a player overlaps the table'); }
              for (const s of seats) { const b = r(s); if (b.left < -1 || b.right > W + 1) bad.push('player off screen'); }
              for (const b of document.querySelectorAll('.wild-btn')) { const q = r(b); if (q.height < 44) bad.push('small button'); if (q.right > W + 1 || q.left < -1) bad.push('button off screen'); }
              if (document.documentElement.scrollWidth > W + 1) bad.push('page is wider than the screen');
              const act = r(document.querySelector('[data-testid=wild-actions]')), top = Math.min(...cards.map((c) => r(c).top));
              if (act.bottom > top + 2) bad.push('buttons over the hand');
              if (pile.bottom + 22 > act.top && pile.right > act.left && pile.left < act.right) bad.push('buttons over the pile');
              return { bad, players: seats.length + 1, gap: Math.round(Math.min(...lefts.slice(1).map((x, i) => x - lefts[i]).filter((x) => x > 1))) };
            }""")
            assert not bad["bad"], (w, h, bad)
            assert bad["players"] == bots + 1 and bad["gap"] >= 33, (w, h, bad)
            out.append(f"{w}×{h}")
            pg.context.close()
        return ", ".join(out)

    @check("W6. A big hand still fits a small phone, and every card can be tapped")
    def w6():
        best = 0
        for _ in range(4):  # somebody who only takes cards; the computer may go out early, then deal again
            pg, _c = host(NORMAL, bots=1, rounds=1, house=False, w=360, h=640)
            start(pg)
            n, end = 0, time.time() + 200
            while time.time() < end and n < 18:
                s = at(pg)
                if s and s["phase"] == "over":
                    break
                if s and s["phase"] == "play":
                    n = len(hand(pg))
                    if s["turn"] == s["me"]:
                        for b in ("[data-testid=wild-keep]", "[data-testid=wild-take]"):
                            if pg.locator(b).count():
                                try: pg.locator(b).click(timeout=700)
                                except Exception: pass
                                break
                pg.wait_for_timeout(60)
            if n >= 18:
                pg.wait_for_timeout(700)
                pg.screenshot(path=f"{args.shots}/many-cards.png")
                covered = pg.evaluate("""() => [...document.querySelectorAll('.wild-card')].filter((c) => { const b = c.getBoundingClientRect(); return document.elementFromPoint(b.left + 11, b.top + 12)?.closest('.wild-card') !== c || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 }).length""")
                assert covered == 0, f"{covered} of {n} can't be tapped"
                pg.context.close()
                return f"{n} cards"
            best = max(best, n)
            pg.context.close()
        raise AssertionError(f"never got 18 cards, only {best}")

    @check("W7. In a Game Party it is one round with a house rule; the library and game page know it; a rematch adds a rule")
    def w7():
        a, _ = host(FAST, bots=2, rounds=1)
        start(a)
        play([a], lambda: a.locator("[data-testid=results]").count() > 0, 120)
        vis(a, "[data-testid=rematch]").click()
        a.wait_for_selector(VIEW)
        a.wait_for_function("() => document.querySelector('[data-testid=wild-rules]')?.innerText.trim().split('\\n').length > 1")
        rule = a.inner_text("[data-testid=wild-rules]").replace("\n", " · ")
        a.context.close()
        a, _ = host(FAST, bots=2, w=1100, h=700)
        a.click("[data-testid=lobby-party]")
        a.wait_for_selector("[data-testid=party-editor]")
        for g in ("wild", "quiz"):
            a.locator(f"[aria-label='Games to add'] [data-game={g}]").click()
        vis(a, "[data-testid=party-done]").click()
        a.wait_for_selector("[data-testid=party-room]")
        vis(a, "[data-testid=start-party]").click()
        a.wait_for_selector(VIEW)
        bar = a.inner_text("[data-testid=wild-rules]")
        assert "1/1" in bar and len(bar.strip().split("\n")) > 1, bar
        play([a], lambda: a.locator(VIEW).count() == 0, 120)
        a.wait_for_timeout(500)
        assert "+10" in a.inner_text("body"), a.inner_text("body")[:500]
        a.context.close()
        pg = person(1366, 768)
        pg.goto(NORMAL + "#/games")
        pg.locator("[data-poster=wild] button[aria-label]").first.click()
        pg.wait_for_selector("[data-testid=detail-actions]")
        text = pg.inner_text("body")
        for need in ("Wild", "Last card", "Play with friends"):
            assert need in text, need
        pg.context.close()
        return f"rematch: {rule}"

    @check("W8. No errors on any page")
    def w8():
        assert not errors, json.dumps(errors[:6])

    browser.close()

print(f"\n{sum(results)}/{len(results)} checks passed")
raise SystemExit(0 if all(results) else 1)
