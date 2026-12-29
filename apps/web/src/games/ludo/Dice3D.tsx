import { useEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";

const PIPS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

// Cube faces: front 1, back 6, right 3, left 4, top 2, bottom 5 (opposites add to 7).
const FACE_TRANSFORM: Record<number, string> = {
  1: "rotateY(0deg)",
  6: "rotateY(180deg)",
  3: "rotateY(90deg)",
  4: "rotateY(-90deg)",
  2: "rotateX(90deg)",
  5: "rotateX(-90deg)",
};
// Cube rotation that brings face n to the front.
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };

/**
 * A real 3D die in CSS: six faces with pips, tumbling to the number the
 * server rolled. `rollKey` changes on every roll so the die spins even when
 * the same number comes up twice.
 */
export function Dice3D({ value, rollKey, size = 76, onRoll, enabled, label }: { value: number | null; rollKey: number; size?: number; onRoll?: () => void; enabled?: boolean; label: string }) {
  const [spin, setSpin] = useState({ x: -20, y: 25 });
  const turns = useRef(0);
  const [rolling, setRolling] = useState(false);
  useEffect(() => {
    if (!value) return;
    turns.current += 2;
    const [x, y] = SHOW[value];
    setRolling(true);
    setSpin({ x: x + 360 * turns.current, y: y + 360 * turns.current });
    const t = window.setTimeout(() => setRolling(false), 720);
    return () => window.clearTimeout(t);
  }, [rollKey, value]);

  const half = size / 2;
  return (
    <button
      type="button"
      onClick={enabled ? onRoll : undefined}
      aria-disabled={!enabled}
      aria-label={label}
      data-testid="dice"
      className={cn(
        "group relative grid place-items-center rounded-[22px] p-3 outline-offset-4 transition-transform",
        enabled ? "press cursor-pointer hover:-translate-y-0.5" : "cursor-default",
      )}
      style={{ perspective: 600, width: size + 28, height: size + 28 }}
    >
      {enabled && <span className="absolute inset-0 rounded-[22px] border-2 border-accent anim-pulse" aria-hidden />}
      {/* Its shadow on the table */}
      <span
        className="pointer-events-none absolute rounded-full"
        style={{ width: size * 0.98, height: size * 0.3, bottom: 5, background: "radial-gradient(closest-side, rgb(20 12 4 / .42), rgb(20 12 4 / .16) 60%, transparent)" }}
        aria-hidden
      />
      <div className={cn("relative", rolling && "anim-toss")} style={{ width: size, height: size, transformStyle: "preserve-3d" }}>
        <div
          className="absolute inset-0"
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(${spin.x}deg) rotateY(${spin.y}deg)`,
            transition: rolling ? "transform 700ms cubic-bezier(0.2, 0.75, 0.25, 1)" : "transform 200ms ease",
          }}
        >
          {/* A core just inside the faces closes the gaps at the rounded corners. */}
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={`c${n}`} className="absolute rounded-[10%]" style={{ inset: "3%", background: "#d9cbab", transform: `${FACE_TRANSFORM[n]} translateZ(${half * 0.94}px)`, backfaceVisibility: "hidden" }} />
          ))}
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="absolute inset-0 rounded-[17%]"
              style={{
                transform: `${FACE_TRANSFORM[n]} translateZ(${half}px)`,
                background: "radial-gradient(circle at 34% 26%, #fffdf6 0%, #f8f2e2 42%, #ebe0c6 78%, #dccca8 100%)",
                backfaceVisibility: "hidden",
                boxShadow: "inset 0 0 0 1px rgb(120 92 48 / .18), inset 2px 3px 5px rgb(255 255 255 / .9), inset -3px -4px 7px rgb(116 84 36 / .28)",
              }}
            >
              <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
                {PIPS[n].map(([x, y], i) => {
                  const r = n === 1 ? 13 : 9.6;
                  return (
                    <g key={i}>
                      {/* Drilled and painted: dark at the top, a thin line of light at the lower edge. */}
                      <circle cx={x + 0.8} cy={y + 1.4} r={r + 0.6} fill="#fffdf4" opacity="0.9" />
                      <circle cx={x} cy={y} r={r} fill={n === 1 ? "#a82318" : "#17130f"} />
                      <circle cx={x + r * 0.14} cy={y + r * 0.2} r={r * 0.78} fill={n === 1 ? "#d8402f" : "#33291f"} />
                    </g>
                  );
                })}
              </svg>
            </div>
          ))}
        </div>
      </div>
    </button>
  );
}
