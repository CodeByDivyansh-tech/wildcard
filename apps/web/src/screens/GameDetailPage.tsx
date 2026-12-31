import { useState, type ReactNode } from "react";
import { Challenge } from "@toli/shared";
import { Backdrop } from "../design/Backdrop";
import { Button } from "../design/Button";
import { Icon, type IconName } from "../design/Icon";
import { Heart } from "../design/PosterCard";
import { Poster } from "../design/Posters";
import { Suit } from "../design/Suit";
import { Segmented } from "../design/primitives";
import { catOf, gameById, minutesLabel, playersLabel, type GameId } from "../data/games";
import { toggleFavourite, useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { usePlayStats, fmtPlays } from "../lib/playStats";
import { useSettings } from "../lib/settings";
import { loadProfile } from "../room/RoomProvider";
import { HowToPage, HowToSheet } from "../design/HowTo";
import { goCreate } from "./Landing";
import { SiteFooter, SiteHeader } from "./layout";

const withProfile = (path: string) => navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);

/**
 * A game's own page: its card, what it is, one main way to play, and the
 * other ways listed under it. Only ways the game really has are shown, and
 * only facts there are.
 */
export function GameDetailPage({ id }: { id: GameId }) {
  const { t } = useSettings();
  const g = gameById(id);
  const cat = catOf(g);
  const store = useArcade();
  const plays = usePlayStats()?.plays[id];
  const [level, setLevel] = useState<"easy" | "medium" | "hard">("medium");
  const [help, setHelp] = useState(false);
  const fav = store.favourites.includes(id);
  const best = store.best[id];
  const soon = g.status === "soon";
  const has = (m: (typeof g.modes)[number]) => g.modes.includes(m);
  const challenge = g.partyKind === "challenge";

  const facts: Array<[IconName, string, string]> = [
    ["users", "Players", playersLabel(g)],
    ["clock", "Time", minutesLabel(g)],
    ["bolt", "Difficulty", g.difficulty],
  ];
  if (plays) facts.push(["play", "Plays", `${fmtPlays(plays)} ${plays === 1 ? "play" : "plays"}`]);
  if (best) facts.push(["trophy", "Your best on this device", `Your best: ${best.label}`]);

  return (
    <div className="on-art min-h-dvh">
      <Backdrop id={id} />
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-3 pt-2 pb-14 min-[390px]:px-5 min-[390px]:pt-4 md:pt-8">
        <button onClick={() => navigate("/games")} className="glass inline-flex h-11 items-center gap-1 rounded-full pr-4 pl-3 text-sm font-semibold text-ink-2 hover:text-ink">
          <Icon name="chevronLeft" size={16} /> {t("gamesPageTitle")}
        </button>
        {!soon && (
          <button onClick={() => setHelp(true)} className="glass float-right inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-ink-2 hover:text-ink" data-testid="detail-howto">
            <Icon name="help" size={18} /> How to play
          </button>
        )}
        <HowToSheet id={id} open={help} onClose={() => setHelp(false)} />

        {/* Phones: a small card beside the name, so the Play button is on the first screen. */}
        <div className="glass mt-1 grid grid-cols-[112px_minmax(0,1fr)] gap-x-4 gap-y-4 rounded-sheet p-3 min-[390px]:gap-y-6 min-[390px]:p-4 md:mt-3 md:p-8 md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-12 md:gap-y-5">
          <div className="self-start rounded-card border border-line-strong bg-white p-1.5 shadow-1 md:row-span-2 md:rounded-sheet md:p-2.5 md:shadow-2" data-testid="detail-poster">
            <Poster id={id} className="block aspect-[4/5] w-full rounded-control md:aspect-[3/4] md:rounded-card" />
          </div>
          <div className="flex items-start justify-between gap-3 self-center md:max-w-xl md:self-end">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: cat.text }}>
                <span style={{ color: cat.color, ["--suit-cut" as string]: "var(--bg)" }}>
                  <Suit family={g.family} size={16} />
                </span>
                {cat.label}
              </p>
              <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl md:text-4xl" data-testid="detail-title">
                {g.name}
              </h1>
              <p className="mt-1 text-base font-medium text-ink-2">{g.tagline}</p>
            </div>
            {!soon && (
              <button
                onClick={() => toggleFavourite(id)}
                aria-pressed={fav}
                aria-label={fav ? `Remove ${g.name} from favourites` : `Add ${g.name} to favourites`}
                className={cn("press grid h-11 w-11 shrink-0 place-items-center rounded-full border", fav ? "border-rani bg-rani-soft text-rani-text" : "border-line-strong bg-surface text-ink-2")}
                data-testid="detail-fav"
              >
                <Heart filled={fav} size={20} />
              </button>
            )}
          </div>

          <div className="col-span-2 flex min-w-0 flex-col gap-3.5 min-[390px]:gap-5 md:col-span-1">
            <p className="max-w-xl text-base text-ink-2 min-[390px]:text-lg">{g.blurb}</p>

            {soon ? (
              <p className="max-w-xl font-semibold">{g.name} is planned next. You can't play it yet.</p>
            ) : (
              <>
                <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm" data-testid="detail-facts">
                  {facts.map(([icon, label, value]) => (
                    <li key={label} className="inline-flex items-center gap-1.5">
                      <Icon name={icon} size={16} className="text-ink-3" />
                      <span className="sr-only">{label}: </span>
                      {value}
                    </li>
                  ))}
                </ul>

                <div className="flex max-w-xl flex-col gap-3" data-testid="detail-actions">
                  {has("solo") ? (
                    <Button variant="primary" size="lg" icon="play" full onClick={() => navigate(`/arcade/${id}`)} data-testid="play-solo">
                      Play now
                    </Button>
                  ) : (
                    <Button variant="primary" size="lg" icon="users" full onClick={() => goCreate(id)} data-testid="play-friends">
                      Play with friends
                    </Button>
                  )}

                  <ul className="divide-y divide-line overflow-hidden rounded-card border border-line-strong bg-surface" aria-label="Other ways to play">
                    {has("solo") && has("online") && (
                      <Way icon="users" title={challenge ? "Challenge friends" : "Play with friends"} body={challenge ? "Same challenge for everyone in a room" : "In a room, each on your own phone"} onClick={() => goCreate(id)} testid="play-friends" />
                    )}
                    {has("cpu") && (
                      <Way icon="bot" title="Play the computer" body="Pick how good it is" onClick={() => withProfile(`/quick/${id}?level=${level}`)} testid="play-cpu">
                        <Segmented label="Computer difficulty" options={["easy", "medium", "hard"] as const} value={level} onChange={setLevel} format={(v) => v[0].toUpperCase() + v.slice(1)} />
                      </Way>
                    )}
                    {has("trial") && <Way icon="clock" title="Time trial" body="Three laps alone against your own best run" onClick={() => navigate(`/arcade/${id}`)} testid="play-trial" />}
                    {has("local") && <Way icon="refresh" title="Share one phone" body="Two people, taking turns" onClick={() => navigate(`/arcade/${id}?local=1`)} testid="play-local" />}
                    {has("daily") && <Way icon="clock" title={id === "runner" ? "Today's run" : "Today's deal"} body={id === "runner" ? "The same rooftops for everyone today" : "The same cards for everyone today"} onClick={() => navigate(`/arcade/${id}?daily=1`)} testid="play-daily" />}
                    {has("party") && <Way icon="trophy" title={`Add to a ${t("partyShort")}`} body="Play it as one round of several" onClick={() => navigate(`/party?add=${id}`)} testid="add-party" />}
                  </ul>
                  {challenge && (
                    <p className="text-sm text-ink-3">
                      With friends or in a Game Party, this is a <b>challenge round</b>: {Challenge.CHALLENGE_GOAL[id as Challenge.ChallengeGame]} {Challenge.INTEGRITY_TEXT[Challenge.INTEGRITY[id as Challenge.ChallengeGame]]}
                    </p>
                  )}
                </div>

                <section className="mt-5 max-w-xl">
                  <h2 className="mb-4 text-2xl font-extrabold">How to play</h2>
                  <HowToPage id={id} />
                </section>
              </>
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** One other way to play: a full-width row you tap, with any setting it needs underneath. */
function Way({ icon, title, body, onClick, testid, children }: { icon: IconName; title: string; body: string; onClick: () => void; testid: string; children?: ReactNode }) {
  return (
    <li>
      <button onClick={onClick} data-testid={testid} className="flex min-h-16 w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-surface-2">
        <Icon name={icon} size={22} className="shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug font-bold">{title}</span>
          <span className="block text-sm text-ink-3">{body}</span>
        </span>
        <Icon name="chevronRight" size={18} className="shrink-0 text-ink-3" />
      </button>
      {children && <div className="px-4 pb-3.5">{children}</div>}
    </li>
  );
}
