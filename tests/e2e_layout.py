"""
Layout check: every visible heading, button, link, input and picture must sit
inside the screen, at every width from 320 px up, on every main screen.

Why it exists: the homepage was once laid out 1,738 px wide on phones. Looking
for sideways scrolling did not catch it, because the page hides its overflow.
This test measures the elements themselves instead.

Also checks: text contrast on the quiz letters, the race pedal and small card
text, one press to create a party room for a first-time visitor, and a final
party table that fits a phone.

Run (server up, see README): python3 tests/e2e_layout.py
Screenshots and results: tests/shots-layout/
"""
import argparse, json, os, re, time, traceback
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-layout")
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.base.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
WIDTHS = [320, 360, 390, 430, 600, 767, 768, 1024, 1440]
results = []

OUTSIDE = """() => {
  const vw = document.documentElement.clientWidth, bad = [];
  const seen = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 1 && r.height > 1; };
  const inScroller = (e) => {
    const strip = e.closest('.marquee');      // the moving row of games is wider than the screen on purpose; the row itself must fit
    if (strip) { const r = strip.getBoundingClientRect(); return r.left >= -1 && r.right <= vw + 1; }               // a row that scrolls sideways on purpose is fine if the row itself fits
    for (let p = e.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX, r = p.getBoundingClientRect();
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth + 1) return r.left >= -1 && r.right <= vw + 1 && p.tagName !== 'MAIN' && !p.querySelector('table');
    }
    return false;
  };
  for (const e of document.querySelectorAll('h1,h2,h3,button,a,input,img,table,p,li')) {
    if (!seen(e) || e.closest('[aria-hidden=true]')) continue;
    const r = e.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !inScroller(e)) bad.push(`${e.tagName.toLowerCase()} "${(e.innerText || e.getAttribute('aria-label') || e.placeholder || '').trim().slice(0, 28)}" ${Math.round(r.left)}..${Math.round(r.right)}`);
    else if (/^(H1|BUTTON)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible') bad.push(`${e.tagName.toLowerCase()} text cut "${e.innerText.slice(0, 28)}"`);
  }
  return bad;
}"""

