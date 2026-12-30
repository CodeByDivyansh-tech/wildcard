"""
Glass panels: the blur really is there, every word on them can be read (measured
on the pixels), and there is none where it would cost speed.

Run (servers as in the README):  python3 tests/e2e_glass.py [--only G2] [--shots DIR]
"""
import argparse, io, os, re, time, traceback
from PIL import Image
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--url", default="http://localhost:2567/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--shots", default="tests/shots-glass")
ap.add_argument("--only", default="")
args = ap.parse_args()
B = args.url.rstrip("/") + "/"
os.makedirs(args.shots, exist_ok=True)
GAMES = ["pool", "ludo", "race", "carrom", "snakes", "quiz", "imposter", "four", "clash", "runner", "freecell", "memory", "tiles", "golf", "rumble"]
IGNORED = ("favicon", "net::ERR_TUNNEL_CONNECTION_FAILED", "ERR_NAME_NOT_RESOLVED")
results, errors = [], []


def check(name):
    def wrap(fn):
        if args.only and not name.startswith(args.only + " "):
            return fn
        t0 = time.time()
        try:
            d = fn() or ""
            results.append(True)
            print(f"PASS  {name}  {d} ({time.time() - t0:.0f}s)", flush=True)
        except Exception as e:
            results.append(False)
            print(f"FAIL  {name}  {type(e).__name__}: {str(e)[:900]}", flush=True)
            traceback.print_exc()
        return fn
    return wrap


lin = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
lum = lambda p: sum(k * lin(v / 255) for k, v in zip((0.2126, 0.7152, 0.0722), p[:3]))
ratio = lambda a, b: (max(a, b) + 0.05) / (min(a, b) + 0.05)

# Every piece of text on screen: where it is, its colour and its size. Disabled buttons don't count.
TEXTS = """()=>{const out=[],c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
const rgb=(s)=>{c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data]};
const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
while(w.nextNode()){const n=w.currentNode;if(!n.data.trim())continue;const e=n.parentElement;if(e.closest('[disabled],[aria-hidden=true],.sr-only,script,style'))continue;const s=getComputedStyle(e);if(s.visibility==='hidden')continue;
const r=document.createRange();r.selectNodeContents(n);for(const b of r.getClientRects()){if(b.width<4||b.height<6||b.top<0||b.left<0||b.bottom>innerHeight||b.right>innerWidth)continue;
if(![[1,1],[b.width-1,1],[b.width/2,b.height/2],[1,b.height-1],[b.width-1,b.height-1]].every(([x,y])=>{const top=document.elementFromPoint(b.x+x,b.y+y);return top&&(e===top||e.contains(top)||top.contains(e))}))continue; // under a bar
out.push({t:n.data.trim().slice(0,40),x:b.x,y:b.y,w:b.width,h:b.height,c:rgb(s.color),px:parseFloat(s.fontSize),bold:+s.fontWeight>=700})}}return out}"""


