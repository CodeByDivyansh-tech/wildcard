import { useRef, useState } from "react";
import { Challenge } from "@toli/shared";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { Heart } from "../design/PosterCard";
import { Poster } from "../design/Posters";
import { Segmented } from "../design/primitives";
import { MODE_HELP, MODE_LABEL, catOf, gameById, minutesLabel, playersLabel, type GameId } from "../data/games";
import { toggleFavourite, useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { usePlayStats, fmtPlays } from "../lib/playStats";
import { useSettings } from "../lib/settings";
import { loadProfile } from "../room/RoomProvider";
import { HowToPlay } from "./GameLibrary";
import { goCreate } from "./Landing";
import { SiteFooter, SiteHeader } from "./layout";

const withProfile = (path: string) => navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);

/**
 * A game's own page: big cover, what it is, how many can play, how long,
 * how hard, how to play, and only the buttons for modes the game really has.
 */
export function GameDetailPage({ id }: { id: GameId }) {
  const { t } = useSettings();
  const g = gameById(id);
  const cat = catOf(g);
  const store = useArcade();
  const stats = usePlayStats();
  const [level, setLevel] = useState<"easy" | "medium" | "hard">("medium");
  const fav = store.favourites.includes(id);
  const best = store.best[id];
  const soon = g.status === "soon";
  const plays = stats?.plays[id];
  const has = (m: (typeof g.modes)[number]) => g.modes.includes(m);
  const tilt = useRef<HTMLDivElement>(null);

  const onMove = (e: React.PointerEvent) => {
    const el = tilt.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = el.getBoundingClientRect();
    const nx = (e.clientX - b.left) / b.width - 0.5, ny = (e.clientY - b.top) / b.height - 0.5;
    el.style.transform = `rotateY(${nx * 14}deg) rotateX(${-ny * 12}deg)`;
  };

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <div className="border-b border-line bg-bg-2">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-8 md:grid-cols-[320px_1fr] md:py-12">
          <div className="mx-auto w-[220px] sm:w-[260px] md:w-[300px]" style={{ perspective: "900px" }} onPointerMove={onMove} onPointerLeave={() => tilt.current && (tilt.current.style.transform = "")}>
            <div ref={tilt} className="overflow-hidden rounded-sheet border border-line-strong bg-white p-2.5 shadow-2 transition-transform duration-200 ease-out" data-testid="detail-poster">
              <Poster id={id} className="block aspect-[3/4] w-full rounded-card" />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <div>
              <button onClick={() => navigate("/games")} className="mb-2 inline-flex items-center gap-1 text-sm font-bold text-ink-2 hover:text-ink">
                <Icon name="chevronLeft" size={16} /> Arcade
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: cat.color, color: cat.ink }}>
                  {cat.label}
                </span>
                {soon ? (
                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-extrabold text-ink-2">NEXT PLANNED</span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-xs font-extrabold text-success">
                    <span className="h-1.5 w-1.5 rounded-full bg-success" /> LIVE
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-3xl leading-none font-extrabold sm:text-4xl" data-testid="detail-title">
                {g.name}
              </h1>
              <p className="mt-1 text-lg font-semibold text-ink-2">{g.tagline}</p>
            </div>
            <p className="max-w-xl text-ink-2">{g.blurb}</p>

            <dl className="grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ["Players", soon ? "—" : playersLabel(g)],
                ["Time", minutesLabel(g)],
                ["Difficulty", g.difficulty],
                ["Plays", plays ? fmtPlays(plays) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-control bg-surface p-2.5">
                  <dt className="text-xs font-medium text-ink-3">{k}</dt>
                  <dd className="text-sm leading-tight font-bold">{v}</dd>
                </div>
              ))}
            </dl>

            {!soon && (
              <div className="flex flex-wrap gap-1.5" aria-label="Ways to play" data-testid="detail-modes">
                {g.modes.map((m) => (
                  <span key={m} title={MODE_HELP[m]} className="rounded-control border border-line-strong bg-surface px-2.5 py-1 text-xs font-semibold text-ink-2">
                    {MODE_LABEL[m]}
                  </span>
                ))}
              </div>
            )}
            {best && (
              <p className="flex items-center gap-2 text-sm font-bold text-marigold-text">
                <Icon name="trophy" size={16} /> Your best on this device: {best.label}
              </p>
            )}

            {soon ? (
              <p className="max-w-xl rounded-card bg-surface p-4 text-ink-2">{g.name} is planned. It isn't playable yet, so there's nothing to start: no fake buttons.</p>
            ) : (
              <div className="flex max-w-xl flex-col gap-3" data-testid="detail-actions">
                <div className="flex flex-wrap gap-2">
                  {has("solo") && (
                    <Button variant="primary" size="lg" icon="play" onClick={() => navigate(`/arcade/${id}`)} data-testid="play-solo">
                      Play now
                    </Button>
                  )}
                  {has("daily") && (
                    <Button variant="outline" size="lg" icon="clock" onClick={() => navigate(`/arcade/${id}?daily=1`)} data-testid="play-daily">
                      Today's deal
                    </Button>
                  )}
                  {has("local") && (
                    <Button variant="outline" size="lg" icon="users" onClick={() => navigate(`/arcade/${id}?local=1`)} data-testid="play-local">
                      Play on one device
                    </Button>
                  )}
                </div>
                {has("cpu") && (
                  <div className="flex flex-col gap-2 rounded-card bg-surface p-3">
                    <span className="text-sm font-bold">Play vs computer</span>
                    <Segmented label="Computer difficulty" options={["easy", "medium", "hard"] as const} value={level} onChange={setLevel} format={(v) => v[0].toUpperCase() + v.slice(1)} />
                    <Button variant="primary" icon="bot" onClick={() => withProfile(`/quick/${id}?level=${level}`)} data-testid="play-cpu">
                      Start vs computer
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {has("online") && (
                    <Button variant={has("solo") ? "outline" : "primary"} icon="users" onClick={() => goCreate(id)} data-testid="play-friends">
                      {g.partyKind === "challenge" ? "Challenge friends" : "Play with friends"}
                    </Button>
                  )}
                  {has("party") && (
                    <Button variant="outline" icon="trophy" onClick={() => navigate(`/party?add=${id}`)} data-testid="add-party">
                      {t("partyShort")}: add this game
                    </Button>
                  )}
                  <button
                    onClick={() => toggleFavourite(id)}
                    aria-pressed={fav}
                    className={cn("press inline-flex h-12 items-center gap-2 rounded-control border-2 px-4 font-bold", fav ? "border-marigold bg-marigold-soft text-marigold-text" : "border-line-strong bg-surface")}
                    data-testid="detail-fav"
                  >
                    <Heart filled={fav} /> {fav ? "Favourite" : "Add to favourites"}
                  </button>
                </div>
                {g.partyKind === "challenge" && (
                  <p className="text-sm text-ink-3">
                    With friends or in a Game Party, this is a <b>challenge round</b>: {Challenge.CHALLENGE_GOAL[id as Challenge.ChallengeGame]} {Challenge.INTEGRITY_TEXT[Challenge.INTEGRITY[id as Challenge.ChallengeGame]]}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {!soon && (
        <main className="mx-auto max-w-3xl px-5 py-10">
          <h2 className="font-display mb-4 text-2xl font-extrabold">How to play</h2>
          <HowToPlay game={g} />
        </main>
      )}
      <SiteFooter />
    </div>
  );
}
