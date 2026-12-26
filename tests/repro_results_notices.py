"""
Results screen and achievement notices: does any notice cover the results content
(headline, ranking, match statistics, badges, buttons) when a person earns a badge?

Two real browsers play Four in a Row: the host stacks column 1 and wins in seven moves,
earning "First Victory". Measured on a desktop host and on a phone host. Works against any build.

  python3 tests/repro_results_notices.py --fast http://localhost:3100/ --out /tmp/notices
"""
import argparse, json, os, re, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", required=True)
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
os.makedirs(args.out, exist_ok=True)

OVERLAP = """() => {
  const notes = [...document.querySelectorAll('[role=status] > div')].filter(e => e.getBoundingClientRect().height > 0);
  const content = [...document.querySelectorAll('[data-testid=results] h1, [data-testid=results] section, [data-testid=results] button, [data-testid=results] [data-testid=results-badges]')]
    .filter(e => e.getBoundingClientRect().height > 0);
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const out = [];
  for (const n of notes) for (const c of content) {
    const a = n.getBoundingClientRect(), b = c.getBoundingClientRect();
    if (hit(a, b)) out.push((n.innerText || '').slice(0, 50) + ' over ' + (c.dataset.testid || c.getAttribute('aria-label') || c.tagName));
  }
  return { notes: notes.map(n => n.innerText), overlaps: [...new Set(out)] };
}"""

results = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def ctx(w, h, mobile):
        return browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile).new_page()

    def guest(pg, name):
        try:
            pg.wait_for_url("**/guest**", timeout=5000)
        except Exception:
            return
        pg.fill("input", name)
        pg.click("button[type=submit]")

    for label, (w, h, mobile) in {"desktop": (1440, 900, False), "phone": (390, 844, True)}.items():
        host = ctx(w, h, mobile)
        host.goto(BASE)
        host.evaluate("location.hash = '/create?game=four'")
        guest(host, "Asha")
        host.wait_for_url("**/create**")
        host.click("button[type=submit]")
        host.wait_for_selector("[data-testid=room-code]", timeout=15000)
        code = host.get_attribute("[data-testid=room-code]", "data-code")
        g = ctx(390, 844, True)
        g.goto(BASE + f"#/join/{code}")
        guest(g, "Bilal")
        g.locator("[data-testid=ready]").locator("visible=true").first.click()
        host.locator("[data-testid=start]").locator("visible=true").first.click()
        host.wait_for_url("**/play", timeout=20000)
        g.wait_for_url("**/play", timeout=20000)
        # Whoever's turn it is moves: the host stacks column 1 (and wins), the guest alternates 2 and 3 (and can't).
        gk, end = 0, time.time() + 60
        while time.time() < end and not host.locator("[data-testid=results]").count():
            hb = host.get_by_role("button", name=re.compile(r"^Column 1,")).first
            gb = g.get_by_role("button", name=re.compile(rf"^Column {2 + gk % 2},")).first
            if hb.count() and hb.is_enabled():
                hb.click()
                host.wait_for_timeout(500)
            elif gb.count() and gb.is_enabled():
                gb.click()
                gk += 1
                g.wait_for_timeout(500)
            else:
                host.wait_for_timeout(150)
        host.wait_for_selector("[data-testid=results]", timeout=20000)
        samples = []
        t0 = time.time()
        while time.time() - t0 < 4.5:
            samples.append(host.evaluate(OVERLAP))
            if len(samples) in (3, 8):
                host.screenshot(path=f"{args.out}/results-notices-{label}-{len(samples)}.png")
            host.wait_for_timeout(200)
        notes = sorted({n for s in samples for n in s["notes"]})
        overlaps = sorted({o for s in samples for o in s["overlaps"]})
        badges = host.locator("[data-testid=results-badges]").inner_text() if host.locator("[data-testid=results-badges]").count() else ""
        results[label] = {"notices": notes, "overlaps": overlaps, "badges_on_results": badges.replace("\n", " / ")}
        print(f"{label}: notices seen {notes}; overlapping results content: {overlaps or 'none'}; badges on the results screen: {badges.replace(chr(10), ' / ') or 'none'}", flush=True)
        host.context.close()
        g.context.close()
    browser.close()
json.dump(results, open(f"{args.out}/notices.json", "w"), indent=1)
