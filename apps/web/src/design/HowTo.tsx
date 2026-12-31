import { useState, type ReactNode } from "react";
import { guideOf, type Guide, type PhoneWay, type Spot } from "../data/guides";
import { gameById, type GameId } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Modal, Segmented } from "./primitives";
import { isTouch } from "./SteerSettings";

type Tab = "play" | "controls" | "more";
const TABS: Record<Tab, string> = { play: "Basics", controls: "Controls", more: "Special" };

/**
 * How to play, for any game: the sheet that opens from the game page, the lobby
 * and the game itself. What it says comes from data/guides.ts.
 */
export function HowToSheet({ id, open, onClose, start = "play" }: { id: GameId; open: boolean; onClose: () => void; start?: Tab }) {
  const g = guideOf(id);
  if (!g) return null;
  // A phone held sideways is low and wide: the picture goes beside the words.
  const low = typeof window !== "undefined" && window.innerHeight <= 480 && window.innerWidth >= 640;
  return (
    <Modal open={open} onClose={onClose} wide={low} title={`How to play ${gameById(id).name}`}>
      <Sheet key={`${id}-${open}`} id={id} g={g} start={start} onClose={onClose} />
    </Modal>
  );
}

function Sheet({ id, g, start, onClose }: { id: GameId; g: Guide; start: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(start);
  return (
    <div className={cn("flex flex-col gap-4", tab === "controls" && "[@media(max-height:480px)]:sm:grid [@media(max-height:480px)]:sm:grid-cols-2")} data-testid="howto" data-game={id}>
      <Segmented label="Part of the guide" options={["play", "controls", "more"] as const} value={tab} onChange={setTab} format={(t) => TABS[t]} />
      {tab === "play" && <Basics g={g} />}
      {tab === "controls" && <Controls id={id} g={g} sheet />}
      {tab === "more" && <More g={g} />}
      <Button variant="primary" full onClick={onClose} className="[@media(max-height:480px)]:sm:col-span-2" data-testid="howto-done">
        Got it
      </Button>
    </div>
  );
}

/** A "?" for games that cover the top bar when the phone is held sideways. */
export const HelpSpot = ({ className }: { className: string }) => (
  <button type="button" onClick={() => window.dispatchEvent(new Event("wildcard:help"))} aria-label="How to play" className={cn("pointer-events-auto absolute z-10 grid place-items-center rounded-full", className)} data-testid="side-help">
    <Icon name="help" size={20} />
  </button>
);

/** The whole guide on a page, one part under the other. */
export function HowToPage({ id }: { id: GameId }) {
  const g = guideOf(id);
  if (!g) return null;
  return (
    <div className="flex flex-col gap-8" data-testid="howto-page" data-game={id}>
      <Basics g={g} />
      <Part title="Controls"><Controls id={id} g={g} /></Part>
      <More g={g} />
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-lg font-extrabold">{title}</h3>
      {children}
    </section>
  );
}
const Num = ({ n }: { n: number }) => <span className="font-display grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-ink">{n}</span>;

function Basics({ g }: { g: Guide }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-lg leading-snug font-bold" data-testid="howto-goal">{g.goal}</p>
      <ol className="flex flex-col gap-2.5" aria-label="Rules">
        {g.rules.map((line, i) => (
          <li key={line} className="flex gap-3">
            <Num n={i + 1} />
            <span className="text-base text-ink-2">{line}</span>
          </li>
        ))}
      </ol>
      <p className="flex items-start gap-3 rounded-card bg-marigold-soft px-3.5 py-3 text-base font-semibold text-marigold-text" data-testid="howto-win">
        <Icon name="trophy" size={20} className="mt-0.5 shrink-0" />
        <span><span className="sr-only">How to win: </span>{g.win}</span>
      </p>
    </div>
  );
}

