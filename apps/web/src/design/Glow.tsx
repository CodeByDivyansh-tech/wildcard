import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Cards whose edge lights up near the pointer, each in its own colour. One
 * listener for the whole group (not one a card), and it only works while the
 * group is on screen. On touch screens the edge keeps a soft light instead.
 */
export function GlowGroup({ children, className, ...rest }: { children: ReactNode; className?: string } & Record<`data-${string}`, string>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let raf = 0, x = 0, y = 0;
    const place = () => {
      raf = 0;
      for (const c of el.querySelectorAll<HTMLElement>("[data-glow]")) {
        const r = c.getBoundingClientRect();
        c.style.setProperty("--gx", `${x - r.left}px`);
        c.style.setProperty("--gy", `${y - r.top}px`);
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      x = e.clientX;
      y = e.clientY;
      raf ||= requestAnimationFrame(place);
    };
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? addEventListener("pointermove", move, { passive: true }) : removeEventListener("pointermove", move)));
    io.observe(el);
    return () => {
      io.disconnect();
      removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div ref={ref} className={className} {...rest}>
      {children}
    </div>
  );
}

export const glow = (color: string, style?: CSSProperties) => ({ "data-glow": "", style: { ...style, ["--glow" as string]: color } as CSSProperties });
export const glowClass = (className?: string) => cn("glow-card", className);
