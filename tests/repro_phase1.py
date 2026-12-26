"""
Phase 1 reproductions: each audit issue observed the way a person would see it.

Runs unchanged against any build (old or new): it uses only what both builds
render (names on player tiles, room codes, visible text, aria labels), never
test hooks that were added together with a fix. For each scenario it records
what happened, whether the bug was present, and screenshots.

  python3 tests/repro_phase1.py --fast http://localhost:3100/ --out /tmp/repro-after
"""
import argparse, json, os, re, time
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument("--fast", default="http://localhost:3100/")
ap.add_argument("--chrome", default=os.environ.get("CHROME", "/usr/bin/google-chrome"))
ap.add_argument("--out", required=True)
ap.add_argument("--only", default="")
args = ap.parse_args()
BASE = args.fast.rstrip("/") + "/"
os.makedirs(args.out, exist_ok=True)
found = []


def scenario(key, issue, title):
    def wrap(fn):
        if args.only and key not in args.only.split(","):
            return fn
        try:
            obs = fn()
        except Exception as e:  # a scenario that can't run is recorded, never hidden
            obs = {"bug_present": None, "error": f"{type(e).__name__}: {str(e)[:300]}"}
        found.append({"key": key, "issue": issue, "title": title, **obs})
        print(f"{key} [{issue}] bug_present={obs.get('bug_present')}  {obs.get('seen', obs.get('error'))}", flush=True)
        return fn
    return wrap


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome, args=["--no-sandbox"])

    def person(w=390, h=844, mobile=True):
        c = browser.new_context(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        return c.new_page()

    def guest_if_asked(pg, name):
        try:
            pg.wait_for_url("**/guest**", timeout=4000)
        except Exception:
            return
        pg.fill("input", name)
        pg.click("button[type=submit]")

    def host_room(name, size=None, w=1280, h=820):
        pg = person(w, h, False)
        pg.goto(BASE)
        pg.evaluate("location.hash = '/create?game=snakes'")
        guest_if_asked(pg, name)
        pg.wait_for_url("**/create**")
        if size:
            pg.get_by_role("radiogroup").first.get_by_role("radio", name=str(size), exact=True).click()
        pg.click("button[type=submit]")
        pg.wait_for_selector("[data-testid=room-code]", timeout=15000)
        return pg, pg.get_attribute("[data-testid=room-code]", "data-code")

    def join(code, name, pg=None):
        pg = pg or person()
        pg.goto(BASE + f"#/join/{code}")
        guest_if_asked(pg, name)
        return pg

    def seats(pg, name):
        # The server renames a second seat with the same name ("Bilal 2"), so count every tile that starts with it.
        return pg.locator(f"[data-player^='{name}']").locator("visible=true").count()

    def done(*pgs):
        for pg in pgs:
            try:
                pg.context.close()
            except Exception:
                pass

    @scenario("P1", "1.17", "The same person opens the invite link in a second tab of the same browser")
    def p1():
        a, code = host_room("Asha")
        b = join(code, "Bilal")
        a.wait_for_function("() => document.querySelector(\"[data-player='Bilal']\")", timeout=15000)
        b2 = b.context.new_page()
        join(code, "Bilal", pg=b2)
        a.wait_for_timeout(4000)
        n = seats(a, "Bilal")
        a.screenshot(path=f"{args.out}/p1-host-lobby.png")
        b2.screenshot(path=f"{args.out}/p1-second-tab.png")
        done(a, b)
        return {"bug_present": n > 1, "seen": f"host sees {n} seat(s) named Bilal for one person"}

    @scenario("P2", "1.4", "A duplicated tab (same identity): what the older tab shows")
    def p2():
        a, code = host_room("Asha")
        b = join(code, "Bilal")
        a.wait_for_function("() => document.querySelector(\"[data-player='Bilal']\")", timeout=15000)
        # window.open from the page copies its session storage, so both builds treat this as the same person.
        with b.context.expect_page() as info:
            b.evaluate("window.open(location.href)")
        b2 = info.value
        b2.wait_for_load_state()
        b2.wait_for_timeout(5000)
        told = "another tab" in b.inner_text("body")
        n = seats(a, "Bilal")
        # Is the older tab stranded? Try to use it: does its Ready button change anything for the host?
        before = a.inner_text("body")
        rb = b.locator("[data-testid=ready]").locator("visible=true")
        acted = False
        if rb.count():
            try:
                rb.first.click(timeout=2000)
                acted = True
            except Exception:
                pass
        a.wait_for_timeout(1500)
        changed = a.inner_text("body") != before
        b.screenshot(path=f"{args.out}/p2-older-tab.png")
        shown = " / ".join(l for l in b.inner_text("body").split("\n") if l.strip())[:160]
        done(a, b)
        # The bug: the older tab isn't told the real reason (another tab took the seat).
        return {"bug_present": not told, "seen": f"older tab told 'open in another tab'={told}; host seats named Bilal={n}; older tab shows: {shown}"}

    @scenario("P3", "1.3+1.20", "A newcomer opens a full 2-seat room: by the invite link, and by a link copied from the address bar")
    def p3():
        f, code = host_room("Farah", size=2)
        g = join(code, "Gopal")
        f.wait_for_function("() => document.querySelector(\"[data-player^='Gopal']\")", timeout=15000)
        texts = {}
        for how, path in (("invite", f"#/join/{code}"), ("address-bar", f"#/room/{code}")):
            x = person()
            x.goto(BASE + path)
            guest_if_asked(x, "Dev")
            x.wait_for_function("() => /full/i.test(document.body.innerText)", timeout=15000)
            body = x.inner_text("body")
            texts[how] = " / ".join(l for l in body.split("\n") if l.strip())[:220]
            x.screenshot(path=f"{args.out}/p3-full-room-{how}.png")
            done(x)
        done(f, g)
        wrong_story = any("took your seat" in t for t in texts.values())
        wrong_count = any("(8 players)" in t for t in texts.values())  # the room had 2 seats
        impossible_advice = any("raise the limit" in t for t in texts.values())  # no host control exists for this
        return {"bug_present": wrong_story or wrong_count or impossible_advice,
                "seen": f"wrong story={wrong_story}; says 8 players for a 2-seat room={wrong_count}; advises raising the limit={impossible_advice} | " + " || ".join(f"{k}: {v}" for k, v in texts.items())}

    @scenario("P4", "1.6", "The host taps the remove control on a player once")
    def p4():
        a, code = host_room("Asha")
        c = join(code, "Chitra")
        a.wait_for_function("() => document.querySelector(\"[data-player='Chitra']\")", timeout=15000)
        a.wait_for_timeout(2500)  # let the new tile's entrance animation finish before measuring
        tile = a.locator("[data-player='Chitra']").first
        btn = tile.locator("button").last
        box = btn.bounding_box()
        a.screenshot(path=f"{args.out}/p4-before-tap.png")
        btn.click()
        a.wait_for_timeout(2000)
        dialog = a.get_by_role("dialog").locator("visible=true").count() > 0
        still = seats(a, "Chitra") > 0
        a.screenshot(path=f"{args.out}/p4-after-one-tap.png")
        done(a, c)
        return {"bug_present": (not still) and not dialog,
                "seen": f"control {box['width']:.0f}×{box['height']:.0f} px; after one tap: confirmation shown={dialog}, Chitra still in room={still}"}

    @scenario("P5", "1.18", "A guest's connection drops 1 s after joining, for 3 s")
    def p5():
        a, code = host_room("Asha")
        i = join(code, "Isha")
        a.wait_for_function("() => document.querySelector(\"[data-player='Isha']\")", timeout=15000)
        i.wait_for_timeout(1000)
        i.context.set_offline(True)
        i.wait_for_timeout(3000)
        i.context.set_offline(False)
        t0 = time.time()
        back = False
        while time.time() - t0 < 40:
            body = i.inner_text("body")
            if code in body and "Connection lost" not in body and "Reconnecting" not in body and i.locator("[data-player='Isha']").count():
                back = True
                break
            i.wait_for_timeout(500)
        i.screenshot(path=f"{args.out}/p5-after-drop.png")
        msg = [l for l in i.inner_text("body").split("\n") if l.strip()][:3]
        done(a, i)
        return {"bug_present": not back, "seen": f"back in the lobby={back} after {time.time() - t0:.0f}s; screen: {' / '.join(msg)}"}

    @scenario("P6", "1.5+1.7", "The host looks for 'make host' and 'close room for everyone'")
    def p6():
        a, code = host_room("Asha")
        c = join(code, "Chitra")
        a.wait_for_function("() => document.querySelector(\"[data-player='Chitra']\")", timeout=15000)
        # Open whatever per-player control exists (new: a menu; old: the ✕ would remove, so don't press it).
        menu = a.locator("[data-player='Chitra'] [aria-label*='ptions'], [data-player='Chitra'] [data-testid=player-menu]")
        make_host = False
        if menu.count():
            menu.first.click()
            a.wait_for_timeout(500)
            make_host = a.get_by_text(re.compile(r"Make .*host")).locator("visible=true").count() > 0
            a.screenshot(path=f"{args.out}/p6-player-menu.png")
            a.keyboard.press("Escape")
            a.wait_for_timeout(300)
        leave = a.locator("[data-testid=leave-room]")
        (leave if leave.count() else a.get_by_role("button", name="Leave")).first.click()
        a.wait_for_timeout(600)
        close_room = a.get_by_text("Close room for everyone").locator("visible=true").count() > 0
        a.screenshot(path=f"{args.out}/p6-leave-dialog.png")
        done(a, c)
        return {"bug_present": not (make_host and close_room), "seen": f"'Make host' offered={make_host}; 'Close room for everyone' offered={close_room}"}

    browser.close()

json.dump(found, open(f"{args.out}/repro.json", "w"), indent=1)
print(json.dumps([(f["key"], f["bug_present"]) for f in found]))
