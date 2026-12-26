import { useMemo, useState } from "react";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { PosterCard, PosterRow } from "../design/PosterCard";
import { Suit } from "../design/Suit";
import { FAMILIES, GAMES, gameById, type Family, type GameId, type GameMeta } from "../data/games";
import { useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { SiteFooter, SiteHeader } from "./layout";

type Players = "any" | "1" | "2" | "3-4" | "5+";

const fits = (g: GameMeta, p: Players) => {
  if (p === "any") return true;
  if (g.status !== "live") return false;
  if (p === "1") return g.modes.includes("solo") || g.modes.includes("cpu");
  const [lo, hi] = p === "2" ? [2, 2] : p === "3-4" ? [3, 4] : [5, 12];
  return g.minPlayers <= hi && g.maxPlayers >= lo && (!g.exact || g.exact.some((n) => n >= lo && n <= hi));
};

interface Group {
  key: string;
  title: string;
  family?: Family;
  games: GameMeta[];
}

/** One or two people can play in different ways, so those lists are split by how. Bigger groups see games by family. */
function group(games: GameMeta[], players: Players): Group[] {
  if (players === "1")
    return [
      { key: "solo", title: "On your own", games: games.filter((g) => g.modes.includes("solo")) },
      { key: "cpu", title: "Against the computer", games: games.filter((g) => g.modes.includes("cpu") && !g.modes.includes("solo")) },
    ];
  if (players === "2")
    return [
      { key: "local", title: "Sharing one phone", games: games.filter((g) => g.modes.includes("local")) },
      { key: "online", title: "Each on your own phone", games: games.filter((g) => !g.modes.includes("local")) },
    ];
  return (Object.keys(FAMILIES) as Family[]).map((f) => ({ key: f, title: FAMILIES[f].label, family: f, games: games.filter((g) => g.family === f) }));
}

/**
 * The library. One question first, "How many of you?", then a search box.
 * Every game appears once. Your own games (saved, favourites, recent) come
 * first, from this device only.
 */
export function ArcadePage({ start = "any" }: { /** Play solo on the homepage opens the library already set to one player. */ start?: Players }) {
  const { t } = useSettings();
  const store = useArcade();
  const [q, setQ] = useState("");
  const [players, setPlayers] = useState<Players>(start);
  const term = q.trim().toLowerCase();

  const found = useMemo(
    () => GAMES.filter((g) => (!term || [g.name, g.tagline, FAMILIES[g.family].label].some((x) => x.toLowerCase().includes(term))) && fits(g, players)),
    [term, players],
  );
  const groups = group(found, players).filter((g) => g.games.length);

  // Yours: a game in progress, then favourites, then what you played last.
  const notes: Partial<Record<GameId, string>> = {};
  store.recent.forEach((r) => (notes[r.id] = "Played lately"));
  store.favourites.forEach((id) => (notes[id] = "Favourite"));
  Object.values(store.progress).forEach((p) => p && (notes[p.game] = p.label));
  const rank = (id: GameId) => (store.progress[id] ? 0 : store.favourites.includes(id) ? 1 : 2);
  const yours = (Object.keys(notes) as GameId[]).filter((id) => gameById(id)?.status === "live").sort((a, b) => rank(a) - rank(b));

  const count = found.filter((g) => g.status === "live").length;

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-5 pt-6 pb-14 md:pt-10" data-testid="arcade">
        <div className="flex flex-col gap-5">
          <h1 className="text-3xl font-extrabold">{t("gamesPageTitle")}</h1>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px] md:items-end">
            <div className="flex min-w-0 flex-col gap-2">
              <span className="text-base font-semibold" id="players-label">
                {t("howManyPlaying")}
              </span>
              <div role="radiogroup" aria-labelledby="players-label" className="grid grid-cols-5 gap-1.5 sm:flex sm:gap-2" data-testid="filter-players">
                {(
                  [
                    ["any", t("anyNumber")],
                    ["1", t("justMe")],
                    ["2", "2"],
                    ["3-4", "3–4"],
                    ["5+", "5+"],
                  ] as Array<[Players, string]>
                ).map(([k, label]) => (
                  <button
                    key={k}
                    role="radio"
                    aria-checked={players === k}
                    data-value={k}
                    onClick={() => setPlayers(k)}
                    className={cn("h-12 rounded-control px-1 text-sm leading-tight font-semibold sm:min-w-20 sm:px-4 sm:text-base", players === k ? "bg-primary text-primary-ink" : "bg-surface text-ink-2 hover:text-ink")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex h-12 items-center gap-2 rounded-control border-2 border-line-strong bg-surface pl-3 focus-within:border-ink">
              <Icon name="search" size={18} className="text-ink-3" />
              <span className="sr-only">Search games</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-ink-3" data-testid="arcade-search" />
              {q && (
                <button onClick={() => setQ("")} aria-label="Clear search" className="grid h-11 w-11 place-items-center rounded-full hover:bg-surface-2">
                  <Icon name="x" size={16} />
                </button>
              )}
            </label>
          </div>
        </div>

        {!term && players === "any" && yours.length > 0 && <PosterRow title="Your games" sub="Remembered on this device" games={yours.slice(0, 8).map(gameById)} notes={notes} testid="row-yours" />}

        <div className="flex flex-col gap-10" data-testid="arcade-results">
          <p className="sr-only" aria-live="polite">
            {count} game{count === 1 ? "" : "s"}
          </p>
          {groups.map((g) => (
            <section key={g.key} aria-labelledby={`group-${g.key}`} data-group={g.key} className="flex flex-col gap-4">
              <h2 id={`group-${g.key}`} className="flex items-center gap-2.5 text-xl font-bold">
                {g.family && (
                  <span style={{ color: FAMILIES[g.family].color, ["--suit-cut" as string]: "var(--bg)" }}>
                    <Suit family={g.family} size={22} />
                  </span>
                )}
                {g.title}
              </h2>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {g.games.map((x) => (
                  <li key={x.id} className="flex [&>div]:w-full">
                    <PosterCard game={x} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!groups.length && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-lg">No game matches{term ? ` "${q.trim()}"` : ""}.</p>
              <Button
                variant="outline"
                onClick={() => {
                  setQ("");
                  setPlayers("any");
                }}
              >
                Show every game
              </Button>
            </div>
          )}
        </div>

        <section className="flex flex-col items-start gap-3 rounded-sheet bg-rani-soft p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-xl font-bold">Can't pick one?</h2>
            <p className="text-ink-2">Play two to six of them in a row and crown one champion.</p>
          </div>
          <Button variant="party" size="lg" icon="trophy" onClick={() => navigate("/party")}>
            {t("buildParty")}
          </Button>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
