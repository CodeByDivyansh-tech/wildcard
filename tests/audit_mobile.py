"""
Mobile layout audit: opens every game on a phone-sized screen and records
screenshots plus layout numbers (page height vs. screen, sideways overflow,
controls below the fold). Used before and after the mobile rework.
Run: python3 tests/audit_mobile.py --out tests/shots-audit/before
"""
import argparse, json, os, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--base", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", default="tests/shots-audit/before")
ap.add_argument("--w", type=int, default=375)
ap.add_argument("--h", type=int, default=667)
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.base.rstrip("/") + "/"
os.makedirs(args.out, exist_ok=True)
ARGS = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]

ROOM = {"ludo": 3, "race": 3, "carrom": 1, "snakes": 3, "quiz": 3, "imposter": 2, "four": 1, "clash": 3, "runner": 1, "freecell": 1, "memory": 1, "tiles": 1, "golf": 1, "rumble": 3}
SOLO = ["runner", "freecell", "memory", "tiles", "golf"]
report = {}

MEASURE = """() => {
  const vw = innerWidth, vh = innerHeight;
  const out = { vw, vh, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight };
  const ctrls = [...document.querySelectorAll('[data-control]')].map(e => e.getBoundingClientRect());
  out.controlsBottom = ctrls.length ? Math.max(...ctrls.map(r => r.bottom)) : null;
  out.controlsMinSize = ctrls.length ? Math.min(...ctrls.map(r => Math.min(r.width, r.height))) : null;
  const c = document.querySelector('canvas');
  if (c) { const r = c.getBoundingClientRect(); out.canvas = [Math.round(r.width), Math.round(r.height), Math.round(r.top)]; }
  return out;
}"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=ARGS)

    def page():
        c = b.new_context(viewport={"width": args.w, "height": args.h}, is_mobile=True, has_touch=True, device_scale_factor=2)
        return c.new_page()

    def guest(pg, name="Asha"):
        pg.wait_for_url("**/guest**", timeout=10000)
        pg.fill("input", name)
        pg.click("button[type=submit]")

    for gid in SOLO:
        if args.only and gid not in args.only.split(","):
            continue
        pg = page()
        pg.goto(BASE + f"#/arcade/{gid}")
        pg.wait_for_timeout(1500)
        if gid == "runner" and pg.locator("[data-testid=runner-start]").count():
            pg.click("[data-testid=runner-start]")
            pg.wait_for_timeout(3600)
        pg.screenshot(path=f"{args.out}/solo-{gid}.png")
        report[f"solo-{gid}"] = pg.evaluate(MEASURE)
        pg.context.close()

    for gid, bots in ROOM.items():
        if args.only and gid not in args.only.split(","):
            continue
        pg = page()
        try:
            pg.goto(BASE + f"#/game/{gid}")
            pg.click("[data-testid=play-friends]")
            guest(pg)
            pg.wait_for_url("**/create**")
            pg.click("button[type=submit]")
            pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
            for _ in range(bots):
                pg.locator("[data-testid=add-bot]").locator("visible=true").first.click()
                pg.wait_for_timeout(250)
            pg.locator("[data-testid=start]").locator("visible=true").first.click()
            pg.wait_for_url("**/play", timeout=20000)
            pg.wait_for_timeout(6000 if gid != "race" else 9000)
            pg.screenshot(path=f"{args.out}/room-{gid}.png")
            report[f"room-{gid}"] = pg.evaluate(MEASURE)
        except Exception as e:
            report[f"room-{gid}"] = {"error": str(e)[:200]}
            pg.screenshot(path=f"{args.out}/room-{gid}-error.png")
        pg.context.close()
    b.close()

json.dump(report, open(f"{args.out}/report.json", "w"), indent=1)
for k, v in report.items():
    print(k, json.dumps(v))
