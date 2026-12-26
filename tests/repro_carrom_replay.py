"""
Carrom replay speed (audit 2.6): does the replay of a shot take the same time on a
30 Hz, 60 Hz and 120 Hz screen? The screen's refresh rate is simulated by replacing
requestAnimationFrame before the app loads. The same first shot (default aim and
power, opening position) is played each time, and the time "Shot in play…" is shown
is measured. Works against any build.

  python3 tests/repro_carrom_replay.py --fast http://localhost:3100/
"""
import argparse, json, os
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", default="")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"

RAF = """(hz) => {
  const ms = 1000 / hz;
  window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), ms);
  window.cancelAnimationFrame = (id) => clearTimeout(id);
}"""
WATCH = """() => {
  window.__shot = { start: null, end: null };
  const seen = () => document.body.innerText.includes('Shot in play');
  const obs = new MutationObserver(() => {
    const on = seen();
    if (on && window.__shot.start === null) window.__shot.start = performance.now();
    if (!on && window.__shot.start !== null && window.__shot.end === null) window.__shot.end = performance.now();
  });
  obs.observe(document.body, { subtree: true, childList: true, characterData: true });
}"""

out = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])
    for hz in (30, 60, 120):
        c = browser.new_context(viewport={"width": 1280, "height": 820})
        c.add_init_script(f"({RAF})({hz})")
        pg = c.new_page()
        pg.goto(BASE + "#/quick/carrom?level=easy")
        try:
            pg.wait_for_url("**/guest**", timeout=5000)
            pg.fill("input", "Asha")
            pg.click("button[type=submit]")
        except Exception:
            pass
        pg.wait_for_selector("[data-testid=carrom-shoot]:enabled", timeout=30000)
        pg.wait_for_timeout(800)
        pg.evaluate(WATCH)
        pg.click("[data-testid=carrom-shoot]")
        pg.wait_for_function("() => window.__shot.end !== null", timeout=60000)
        r = pg.evaluate("() => window.__shot")
        out[hz] = round((r["end"] - r["start"]) / 1000, 2)
        print(f"{hz:>3} Hz screen: replay of the opening shot lasted {out[hz]:.2f} s", flush=True)
        c.close()
    browser.close()
spread = max(out.values()) / min(out.values())
print(json.dumps({"seconds": out, "slowest_over_fastest": round(spread, 2)}))
if args.out:
    json.dump({"seconds": out, "slowest_over_fastest": round(spread, 2)}, open(args.out, "w"), indent=1)
