"""
Viewport comparison for the Phase 2 layout fixes: runs the same layout measurement
as tests/e2e_phase2_final.py (F5) against any build, using only selectors that every
build has. Records every game x viewport result; saves a screenshot for each failing
combination, and (with --shoot) for combinations listed in another run's results.

  python3 tests/viewport_compare.py --normal http://localhost:2667/ --out /tmp/vp-before
  python3 tests/viewport_compare.py --normal http://localhost:2567/ --out /tmp/vp-after --shoot /tmp/vp-before/viewports.json
"""
import argparse, json, os
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", required=True)
ap.add_argument("--shoot", default="", help="viewports.json of another run: also screenshot the combinations that failed there")
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.normal.rstrip("/") + "/"
os.makedirs(args.out, exist_ok=True)
SIZES = [(320, 568), (360, 740), (375, 667), (390, 844), (414, 896), (430, 932), (457, 800), (375, 560), (844, 390), (768, 1024), (1440, 900)]
want = set()
if args.shoot:
    want = {(r["game"], r["size"]) for r in json.load(open(args.shoot)) if not r["ok"] or r.get("scrolled")}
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

rows = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person():
        c = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        return c.new_page()

    def guest(pg, name):
        try:
            pg.wait_for_url("**/guest**", timeout=5000)
        except Exception:
            return
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def sweep(pg, label):
        for w, h in SIZES:
            pg.set_viewport_size({"width": w, "height": h})
            pg.wait_for_timeout(350)
            m = pg.evaluate(MEASURE)
            ok = m["sw"] <= w + 1 and m["sh"] <= h + 1 and m["cb"] <= h + 0.5 and m["cr"] <= w + 0.5 and m["cl"] >= -0.5 and m["stageTop"] >= m["hb"] - 1
            size = f"{w}x{h}"
            rows.append({"game": label, "size": size, "ok": ok, **m})
            if not ok or m.get("scrolled") or (label, size) in want:
                pg.screenshot(path=f"{args.out}/{label}-{size}.png")

    def only(gid):
        return not args.only or gid in args.only.split(",")

    for gid in ["runner", "freecell", "memory", "tiles", "golf", "pool"]:
        if not only(gid + "-solo"):
            continue
        pg = person()
        pg.goto(BASE + f"#/arcade/{gid}")
        pg.wait_for_timeout(900)
        if gid == "runner":
            pg.get_by_role("button", name="Start run").first.click()
            pg.wait_for_timeout(3600)
        sweep(pg, f"{gid}-solo")
        pg.context.close()
    for gid in ["ludo", "race", "carrom", "snakes", "quiz", "clash", "four", "pool"]:
        if not only(gid):
            continue
        pg = person()
        pg.goto(BASE + f"#/quick/{gid}?level=medium")
        guest(pg, "Asha")
        pg.wait_for_url("**/play", timeout=25000)
        pg.wait_for_timeout(2500 if gid != "race" else 5000)
        sweep(pg, gid)
        pg.context.close()
    for gid, bots in (("imposter", 3), ("runner", 1), ("memory", 1)):
        if not only(gid + "-room"):
            continue
        pg = person()
        pg.goto(BASE)
        pg.evaluate(f"location.hash = '/create?game={gid}'")
        guest(pg, "Asha")
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        for _ in range(bots):
            pg.locator("[data-testid=add-bot]").locator("visible=true").first.click()
            pg.wait_for_timeout(200)
        pg.locator("[data-testid=start]").locator("visible=true").first.click()
        pg.wait_for_url("**/play", timeout=25000)
        pg.wait_for_timeout(2500)
        sweep(pg, f"{gid}-room")
        pg.context.close()
    browser.close()

json.dump(rows, open(f"{args.out}/viewports.json", "w"), indent=1)
bad = sorted(f"{r['game']} {r['size']}" for r in rows if not r["ok"])
scr = sorted(f"{r['game']} {r['size']}" for r in rows if r.get("scrolled"))
print(f"{len(rows)} combinations; failing {len(bad)}: {bad}")
print(f"scrolling inside the game area {len(scr)}: {scr}")