function Controls({ id, g, sheet }: { id: GameId; g: Guide; sheet?: boolean }) {
  const [on, setOn] = useState<"phone" | "computer">(() => (isTouch() ? "phone" : "computer"));
  const { steer, runPads } = useSettings();
  // The way this phone is set to right now comes first.
  const now = id === "race" ? steer : id === "runner" && runPads ? "pads" : g.phone[0].id;
  const [way, setWay] = useState(now);
  const w = g.phone.find((p) => p.id === way) ?? g.phone[0];
  return (
    <div className={cn("flex flex-col gap-4", sheet && "[@media(max-height:480px)]:sm:contents")}>
      <Segmented label="Device" options={["phone", "computer"] as const} value={on} onChange={setOn} format={(v) => (v === "phone" ? "On a phone" : "On a computer")} />
      {on === "phone" ? (
        <div className={cn("flex flex-col gap-3", sheet && "[@media(max-height:480px)]:sm:col-span-2 [@media(max-height:480px)]:sm:grid [@media(max-height:480px)]:sm:grid-cols-2 [@media(max-height:480px)]:sm:gap-x-4")} data-testid="howto-phone">
          {g.phone.length > 1 && (
            <div className={cn("flex flex-wrap gap-2", sheet && "[@media(max-height:480px)]:sm:col-start-2 [@media(max-height:480px)]:sm:row-start-1")} role="group" aria-label="Ways to control it">
              {g.phone.map((p) => (
                <button key={p.id} type="button" aria-pressed={p === w} onClick={() => setWay(p.id)} className={cn("press h-11 rounded-full border px-4 text-sm font-bold", p === w ? "border-accent bg-accent text-accent-ink" : "border-line-strong bg-surface text-ink-2")} data-testid={`howto-way-${p.id}`}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <div className={cn(sheet && "[@media(max-height:480px)]:sm:col-start-1 [@media(max-height:480px)]:sm:row-span-3 [@media(max-height:480px)]:sm:row-start-1")}>
            <PhonePicture way={w} />
          </div>
          <ol className={cn("flex flex-col gap-2", sheet && "[@media(max-height:480px)]:sm:col-start-2")}>
            {w.lines.map((l, i) => {
              const drawn = w.spots.some((s) => s.n === i + 1);
              return (
                <li key={l} className="flex gap-3 text-base text-ink-2">
                  {drawn ? <Num n={i + 1} /> : <span className="grid h-6 w-6 shrink-0 place-items-center text-ink-3" aria-hidden>•</span>}
                  <span>{l}</span>
                </li>
              );
            })}
          </ol>
          {w.hold === "sideways" && <p className={cn("text-sm text-ink-3", sheet && "[@media(max-height:480px)]:sm:hidden")}>Hold the phone sideways.</p>}
        </div>
      ) : (
        <dl className={cn("grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3", sheet && "[@media(max-height:480px)]:sm:col-span-2")} data-testid="howto-computer">
          {g.computer.map((c) => (
            <div key={c.text} className="contents">
              <dt className="flex flex-wrap items-center gap-1.5">
                {c.keys.length ? c.keys.map((k) => <kbd key={k} className="font-display grid h-10 min-w-10 place-items-center rounded-[9px] border border-line-strong bg-surface px-2.5 text-base font-bold shadow-[0_3px_0_var(--line-strong)]">{k}</kbd>) : <Mouse />}
              </dt>
              <dd className="text-base text-ink-2">{c.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {g.tip && <p className={cn("text-sm text-ink-3", sheet && "[@media(max-height:480px)]:sm:col-span-2")}>{g.tip}</p>}
    </div>
  );
}

function More({ g }: { g: Guide }) {
  return (
    <div className="flex flex-col gap-6">
      {g.special.length > 0 && (
        <Part title="Good to know">
          <dl className="flex flex-col gap-3" data-testid="howto-special">
            {g.special.map((s) => (
              <div key={s.name}>
                <dt className="font-bold">{s.name}</dt>
                <dd className="text-base text-ink-2">{s.text}</dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
      {g.friends && (
        <Part title="With friends">
          <p className="text-base text-ink-2" data-testid="howto-friends">{g.friends}</p>
        </Part>
      )}
    </div>
  );
}

const Mouse = () => (
  <svg width="28" height="40" viewBox="0 0 28 40" className="mx-auto" role="img" aria-label="Mouse">
    <rect x="2" y="2" width="24" height="36" rx="12" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="2" />
    <path d="M3 15V14A11 11 0 0 1 14 3v12z" fill="var(--accent)" />
  </svg>
);

/** A small phone with the places you touch. The numbers are the lines under it. */
function PhonePicture({ way }: { way: PhoneWay }) {
  const wide = way.hold === "sideways", W = wide ? 320 : 170, H = wide ? 158 : 262, pad = 9;
  const X = (x: number) => pad + (x / 100) * (W - 2 * pad), Y = (y: number) => pad + (y / 100) * (H - 2 * pad), u = (W - 2 * pad) / 100;
  const badges: ReactNode[] = [];
  const draw = (s: Spot, i: number) => {
    const x = X(s.x), y = Y(s.y), badge = (bx: number, by: number) => s.n && badges.push(<g key={i} transform={`translate(${bx} ${by})`}><circle r="10" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" /><text y="4.5" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="var(--accent-ink)">{s.n}</text></g>);
    const line = { fill: "none", stroke: "#f7f1e2", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
    if (s.kind === "board") return <rect key={i} x={x - (s.w! * u) / 2} y={y - ((s.h! / 100) * (H - 2 * pad)) / 2} width={s.w! * u} height={(s.h! / 100) * (H - 2 * pad)} rx="8" fill="#3a4452" />;
    if (s.kind === "side") {
      const w = s.w! * u; badge(x, y + 34);
      return <g key={i}><rect x={x - w / 2 + 3} y={pad + 3} width={w - 6} height={H - 2 * pad - 6} rx="11" fill={s.text === "BRAKE" ? "#c4265c" : "#2f7d4f"} opacity=".5" /><text x={x} y={y + 14} textAnchor="middle" fontSize="17" fontWeight="800" fill="#f7f1e2">{s.text}</text></g>;
    }
    if (s.kind === "button") {
      const w = s.w! * u, h = s.round ? w : s.h ? (s.h / 100) * (H - 2 * pad) : w; badge(x + w / 2 - 3, y - h / 2 + 1);
      const long = s.text && s.text.length > 1, size = long ? Math.min(14, (w * 0.86) / (s.text!.length * 0.62)) : Math.min(24, w * 0.55);
      return <g key={i}><rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={s.round ? w / 2 : 7} fill="#f7f1e2" />{s.text && <text x={x} y={y + size * 0.36} textAnchor="middle" fontSize={size} fontWeight="800" fill="#1b1d22">{s.text}</text>}</g>;
    }
    if (s.kind === "stick") {
      badge(x + 24, y - 24);
      return <g key={i}><circle cx={x} cy={y} r="29" fill="rgb(247 241 226 / .16)" stroke="#f7f1e2" strokeWidth="2.5" /><circle cx={x} cy={y} r="12" fill="#f7f1e2" /><path d={`M${x - 24} ${y}l5-4v8zM${x + 24} ${y}l-5-4v8zM${x} ${y - 24}l-4 5h8zM${x} ${y + 24}l-4-5h8z`} fill="#f7f1e2" /></g>;
    }
    if (s.kind === "swipe") {
      badge(x + 24, y - 24); const a = 40;
      return <g key={i} {...line}><circle cx={x} cy={y} r="9" fill="#f7f1e2" />{[0, 90, 180, 270].map((r) => <path key={r} d={`M16 0H${a}m-9-8 9 8-9 8`} transform={`translate(${x} ${y}) rotate(${r})`} />)}</g>;
    }
    if (s.kind === "tap") {
      badge(x + 17, y - 17);
      return <g key={i}><circle cx={x} cy={y} r="18" fill="none" stroke="#ffb52b" strokeWidth="2" opacity=".6" /><circle cx={x} cy={y} r="10" fill="#ffb52b" /></g>;
    }
    if (s.kind === "drag") {
      const dx = (s.dx ?? 0) * u, dy = ((s.dy ?? 0) / 100) * (H - 2 * pad), l = Math.hypot(dx, dy) || 1, ax = dx / l, ay = dy / l, ex = x + dx, ey = y + dy; badge(x - ax * 20, y - ay * 20);
      return <g key={i} {...line} stroke="#ffb52b"><path d={`M${x} ${y}L${ex} ${ey}`} strokeDasharray="2 7" strokeWidth="4" /><path d={`M${ex - ax * 9 - ay * 8} ${ey - ay * 9 + ax * 8}L${ex} ${ey}L${ex - ax * 9 + ay * 8} ${ey - ay * 9 - ax * 8}`} strokeWidth="4" /><circle cx={x} cy={y} r="9" fill="#ffb52b" stroke="none" /></g>;
    }
    badge(x, y - 40); // tilt
    return <g key={i} {...line} stroke="#ffb52b" strokeWidth="4"><path d={`M${x - 26} ${y - 6}a30 30 0 0 1 52 0`} /><path d={`M${x - 26} ${y - 18}v13h13M${x + 26} ${y - 18}v13h-13`} /></g>;
  };
  const spots = way.spots.map(draw);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn("mx-auto block w-full", wide ? "max-w-[380px]" : "max-w-[176px] [@media(max-height:480px)]:sm:max-h-[190px]")} role="img" aria-label={`Picture of a phone held ${way.hold}: ${way.lines.join(" ")}`} data-testid="howto-picture" style={{ fontFamily: "var(--font-display)" }}>
      <rect x="1.5" y="1.5" width={W - 3} height={H - 3} rx="20" fill="#14171c" stroke="var(--line-strong)" strokeWidth="2" />
      <rect x={pad} y={pad} width={W - 2 * pad} height={H - 2 * pad} rx="12" fill="#26303c" />
      {spots}
      {badges}
    </svg>
  );
}
