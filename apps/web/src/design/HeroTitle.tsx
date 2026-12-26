import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { prefersReducedMotion } from "../three/support";

const COLOURS = ["#ff5c96", "#ffb52b", "#4fd3d6", "#9bdc86"];

/** Split into the letters a reader sees, so Hindi vowel signs stay with their letters. */
const letters = (s: string) => ("Segmenter" in Intl ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map((x) => x.segment) : [...s]);

/**
 * The headline. Its letters grow from thin to heavy as the page opens, and
 * thin out again under the pointer: the site's own font can do every weight
 * in between, so nothing is a picture. Under it, one line keeps changing who
 * the night is with. Screen readers get one plain sentence.
 */
export function HeroTitle() {
  const { t, lang, lowData } = useSettings();
  const box = useRef<HTMLHeadingElement>(null);
  const calm = lowData || prefersReducedMotion();
  const withWhom = t("heroWith").split("|");
  const [n, setN] = useState(0);

  useEffect(() => {
    if (calm) return;
    const id = setInterval(() => document.visibilityState === "visible" && setN((x) => x + 1), 2600);
    return () => clearInterval(id);
  }, [calm]);

  useEffect(() => {
    if (calm || !matchMedia("(hover: hover)").matches) return;
    let raf = 0, x = 0, y = 0;
    const spans = () => box.current?.querySelectorAll<HTMLElement>("[data-letter]") ?? [];
    const shape = () => {
      raf = 0;
      for (const s of spans()) {
        const r = s.getBoundingClientRect(), d = Math.hypot(x - (r.left + r.width / 2), (y - (r.top + r.height / 2)) * 1.3);
        const k = Math.max(0, 1 - d / (r.height * 1.35));
        s.style.fontWeight = String(Math.round(800 - 620 * k));
        s.style.translate = `0 ${(-0.05 * k).toFixed(3)}em`;
      }
    };
    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      if (scrollY < innerHeight) raf ||= requestAnimationFrame(shape);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => {
      removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, [calm, lang]);

  const i = n % withWhom.length;
  let at = 0;
  return (
    <h1 ref={box} className="text-center font-extrabold" data-testid="hero-title">
      <span className="sr-only">{t("heroTitle")}</span>
      <span aria-hidden className="hero-big block whitespace-nowrap">
        {t("heroBig")
          .split(" ")
          .map((w, wi) => (
            <span key={`${lang}-${wi}`} className={cn("inline-block", wi > 0 && "ml-[0.24em]")}>
              {letters(w).map((l, li) => (
                // The heavy copy underneath keeps each letter's place, so the line never jumps.
                <span key={li} className="hero-letter" data-l={l}>
                  <span data-letter className="hero-ink" style={{ animationDelay: `${at++ * 55}ms` }}>
                    {l}
                  </span>
                </span>
              ))}
            </span>
          ))}
      </span>
      <span aria-hidden className="hero-with relative block" data-testid="hero-with">
        <span key={`${lang}-${i}`} className="block whitespace-nowrap" style={{ color: COLOURS[i % COLOURS.length] }}>
          {withWhom[i].split(" ").map((w, wi) => (
            <span key={wi} className={cn("inline-block overflow-hidden pb-[0.14em] align-bottom", wi > 0 && "ml-[0.26em]")}>
              <span className={cn("inline-block", (n > 0 || !calm) && "hero-word")} style={{ animationDelay: `${(n ? 0 : 500) + wi * 70}ms` }}>
                {w}
              </span>
            </span>
          ))}
        </span>
      </span>
    </h1>
  );
}