CONTRAST = """(sel) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const px = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const over = (a, b) => { const k = a[3] / 255; return [0, 1, 2].map(i => a[i] * k + b[i] * (1 - k)).concat(255); };
  const L = (c) => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  return [...document.querySelectorAll(sel)].filter(e => e.offsetParent && (e.innerText || '').trim()).map(e => {
    const stack = []; for (let p = e; p; p = p.parentElement) { const c = px(getComputedStyle(p).backgroundColor); stack.push(c); if (c[3] === 255) break; }
    let bg = [255, 255, 255, 255]; for (const c of stack.reverse()) bg = over(c, bg);
    const fg = over(px(getComputedStyle(e).color), bg), a = L(fg), b = L(bg);
    return { text: (e.innerText || '').trim().slice(0, 20), ratio: +((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2) };
  });
}"""


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(tuple(x + "." for x in args.only.split(","))):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append((name, True, d))
            print(f"PASS  {name}  {d} ({time.time() - t0:.1f}s)", flush=True)
        except Exception as e:
            results.append((name, False, f"{type(e).__name__}: {str(e)[:900]}"))
            print(f"FAIL  {name}  {str(e)[:900]}", flush=True)
            if not isinstance(e, AssertionError):
                traceback.print_exc()
        return fn
    return wrap


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])

    def person(w=390, h=844, dark=False):
        c = b.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700)
        c.add_init_script("try{localStorage.setItem('toli.steerBy','buttons')}catch(e){}")  # these checks press the on-screen buttons; tilting and sliding are in e2e_phone_controls.py
        if dark:  # the site is light unless dark was chosen in its settings
            c.add_init_script("try { localStorage.setItem('toli.theme', 'dark') } catch (e) {}")
        return c.new_page()

    def guest(pg, name):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def sweep(pg, label, widths=WIDTHS):
        """Resize one open screen through every width and collect anything outside it."""
        out = []
        for w in widths:
            pg.set_viewport_size({"width": w, "height": 844 if w < 700 else 900})
            pg.wait_for_timeout(180)
            out += [f"{label}@{w}: {x}" for x in pg.evaluate(OUTSIDE)[:3]]
            if w in (320, 390, 1440):
                pg.screenshot(path=f"{args.shots}/{label}-{w}.png")
        return out

    def ok(bad):
        assert not bad, f"{len(bad)} outside the screen: " + " | ".join(bad[:8])
        return f"{len(WIDTHS)} widths"

    PAGES = {"home": "#/", "games": "#/games", "detail-pool": "#/game/pool", "detail-race": "#/game/race", "party-builder": "#/party", "create": "#/create", "join": "#/join", "guest": "#/guest?next=/create"}

    @check("L1. Site pages fit every width")
    def _():
        bad = []
        for label, path in PAGES.items():
            pg = person()
            if label == "create":
                pg.goto(BASE + "#/guest?next=/create"); guest(pg, "Asha")
            pg.goto(BASE + path)
            pg.wait_for_timeout(500)
            bad += sweep(pg, label)
            pg.context.close()
        return f"{len(PAGES)} pages, " + ok(bad)

    @check("L2. On a phone, Create and Join are visible on the first screen of the homepage and work")
    def _():
        for w, h in [(320, 568), (360, 640), (390, 844), (430, 932)]:
            pg = person(w, h)
            pg.goto(BASE); pg.wait_for_timeout(500)
            for t in ("cta-create", "cta-join"):
                r = pg.locator(f"[data-testid={t}]").bounding_box()
                assert r and r["x"] >= 0 and r["x"] + r["width"] <= w and r["y"] + r["height"] <= h, f"{t} at {w}x{h}: {r}"
                assert r["height"] >= 40, f"{t} only {r['height']} px tall"
            pg.locator("[data-testid=cta-join]").click(); pg.wait_for_url("**/join**", timeout=4000)
            pg.context.close()
        return "320, 360, 390, 430 px"

    @check("L3. A first-time visitor presses Create the party room once")
    def _():
        pg = person()
        pg.goto(BASE + "#/party"); pg.wait_for_timeout(700)
        for n in ("Quick Clash", "Snakes & Ladders"):
            pg.locator("ul[aria-label='Games to add'] li", has_text=n).locator("button").first.click()
            pg.wait_for_timeout(150)
        pg.locator("[data-testid=create-party-room]").locator("visible=true").first.click()
        guest(pg, "Asha")
        pg.wait_for_url(re.compile(r"/room/\w+$"), timeout=9000)
        code = pg.evaluate("location.hash").split("/")[2]
        # Back must not make a second room.
        pg.go_back(); pg.wait_for_timeout(1500)
        assert "/room/" not in pg.evaluate("location.hash") or code in pg.evaluate("location.hash"), pg.evaluate("location.hash")
        pg.reload(); pg.wait_for_timeout(1500)
        assert not re.search(r"/room/(?!" + code + ")", pg.evaluate("location.hash")), "reload made another room"
        pg.context.close()
        return f"room {code}, no second room on Back or reload"

    @check("L4. Room, between-games and finale screens fit every width, with six games on the table")
    def _():
        host, friend = person(1280, 900), person()
        host.goto(BASE + "#/guest?next=/party"); guest(host, "Asha Krishnamurthy"[:16])
        host.wait_for_timeout(600)
        for _i in range(2):
            host.click("[data-testid=players-minus]")
        for n in ("Quick Clash", "Ludo", "Carrom", "Kerb Rush", "8 Ball Pool", "Quiz Battle"):
            host.locator("ul[aria-label='Games to add'] li", has_text=n).locator("button").first.click()
            host.wait_for_timeout(120)
        host.locator("[data-testid=create-party-room]").locator("visible=true").first.click()
        host.wait_for_url(re.compile(r"/room/\w+$"), timeout=9000)
        code = host.evaluate("location.hash").split("/")[2]
        friend.goto(BASE + f"#/join/{code}"); guest(friend, "Bilal")
        friend.locator("[data-testid=ready]").locator("visible=true").first.wait_for(timeout=9000)
        bad = sweep(friend, "lobby-guest") + sweep(host, "party-room")
        friend.locator("[data-testid=ready]").locator("visible=true").first.click()
        host.wait_for_timeout(700)
        host.locator("[data-testid=start-party]").locator("visible=true").first.click()
        host.locator("[data-testid=next-party]").wait_for(timeout=90000)
        host.wait_for_timeout(800)
        bad += sweep(host, "between-host") + sweep(friend, "between-guest")
        host.locator("button", has_text="End party").first.click()
        host.wait_for_timeout(500)
        for pg in (host,):
            c = pg.locator("[role=dialog] button", has_text=re.compile("End", re.I))
            if c.count():
                c.last.click()
        host.locator("[data-testid=party-finale]").wait_for(timeout=9000)
        friend.locator("[data-testid=party-finale]").wait_for(timeout=9000)
        host.wait_for_timeout(1500)
        bad += sweep(host, "finale-host") + sweep(friend, "finale-guest")
        for w in (320, 390):
            friend.set_viewport_size({"width": w, "height": 844}); friend.wait_for_timeout(200)
            t = friend.evaluate("()=>{const t=document.querySelector('[data-testid=final-table]'),p=t.parentElement;return [t.scrollWidth,p.clientWidth]}")
            assert t[0] <= t[1] + 1, f"final table is {t[0]} px in a {t[1]} px box at {w}"
            friend.screenshot(path=f"{args.shots}/finale-full-{w}.png", full_page=True)
        host.context.close(); friend.context.close()
        return ok(bad)

    @check("L5. Contrast: quiz letters, GAS pedal and small text on cards")
    def _():
        out, low = [], []
        for dark in (False, True):
            mode = "dark" if dark else "light"
            pg = person(dark=dark)
            pg.goto(BASE + "#/game/quiz"); pg.click("[data-testid=play-friends]"); guest(pg, "Asha")
            pg.wait_for_url("**/create**"); pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click(); pg.wait_for_timeout(400)
            pg.locator("[data-testid=start]").locator("visible=true").first.click()
            pg.wait_for_selector("[data-option] > span:first-child", timeout=20000)
            got = pg.evaluate(CONTRAST, "[data-option] > span:first-child")
            pg.screenshot(path=f"{args.shots}/quiz-{mode}.png")
            out += [f"{mode} quiz {x['text']} {x['ratio']}" for x in got]; low += [x for x in got if x["ratio"] < 4.5]
            assert pg.evaluate("document.documentElement.dataset.theme") == mode, "theme did not switch"
            small = []
            for path in ("#/", "#/games", "#/party", "#/game/pool"):
                pg.goto(BASE + path); pg.wait_for_timeout(600)
                small += pg.evaluate(CONTRAST, ".text-ink-3")
            assert len(small) > 10, "no small text found to measure"
            m = min(small, key=lambda x: x["ratio"]); out.append(f"{mode} smallest text {m['ratio']}")
            low += [x for x in small if x["ratio"] < 4.5]
            pg.goto(BASE + "#/create?game=race"); pg.wait_for_timeout(500); pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click(); pg.wait_for_timeout(400)
            pg.locator("[data-testid=start]").locator("visible=true").first.click()
            pg.set_viewport_size({"width": 844, "height": 390})  # a phone races sideways
            pg.get_by_text("GAS", exact=True).wait_for(timeout=25000)
            gas = pg.evaluate(CONTRAST, "[aria-label=Accelerate] span"); assert gas, "GAS label not found"
            out.append(f"{mode} GAS {gas[0]['ratio']}"); low += [x for x in gas if x["ratio"] < 4.5]
            pg.context.close()
        assert not low, f"below 4.5: {low[:6]} ({'; '.join(out)})"
        return "; ".join(out)
    @check("L6. Phones: the tab bar reaches every place, marks where you are, and stays out of rooms")
    def _():
        pg = person(360, 720)
        pg.goto(BASE); pg.wait_for_timeout(400)
        bar = pg.locator("[data-testid=tab-bar]")
        for label, path in (("Games", "#/games"), ("Party", "#/party"), ("Home", "#/")):
            bar.get_by_text(label, exact=True).click(); pg.wait_for_timeout(500)
            assert pg.evaluate("location.hash") in (path, ""), pg.evaluate("location.hash")
            assert bar.locator("[aria-current=page]").inner_text().strip() == label
            for a in bar.locator("a").all():
                assert a.bounding_box()["height"] >= 44
        # The last thing on the page is not hidden behind the bar.
        pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(300)
        last = pg.locator("footer nav a").last.bounding_box(); top = bar.bounding_box()["y"]
        assert last["y"] + last["height"] <= top, (last, top)
        bar.get_by_text("Join", exact=True).click(); pg.wait_for_url("**/join**")
        pg.goto(BASE + "#/guest?next=/create"); guest(pg, "Asha"); pg.wait_for_url("**/create**"); pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        assert pg.locator("[data-testid=tab-bar]").count() == 0
        pg.set_viewport_size({"width": 1024, "height": 800}); pg.goto(BASE); pg.wait_for_timeout(400)
        assert not pg.locator("[data-testid=tab-bar]").is_visible() and pg.locator("[data-testid=nav-party]").is_visible()
        pg.context.close()
        return "4 tabs, 44 px or taller, hidden in rooms and on desktop"

    @check("L7. No text under 13 px on site, room and party screens")
    def _():
        SMALL = """() => [...document.querySelectorAll('body *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.closest('svg') && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.innerText.slice(0, 24) + ' ' + getComputedStyle(e).fontSize)"""
        bad = []
        pg = person()
        pg.goto(BASE + "#/guest?next=/create"); guest(pg, "Asha")
        for label, path in PAGES.items():
            pg.goto(BASE + path); pg.wait_for_timeout(500)
            bad += [f"{label}: {x}" for x in pg.evaluate(SMALL)[:3]]
        pg.goto(BASE + "#/create"); pg.click("button[type=submit]"); pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        bad += [f"lobby: {x}" for x in pg.evaluate(SMALL)[:3]]
        pg.context.close()
        assert not bad, bad[:8]
        return f"{len(PAGES) + 1} screens"
    @check("L8. The hand: deals three playable games, never the same twice, and becomes the playlist")
    def _():
        pg = person()
        pg.goto(BASE)
        hand = lambda: pg.locator("[data-hand]").evaluate_all("es => es.map(e => e.dataset.hand)")
        seen = [hand()]
        assert seen[0] == ["race", "carrom", "ludo"], seen
        for _i in range(12):
            pg.click("[data-testid=deal-again]")
            h = hand()
            assert len(set(h)) == 3 and sorted(h) != sorted(seen[-1]), (h, seen[-1])
            seen.append(h)
        names = pg.locator("[data-hand]").evaluate_all("es => es.map(e => e.querySelector('.truncate').innerText)")
        pg.click("[data-testid=cta-party]")
        pg.wait_for_selector("[data-testid=playlist]")
        got = pg.inner_text("[data-testid=playlist]")
        at = [got.find(n) for n in names]
        assert min(at) >= 0 and at == sorted(at), (names, got)
        assert pg.evaluate("location.hash") == "#/party"
        assert pg.locator("[data-testid=create-party-room]").locator("visible=true").first.is_enabled()
        pg.context.close()
        return f"12 deals; {' > '.join(names)} arrived in the same order"

    @check("L9. Phones: on a game's page the main button is on the first screen")
    def _():
        for g, t in (("ludo", "play-friends"), ("runner", "play-solo"), ("pool", "play-solo"), ("imposter", "play-friends"), ("snakes", "play-friends")):
            for w, h in ((360, 640), (390, 844)):
                pg = person(w, h)
                pg.goto(BASE + f"#/game/{g}"); pg.wait_for_selector("[data-testid=detail-actions]"); pg.wait_for_timeout(400)
                r = pg.locator(f"[data-testid={t}]").bounding_box(); bar = pg.locator("[data-testid=tab-bar]").bounding_box()
                assert r["y"] + r["height"] <= bar["y"], f"{g} at {w}x{h}: button ends at {r['y'] + r['height']:.0f}, tab bar starts at {bar['y']:.0f}"
                pg.context.close()
        return "5 games at 360x640 and 390x844"

    @check("L10. A sleeping server: the site knocks on arrival, and a long wait is explained")
    def _():
        pg = person()
        knocks = []
        pg.on("request", lambda r: knocks.append(r.url) if r.url.endswith("/api/health") else None)
        pg.goto(BASE); pg.wait_for_timeout(500)
        assert len(knocks) == 1, knocks
        # Hold the answer to "make a room" for 7 s, as a waking server would.
        pg.evaluate("() => { const f = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/rooms') ? new Promise(r => setTimeout(r, 7000)).then(() => f(u, o)) : f(u, o) }")
        pg.evaluate("location.hash = '#/guest?next=/create'"); guest(pg, "Asha"); pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_timeout(1500)
        assert pg.locator("[data-testid=slow-server]").count() == 0, "said slow too early"
        pg.wait_for_selector("[data-testid=slow-server]", timeout=5000)
        pg.screenshot(path=f"{args.shots}/slow-server.png")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        pg.context.close()
        return "one knock; the note appears after 4 s and the room still opens"

    @check("L11. Link preview: title, text and a 1200x630 picture under 300 KB")
    def _():
        pg = person()
        pg.goto(BASE)
        m = pg.evaluate("Object.fromEntries([...document.querySelectorAll('meta[property]')].map(x => [x.getAttribute('property'), x.content]))")
        assert m["og:title"] and m["og:description"] and "%SITE%" not in m["og:image"], m
        size = pg.evaluate("(u) => fetch(u).then(r => r.blob()).then(async b => { const i = await createImageBitmap(b); return [b.type, b.size, i.width, i.height] })", BASE + "share.jpg")
        assert size[0] == "image/jpeg" and size[1] < 300_000 and size[2:] == [1200, 630], size
        pg.context.close()
        return f"{m['og:image']}, {size[1] // 1024} KB"
    b.close()

json.dump([{"name": n, "ok": o, "detail": d} for n, o, d in results], open(f"{args.shots}/results.json", "w"), indent=1)
bad = [r for r in results if not r[1]]
print(f"\n{len(results) - len(bad)}/{len(results)} passed")
raise SystemExit(1 if bad else 0)
