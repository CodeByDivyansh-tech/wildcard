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
      <div
        className="relative"
        style={{
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          transform: `rotateX(${spin.x}deg) rotateY(${spin.y}deg)`,
          transition: rolling ? "transform 700ms cubic-bezier(0.2, 0.75, 0.25, 1)" : "transform 200ms ease",
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div
            key={n}
            className="absolute inset-0 rounded-[18%] border border-black/10"
            style={{ transform: `${FACE_TRANSFORM[n]} translateZ(${half}px)`, background: "#f5f3ed", backfaceVisibility: "hidden", boxShadow: "inset 0 -6px 0 rgb(0 0 0 / 0.08)" }}
          >
            <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
              {PIPS[n].map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={n === 1 ? 13 : 10} fill={n === 1 ? "#ff786e" : "#242824"} />
              ))}
            </svg>
          </div>
        ))}
      </div>
    </button>
  );
}
