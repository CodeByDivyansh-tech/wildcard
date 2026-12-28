"""
Kerb Rush controls at speed (found while fixing Phase 2): with the Gas pedal held, is every
pedal still on screen at each phone width? Works against any build.

  python3 tests/repro_race_pedals.py --normal http://localhost:2567/ --out /tmp/race
"""
import argparse, json, os
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--normal", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", required=True)
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)
SIZES = [(320, 568), (360, 740), (375, 667), (390, 844), (414, 896), (420, 900), (430, 932), (440, 900), (457, 800), (844, 390)]
OFF = """() => { const vw = innerWidth, vh = innerHeight;
  const speed = [...document.querySelectorAll('span')].map(e => e.innerText).find(t => / km\\/h$/.test(t));
  const off = [...document.querySelectorAll('[aria-label="Accelerate"],[aria-label="Brake"],[aria-label="Steer left"],[aria-label="Steer right"]')]
    .map(e => [e.getAttribute('aria-label'), e.getBoundingClientRect()]).filter(([, r]) => r.right > vw + 0.5 || r.left < -0.5 || r.bottom > vh + 0.5)
    .map(([n, r]) => `${n} right=${r.right.toFixed(1)}`);
  return { speed, off }; }"""
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    c.add_init_script("try{localStorage.setItem('toli.steer','buttons')}catch(e){}")  # these checks press the on-screen buttons; tilting and sliding are in e2e_phone_controls.py
    pg = c.new_page()
    pg.goto(args.normal.rstrip("/") + "/#/quick/race?level=medium")
    try:
        pg.wait_for_url("**/guest**", timeout=5000); pg.fill("input", "Asha"); pg.click("button[type=submit]")
    except Exception:
        pass
    pg.wait_for_url("**/play", timeout=25000)
    pg.wait_for_timeout(5000)
    for w, h in SIZES:
        pg.set_viewport_size({"width": w, "height": h})
        pg.wait_for_timeout(300)
        pg.keyboard.press("KeyR")  # back on the road, then hold Gas (the same input as the pedal)
        pg.wait_for_timeout(300)
        pg.keyboard.down("ArrowUp")
        worst = {"speed": None, "off": []}
        for _ in range(16):
            pg.wait_for_timeout(250)
            m = pg.evaluate(OFF)
            if len(m["off"]) >= len(worst["off"]):
                worst = m
        if worst["off"]:
            pg.screenshot(path=f"{args.out}/race-at-speed-{w}x{h}.png")
        pg.keyboard.up("ArrowUp")
        out[f"{w}x{h}"] = worst
        print(f"{w}x{h}: speed {worst['speed']}; off screen: {worst['off'] or 'none'}", flush=True)
    pg.set_viewport_size({"width": 430, "height": 932})
    pg.screenshot(path=f"{args.out}/race-430x932-driving.png")
json.dump(out, open(f"{args.out}/race.json", "w"), indent=1)
print("cut off at", [k for k, v in out.items() if v["off"]])
