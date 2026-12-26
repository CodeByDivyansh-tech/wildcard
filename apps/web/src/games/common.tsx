import type { ReactNode } from "react";
import { Avatar } from "../design/Avatar";
import { cn } from "../lib/cn";
import type { Player } from "../room/types";

/** A thin time bar that empties towards a server deadline. */
export function TimeBar({ deadline, now, total, tone = "accent", className }: { deadline: number; now: number; total: number; tone?: "accent" | "marigold" | "rani"; className?: string }) {
  const left = Math.max(0, deadline - now);
  const frac = total > 0 ? Math.min(1, left / total) : 0;
  const urgent = left < 5000;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-3", className)} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
      <div
        className="h-full rounded-full transition-[width] duration-200 ease-linear"
        style={{ width: `${frac * 100}%`, background: urgent ? "var(--marigold)" : tone === "rani" ? "var(--rani)" : tone === "marigold" ? "var(--marigold)" : "var(--accent)" }}
      />
    </div>
  );
}

export function secondsLeft(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** A player row used in game side panels. */
export function PlayerRow({ p, active, right, sub, className }: { p: Player; active?: boolean; right?: ReactNode; sub?: ReactNode; className?: string }) {
  const offline = !p.isBot && p.connection !== "online";
  return (
    <li className={cn("flex items-center gap-2.5 rounded-[14px] border-2 bg-surface px-2.5 py-2 transition-colors", active ? "border-accent" : "border-transparent", className)}>
      <Avatar face={p.face} color={p.color} size={34} ring={active} dimmed={offline} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold">
          {p.name}
          {p.isYou && <span className="ml-1 text-ink-3">(you)</span>}
        </div>
        <div className="truncate text-xs font-semibold text-ink-3">{offline ? "reconnecting…" : sub ?? (p.isBot ? "Computer" : " ")}</div>
      </div>
      {right}
    </li>
  );
}

export function StatusPill({ children, tone = "neutral" }: { children: ReactNode; tone?: "accent" | "neutral" | "marigold" | "rani" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[15px] font-extrabold",
        tone === "accent" ? "bg-accent text-accent-ink" : tone === "marigold" ? "bg-marigold text-marigold-ink" : tone === "rani" ? "bg-rani text-rani-ink" : "bg-surface-2 text-ink-2",
      )}
    >
      {children}
    </span>
  );
}
