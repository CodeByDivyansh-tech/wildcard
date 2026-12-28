import { Race } from "@toli/shared";
import { cn } from "../../lib/cn";

/** A circuit seen from above, with an arrow for the way round. */
export function TrackShape({ id, className }: { id: Race.TrackId; className?: string }) {
  const { pts, tan, start } = Race.TRACKS[id];
  const d = pts.filter((_, i) => i % 4 === 0).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(0)} ${p.z.toFixed(0)}`).join("") + "Z";
  const p = pts[start], t = tan[start];
  return (
    <svg viewBox="-160 -122 320 228" className={cn("h-9 w-11 shrink-0", className)} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="15" strokeLinejoin="round" />
      <path d="M-20 -24 L24 0 L-20 24 Z" fill="var(--accent)" stroke="currentColor" strokeWidth="7" strokeLinejoin="round" transform={`translate(${p.x} ${p.z}) rotate(${(Math.atan2(t.z, t.x) * 180) / Math.PI})`} />
    </svg>
  );
}
