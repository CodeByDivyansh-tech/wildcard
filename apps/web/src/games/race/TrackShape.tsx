import { useMemo } from "react";
import { Race } from "@toli/shared";
import { cn } from "../../lib/cn";

/** A circuit seen from above, with an arrow for the way round. */
export function TrackShape({ id, className }: { id: Race.TrackId; className?: string }) {
  const { box, d, at, k } = useMemo(() => {
    const { pts, tan, start } = Race.TRACKS[id], xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    // Drawn in the same line weight whatever the size of the place.
    const k = Math.max((x1 - x0) / 280, (z1 - z0) / 215), pad = 16 * k, p = pts[start], t = tan[start];
    return {
      k,
      box: `${x0 - pad} ${z0 - pad} ${x1 - x0 + pad * 2} ${z1 - z0 + pad * 2}`,
      d: pts.filter((_, i) => i % 4 === 0).map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(0)} ${q.z.toFixed(0)}`).join("") + "Z",
      at: `translate(${p.x} ${p.z}) rotate(${(Math.atan2(t.z, t.x) * 180) / Math.PI}) scale(${k})`,
    };
  }, [id]);
  return (
    <svg viewBox={box} className={cn("h-9 w-11 shrink-0", className)} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={15 * k} strokeLinejoin="round" />
      <path d="M-20 -24 L24 0 L-20 24 Z" fill="var(--accent)" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" transform={at} />
    </svg>
  );
}