def worst(pg):
    """The lowest contrast of any text on screen against the brightest and darkest of the pixels really behind it."""
    pg.add_style_tag(content="*{transition:none!important}.__bare *{color:transparent!important;-webkit-text-fill-color:transparent!important;caret-color:transparent!important}")
    pg.wait_for_timeout(150)
    texts = pg.evaluate(TEXTS)
    pg.evaluate("document.body.classList.add('__bare')")
    pg.wait_for_timeout(250)
    im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    pg.evaluate("document.body.classList.remove('__bare')")
    k = im.width / pg.viewport_size["width"]
    low = (99, "")
    for t in texts:
        box = im.crop((int(t["x"] * k), int(t["y"] * k), int((t["x"] + t["w"]) * k), int((t["y"] + t["h"]) * k))).resize((24, 6), Image.BOX)
        ls = sorted(lum(p) for p in box.getdata())
        big = t["px"] >= 24 or (t["px"] >= 18.6 and t["bold"])
        me = lum(t["c"])
        r = min(ratio(me, ls[2]), ratio(me, ls[-3])) * (1.5 if big else 1)  # large text needs 3:1, small text 4.5:1
        if r < low[0]:
            low = (r, t["t"])
    return low, len(texts)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])

    def person(w=390, h=844, theme="light", init="", **kw):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=w < 700, has_touch=w < 700, **kw)
        c.add_init_script(f"localStorage.setItem('toli.theme','{theme}');{init}")
        pg = c.new_page()
        pg.on("console", lambda m: m.type == "error" and not any(x in m.text for x in IGNORED) and errors.append(m.text[:300]))
        pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        return pg

    def room(pg, game):
        pg.goto(B + f"#/create?game={game}")
        pg.wait_for_url("**/guest**")
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        pg.wait_for_url("**/create**")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]")
        pg.wait_for_timeout(900)

    blur = lambda pg, sel: pg.evaluate("s=>getComputedStyle(document.querySelector(s)).backdropFilter", sel)

    @check("G1 bars and sheets are blurred for real: what scrolls behind them can't be read through them")
    def _():
        pg = person(1366, 820)
        pg.goto(B + "#/games")
        pg.wait_for_selector("[data-poster]")
        assert "blur(16px)" in blur(pg, "header"), blur(pg, "header")
        # On the pixels: a cover's fine detail under the bar is gone.
        pg.evaluate("scrollTo(0,420)")
        pg.wait_for_timeout(500)
        im = Image.open(io.BytesIO(pg.screenshot())).convert("L")
        rough = lambda y: sum(abs(im.getpixel((x, y)) - im.getpixel((x + 1, y))) for x in range(140, 640))
        under, open_ = max(rough(y) for y in (4, 58)), max(rough(y) for y in (76, 90, 104))
        assert under * 4 < open_, (under, open_)
        pg.locator("header [aria-label=Settings]").click()
        pg.wait_for_selector("[role=dialog]")
        assert "blur(24px)" in blur(pg, "[role=dialog]")
        box = pg.locator("[role=dialog]").bounding_box()
        assert box["y"] > 20 and box["height"] > 300, ("the sheet is stuck in the header", box)
        pg.context.close()
        pg = person()
        pg.goto(B + "#/games")
        pg.wait_for_selector("[data-testid=tab-bar]")
        assert "blur" in blur(pg, "[data-testid=tab-bar]")
        pg.context.close()
        return f"detail under the bar {under}, beside it {open_}"

    @check("G2 every word on every game's page can be read, light and dark, phone and laptop")
    def _():
        low = (99, "")
        n = 0
        for w, h in ((390, 844), (1366, 820)):
            for theme in ("light", "dark"):
                pg = person(w, h, theme)
                for g in GAMES:
                    pg.goto(B + f"#/game/{g}")
                    pg.wait_for_selector("[data-testid=detail-actions]")
                    pg.wait_for_function("document.querySelector('.backdrop img')?.complete")
                    pg.wait_for_timeout(700)
                    for y in (0, 500):
                        pg.evaluate("y=>scrollTo(0,y)", y)
                        pg.wait_for_timeout(200)
                        (r, t), k = worst(pg)
                        n += k
                        if r < low[0]:
                            low = (r, t, g, theme, w, y)
                        if r < 4.5:
                            print("     ", round(r, 2), t, g, theme, w, y, flush=True)
                            pg.screenshot(path=f"{args.shots}/low-{g}-{theme}-{w}-{y}.png")
                pg.context.close()
        assert low[0] >= 4.5, low
        return f"{n} texts, lowest {low[0]:.1f}: {low[1:]}"

    @check("G3 every word in a room and its sheets can be read, light and dark")
    def _():
        low = (99, "")
        for g in ("race", "rumble", "quiz", "carrom", "golf"):
            for theme in ("light", "dark"):
                pg = person(theme=theme)
                room(pg, g)
                for what in ("room", "lower", "sheet"):
                    if what == "lower":
                        pg.evaluate("scrollTo(0,9999)")
                    if what == "sheet":
                        pg.locator("[data-testid=open-options]").locator("visible=true").first.click()
                    pg.wait_for_timeout(500)
                    (r, t), _n = worst(pg)
                    if r < low[0]:
                        low = (r, t, g, theme, what)
                    if r < 4.5:
                        print("     ", round(r, 2), t, g, theme, what, flush=True)
                        pg.screenshot(path=f"{args.shots}/low-room-{g}-{theme}-{what}.png")
                pg.context.close()
        assert low[0] >= 4.5, low
        return f"lowest {low[0]:.1f}: {low[1:]}"

    @check("G4 solid panels in low-data mode, and no blur inside a running game")
    def _():
        pg = person(init="localStorage.setItem('toli.lowData','1');")
        pg.goto(B + "#/game/race")
        pg.wait_for_selector("[data-testid=detail-actions]")
        assert blur(pg, "header") == "none", blur(pg, "header")
        assert pg.locator("[data-testid=backdrop]").count() == 0, "a picture behind the page"
        pg.context.close()
        pg = person(844, 390, init="localStorage.setItem('toli.graphics','low');")
        pg.goto(B + "#/quick/race?level=easy")
        pg.wait_for_url("**/guest**")
        pg.fill("input", "Asha")
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=race-view]", timeout=60000)
        COUNT = "[...document.querySelectorAll('*')].filter(e=>getComputedStyle(e).backdropFilter!=='none').length"
        assert pg.evaluate(COUNT) == 0
        pg.context.close()

    @check("G5 the floating bar on phones never hides the end of a page, and nothing sticks out sideways")
    def _():
        for w, h in ((320, 640), (360, 740), (390, 844), (430, 932)):
            pg = person(w, h)
            for path in ("", "#/games", "#/game/rumble", "#/party"):
                pg.goto(B + path)
                pg.wait_for_selector("[data-testid=tab-bar]")
                pg.evaluate("scrollTo(0,document.body.scrollHeight)")
                pg.wait_for_timeout(400)
                sw = pg.evaluate("document.documentElement.scrollWidth")
                assert sw <= w + 1, (w, path, sw)
                f = pg.locator("footer a").last
                if f.count():
                    b, bar = f.bounding_box(), pg.locator("[data-testid=tab-bar]").bounding_box()
                    assert b["y"] + b["height"] <= bar["y"], (w, path, b, bar)
            pg.context.close()

    @check("G6 no errors on any page")
    def _():
        assert not errors, errors[:6]

    browser.close()
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
