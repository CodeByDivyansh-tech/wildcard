import { useMemo, useState } from "react";
import { Icon } from "../design/Icon";
import { PosterCard, PosterRow } from "../design/PosterCard";
import { Featured } from "../design/Featured";
import { FAMILIES, GAMES, MODE_HELP, MODE_LABEL, gameById, type Family, type GameMeta, type Mode } from "../data/games";
import { useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { usePlayStats } from "../lib/playStats";
import { useSettings } from "../lib/settings";
import { useRoom } from "../room/RoomProvider";
import { SiteFooter, SiteHeader } from "./layout";

type PlayerFilter = "any" | "1" | "2" | "3-4" | "5+";

const fits = (g: GameMeta, p: PlayerFilter) => {
  if (p === "any") return true;
  if (p === "1") return g.modes.includes("solo") || g.modes.includes("cpu");
  const [lo, hi] = p === "2" ? [2, 2] : p === "3-4" ? [3, 4] : [5, 12];
  return g.minPlayers <= hi && g.maxPlayers >= lo && (!g.exact || g.exact.some((n) => n >= lo && n <= hi));
};

/**
 * The arcade: every game as a cover, in rows you scroll sideways, with
 * search and filters. Rows come from real facts only: what the game is, how
 * it can be played, what you played on this device, and real play counts
 * from the server (only shown when there are any).
 */
export function ArcadePage() {
  const { t } = useSettings();
  const store = useArcade();
  const stats = usePlayStats();
  const room = useRoom();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"all" | Family>("all");
  const [mode, setMode] = useState<"all" | Mode>("all");
  const [players, setPlayers] = useState<PlayerFilter>("any");
  const filtering = q.trim() !== "" || cat !== "all" || mode !== "all" || players !== "any";

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    return GAMES.filter(
      (g) =>
        (!term || g.name.toLowerCase().includes(term) || g.tagline.toLowerCase().includes(term) || FAMILIES[g.family].label.toLowerCase().includes(term)) &&
        (cat === "all" || g.family === cat) &&
        (mode === "all" || g.modes.includes(mode)) &&
        fits(g, players),
    );
  }, [q, cat, mode, players]);

  const live = GAMES.filter((g) => g.status === "live");
  const plays = stats?.plays ?? {};
  const totalPlays = Object.values(plays).reduce((a, b) => a + (b ?? 0), 0);
  const popular = live.filter((g) => (plays[g.id] ?? 0) > 0).sort((a, b) => (plays[b.id] ?? 0) - (plays[a.id] ?? 0));
  const recent = store.recent.map((r) => gameById(r.id)).filter((g) => g && g.status === "live");
  const favs = store.favourites.map((id) => gameById(id)).filter(Boolean);
  const progress = Object.values(store.progress).filter(Boolean);
  const byFamily = (f: Family) => live.filter((g) => g.family === f);
  const NEW = ["pool", "runner", "freecell", "golf", "tiles", "memory"].map((id) => gameById(id as GameMeta["id"]));

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto flex max-w-6xl flex-col gap-9 px-5 pt-4 pb-14" data-testid="arcade">
        <div className="flex flex-col gap-4">
          <div>
            <div className="eyebrow mb-1">Arcade</div>
            <h1 className="text-2xl leading-tight font-extrabold sm:text-3xl">Pick something to play</h1>
            <p className="text-ink-2">
              {live.length} games you can play right now: on your own, against the computer, with friends in a room, or as rounds of a Game Party.
            </p>
          </div>

          {room && (
            <button onClick={() => navigate(`/room/${room.code}`)} className="press flex items-center gap-3 rounded-card border-2 border-accent bg-accent-soft p-3 text-left" data-testid="continue-room">
              <Icon name="play" size={20} className="text-accent-text" />
              <span className="font-bold">
                Continue in room <span className="font-display tracking-[0.1em]">{room.code}</span>
              </span>
              <Icon name="chevronRight" size={18} className="ml-auto" />
            </button>
          )}

          {/* Search and filters */}
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-3 sm:p-4">
            <label className="flex h-12 items-center gap-2 rounded-control border-2 border-line bg-bg px-3 focus-within:border-ink">
              <Icon name="search" size={18} className="text-ink-3" />
              <span className="sr-only">Search games</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games" className="h-full min-w-0 flex-1 bg-transparent text-base font-semibold outline-none" data-testid="arcade-search" />
              {q && (
                <button onClick={() => setQ("")} aria-label="Clear search" className="grid h-8 w-8 place-items-center rounded-full hover:bg-surface-2">
                  <Icon name="x" size={16} />
                </button>
              )}
            </label>
            <Chips label="Category" value={cat} onChange={setCat} options={[["all", "All"], ...(Object.entries(FAMILIES) as Array<[Family, { label: string }]>).map(([k, v]) => [k, v.label] as [Family, string])]} color={(k) => (k === "all" ? undefined : FAMILIES[k as Family].color)} testid="filter-category" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Chips label="Players" value={players} onChange={setPlayers} options={[["any", "Any"], ["1", "Just me"], ["2", "2"], ["3-4", "3–4"], ["5+", "5+"]]} testid="filter-players" />
              <Chips label="How to play" value={mode} onChange={setMode} options={[["all", "Any"], ...(["solo", "cpu", "local", "online", "party"] as Mode[]).map((m) => [m, MODE_LABEL[m]] as [Mode, string])]} testid="filter-mode" />
            </div>
          </div>
        </div>

        {!filtering && (
          <div className="grid gap-4 md:grid-cols-[1.4fr_1fr] md:items-center" data-testid="row-featured">
            <Featured />
            <div className="hidden flex-col gap-2 md:flex">
              <div className="eyebrow">Featured</div>
              <p className="text-2xl font-bold">8 Ball Pool</p>
              <p className="text-ink-2">Friction, spin, cushions and pockets are simulated, the same on every screen. Break, pick up solids or stripes, and sink the 8 last.</p>
              <p className="text-sm text-ink-3">Solo practice · vs computer · 1 vs 1 · doubles · Game Party</p>
            </div>
          </div>
        )}

        {filtering ? (
          <section aria-label="Results" data-testid="arcade-results">
            <p className="mb-3 text-sm font-semibold text-ink-3" aria-live="polite">
              {results.length} game{results.length === 1 ? "" : "s"}
              {mode !== "all" ? ` · ${MODE_HELP[mode]}` : ""}
            </p>
            {results.length ? (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {results.map((g) => (
                  <li key={g.id} className="flex [&>div]:w-full">
                    <PosterCard game={g} plays={plays[g.id]} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-card border-2 border-dashed border-line p-6 text-center text-ink-2">No games match. Try fewer filters.</p>
            )}
          </section>
        ) : (
          <>
            {progress.length > 0 && (
              <PosterRow
                title="Continue playing"
                sub="Saved on this device"
                games={progress.map((p) => gameById(p!.game))}
                notes={Object.fromEntries(progress.map((p) => [p!.game, p!.label]))}
                testid="row-continue"
              />
            )}
            {recent.length > 0 && <PosterRow title="Recently played" sub="On this device" games={recent} plays={plays} testid="row-recent" />}
            {favs.length > 0 && <PosterRow title="Your favourites" sub="Saved on this device" games={favs} plays={plays} testid="row-favourites" />}
            {popular.length > 0 && (
              <PosterRow
                title="Popular games"
                sub={`From ${totalPlays.toLocaleString("en-IN")} real plays on this server since ${new Date(stats!.since).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                games={popular}
                plays={plays}
                testid="row-popular"
              />
            )}
            <PosterRow title="New in the arcade" sub="Added in this update" games={NEW} plays={plays} testid="row-new" />
            <PosterRow title="Board games" games={byFamily("board")} plays={plays} />
            <PosterRow title="Action games" games={byFamily("action")} plays={plays} />
            <PosterRow title="Party games" games={byFamily("party")} plays={plays} />
            <PosterRow title="Puzzles" games={byFamily("puzzle")} plays={plays} />
            <PosterRow title="Single player" sub="Play now, no room needed" games={live.filter((g) => g.modes.includes("solo"))} plays={plays} testid="row-solo" />
            <PosterRow title="Quick games" sub="Five minutes or less" games={live.filter((g) => g.minutes <= 5)} plays={plays} />
            <PosterRow title="Coming next" sub="Not playable yet" games={GAMES.filter((g) => g.status === "soon")} />
            <section className="rounded-card border border-line bg-surface p-5">
              <h2 className="font-display mb-2 text-lg font-extrabold">{t("partyShort")}: mix any of these</h2>
              <p className="mb-3 text-ink-2">Room games are played together. Solo games become challenge rounds: everyone plays the same challenge, the server checks every result, and places turn into Party Points.</p>
              <button onClick={() => navigate("/party")} className="press lip-rani inline-flex h-11 items-center gap-2 rounded-control bg-rani px-4 font-bold text-rani-ink">
                <Icon name="trophy" size={18} /> {t("buildParty")}
              </button>
            </section>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

function Chips<T extends string>({ label, value, onChange, options, color, testid }: { label: string; value: T; onChange: (v: T) => void; options: Array<[T, string]>; color?: (k: T) => string | undefined; testid?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-semibold text-ink-3">{label}</span>
      <div role="radiogroup" aria-label={label} className="scroll-soft -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" data-testid={testid}>
        {options.map(([k, l]) => (
          <button
            key={k}
            role="radio"
            aria-checked={value === k}
            onClick={() => onChange(k)}
            data-value={k}
            className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-2 px-3 text-xs font-bold", value === k ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface text-ink-2 hover:border-line-strong")}
          >
            {color?.(k) && <span className="h-2 w-2 rounded-full" style={{ background: color(k) }} aria-hidden />}
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
