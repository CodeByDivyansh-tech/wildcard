import type { ReactNode } from "react";
import { Race } from "@toli/shared";
import { Icon } from "../../design/Icon";
import { Segmented } from "../../design/primitives";
import { cn } from "../../lib/cn";
import { kilometres, lapSeconds, PLACE_INFO, roughly, type Difficulty } from "./garage";
import { TrackShape } from "./TrackShape";

type Choice = Race.TrackId | "random";
const DOTS: Record<Difficulty, number> = { Easy: 1, Medium: 2, Hard: 3 };

function Level({ level }: { level: Difficulty }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((k) => (
          <span key={k} className={cn("h-2 w-2 rounded-full border border-current", k <= DOTS[level] && "bg-current")} />
        ))}
      </span>
      {level}
    </span>
  );
}
/** The picture of a place, taken in the race itself. */
export const placePicture = (p: Race.PlaceId) => `${import.meta.env.BASE_URL}tracks/${p}.webp`;

/** Choosing where to race: a picture of each place, how long it is, how hard, and which way round. */
export function TrackPicker({ value, onChange, random, disabled, extra }: { value: Choice; onChange: (v: Choice) => void; /** Offers "Surprise us" too. */ random?: boolean; disabled?: boolean; /** Something more on a card, such as your best time. */ extra?: (id: Race.TrackId) => ReactNode }) {
  const back = value !== "random" && Race.isReversed(value), place = value === "random" ? null : Race.placeOf(value);
  const id = (p: Race.PlaceId): Race.TrackId => (back ? `${p}-r` : p);
  const card = (p: Race.PlaceId) => {
    const on = place === p, info = PLACE_INFO[p];
    return (
      <button key={p} type="button" role="radio" aria-checked={on} aria-labelledby={`map-${p}`} aria-describedby={`map-${p}-about`} disabled={disabled} onClick={() => onChange(id(p))} data-place={p} className={cn("press flex overflow-hidden min-[560px]:flex-col rounded-card border-2 bg-surface text-left disabled:opacity-70", on ? "border-accent" : "border-line hover:border-line-strong")}>
        <span className="relative block w-[38%] shrink-0 bg-bg-2 min-[560px]:aspect-[16/9] min-[560px]:w-full">
          <img src={placePicture(p)} alt="" loading="lazy" decoding="async" width={480} height={270} className="absolute inset-0 h-full w-full object-cover" />
          <span className="absolute bottom-1.5 right-1.5 hidden rounded-control min-[560px]:block bg-[#171a1f]/80 p-1 text-[#f5f2e9]">
            <TrackShape id={id(p)} className="h-9 w-11" />
          </span>
          {on && (
            <span className="absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-accent text-accent-ink">
              <Icon name="check" size={18} />
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1 p-3">
          <span className="flex items-baseline justify-between gap-2">
            <span id={`map-${p}`} className="font-display text-base font-extrabold leading-tight">{Race.TRACK_NAMES[p]}</span>
            {extra?.(id(p))}
          </span>
          <span className="text-sm leading-snug text-ink-2">{info.about}</span>
          <span id={`map-${p}-about`} className="tabular mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs font-semibold text-ink-3">
            <span>{kilometres(p).toFixed(1)} km</span>
            <span>about {roughly(lapSeconds(p))} a lap</span>
            <Level level={info.level} />
          </span>
        </span>
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-3" data-testid="track-picker">
      <div role="radiogroup" aria-label="Circuit" className="flex flex-col gap-3">
        {random && (
          <button type="button" role="radio" aria-checked={value === "random"} disabled={disabled} onClick={() => onChange("random")} className={cn("press flex min-h-14 items-center gap-3 rounded-card border-2 bg-surface px-4 py-2 text-left disabled:opacity-70", value === "random" ? "border-accent" : "border-line hover:border-line-strong")}>
            <Icon name="shuffle" size={22} className="shrink-0" />
            <span>
              <span className="block font-bold">Surprise us</span>
              <span className="block text-sm text-ink-2">A different place each race, in either direction.</span>
            </span>
          </button>
        )}
        {([["Long routes", Race.LONG_PLACES], ["Short circuits", Race.SHORT_PLACES]] as const).map(([title, list]) => (
          <div key={title} role="presentation">
            <h4 className="mb-2 text-sm font-semibold text-ink-2">{title}</h4>
            <div role="presentation" className="grid grid-cols-1 min-[560px]:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {list.map(card)}
            </div>
          </div>
        ))}
      </div>
      {place && (
        <Segmented label="Direction" options={["normal", "reversed"] as const} value={back ? "reversed" : "normal"} onChange={(v) => onChange(v === "reversed" ? `${place}-r` : place)} format={(v) => (v === "normal" ? "Normal" : "Reversed")} disabled={disabled} />
      )}
    </div>
  );
}
