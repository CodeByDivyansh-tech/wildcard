import { useState } from "react";
import { checkCode } from "@toli/shared";
import { Button } from "../design/Button";
import { Hand } from "../design/Hand";
import { Icon } from "../design/Icon";
import { PosterCard } from "../design/PosterCard";
import { HandArt, Suit, WildCard } from "../design/Suit";
import { GAMES, gameById, type GameId } from "../data/games";
import { useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { FIRST_HAND, dealHand } from "../lib/deal";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile } from "../room/RoomProvider";
import { SiteFooter, SiteHeader } from "./layout";

export function goCreate(game?: GameId) {
  const path = game ? `/create?game=${game}` : "/create";
  navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);
}

/** Good picks for the situations friends are actually in. Every game here fits its situation. */
const PICKS = {
  pick2: ["pool", "four", "ludo", "carrom"],
  pickGang: ["quiz", "imposter", "race", "clash"],
  pick5: ["clash", "race", "four", "memory"],
  pick1: ["runner", "freecell", "golf", "tiles"],
} satisfies Record<string, GameId[]>;
type Pick = keyof typeof PICKS;

/**
 * Home. The first screen does three things: join, create, or start a party
 * with a ready hand of games. Below it: a few games for the situation you're
 * in, and how a night goes. The full library lives on /games.
 */
export function Landing() {
  const { t } = useSettings();
  const [code, setCode] = useState("");
  const checked = checkCode(code);
  const [hand, setHand] = useState<{ games: GameId[]; deal: number }>({ games: FIRST_HAND, deal: 0 });
  const [pick, setPick] = useState<Pick>("pickGang");
  const saved = Object.values(useArcade().progress).filter((p) => !!p);
  const live = GAMES.filter((g) => g.status === "live").length;

  return (
    <div className="min-h-dvh overflow-x-clip">
      <SiteHeader />
      <main>
        <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-8 px-5 pt-5 pb-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-10 md:pt-12 md:pb-16">
          <div className="flex flex-col gap-4 md:gap-5">
            <h1 className="max-w-[13ch] text-3xl font-extrabold sm:text-4xl" data-testid="hero-title">
              {t("heroTitle2")}
            </h1>
            <p className="max-w-md text-base text-ink-2">{t("heroBody2")}</p>
            <div className="flex max-w-md flex-col gap-3">
              <form
                className="flex items-center gap-2 rounded-card border-2 border-line-strong bg-surface p-1.5 pl-4 focus-within:border-ink"
                onSubmit={(e) => {
                  e.preventDefault();
                  navigate(checked.ok ? `/join/${checked.code}` : "/join");
                }}
              >
                <label htmlFor="hero-code" className="sr-only">
                  {t("codeLabel")}
                </label>
                <input
                  id="hero-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 7))}
                  placeholder={t("haveCode")}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className="font-display tabular h-11 min-w-0 flex-1 bg-transparent text-lg font-bold tracking-[0.12em] outline-none placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-3"
                />
                <Button type="submit" variant={checked.ok ? "primary" : "outline"} data-testid="cta-join">
                  {t("joinRoom")}
                </Button>
              </form>
              <Button variant="primary" size="lg" icon="plus" full onClick={() => goCreate()} data-testid="cta-create">
                {t("createRoom")}
              </Button>
            </div>
            {saved.length > 0 && (
              <div className="flex max-w-md flex-col gap-2" data-testid="home-continue">
                {saved.slice(0, 2).map((p) => (
                  <button key={p!.game} onClick={() => navigate(`/arcade/${p!.game}`)} className="press flex items-center gap-3 rounded-control bg-accent-soft px-4 py-2.5 text-left">
                    <Icon name="play" size={18} className="shrink-0 text-accent-text" />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <b>
                        {t("keepPlaying")}: {gameById(p!.game).name}
                      </b>{" "}
                      {p!.label}
                    </span>
                    <Icon name="chevronRight" size={18} className="shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* A Game Party, ready to play */}
          <div className="flex flex-col items-center gap-1 text-center">
            <Hand games={hand.games} deal={hand.deal} />
            <h2 className="mt-1 text-xl font-bold">{t("handTitle")}</h2>
            <p className="max-w-sm text-sm text-ink-2" aria-live="polite">
              {t("handBody", { games: hand.games.map((g) => gameById(g).name).join(", ") })}
            </p>
            <div className="mt-3 flex w-full max-w-md gap-2">
              <Button variant="party" size="lg" icon="play" className="min-w-0 flex-1" onClick={() => navigate(`/party?games=${hand.games.join(",")}`)} data-testid="cta-party">
                {t("playHand")}
              </Button>
              <Button variant="outline" size="lg" icon="refresh" onClick={() => setHand((h) => ({ games: dealHand(h.games), deal: h.deal + 1 }))} data-testid="deal-again">
                {t("dealAgain")}
              </Button>
            </div>
            <button onClick={() => navigate("/party")} className="mt-1 inline-flex h-11 items-center gap-1 rounded-control px-3 text-sm font-semibold text-rani-text hover:bg-rani-soft" data-testid="party-section-cta">
              {t("buildOwn")} <Icon name="chevronRight" size={16} />
            </button>
          </div>
        </section>

        {/* A few games for the situation you're in */}
        <section id="games" className="bg-bg-2">
          <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-12">
            <h2 className="text-2xl font-extrabold">{t("pickTitle")}</h2>
            <div role="radiogroup" aria-label={t("pickTitle")} className="grid grid-cols-2 gap-2 sm:flex">
              {(Object.keys(PICKS) as Pick[]).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={pick === k}
                  onClick={() => setPick(k)}
                  data-value={k}
                  className={cn("h-11 rounded-control px-4 text-sm font-semibold", pick === k ? "bg-primary text-primary-ink" : "bg-surface text-ink-2 hover:text-ink")}
                >
                  {t(k)}
                </button>
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {PICKS[pick].map((id) => (
                <li key={id} className="flex [&>div]:w-full">
                  <PosterCard game={gameById(id)} />
                </li>
              ))}
            </ul>
            <Button variant="outline" iconRight="chevronRight" className="self-start" onClick={() => navigate("/games")} data-testid="all-games">
              {t("allGames", { n: String(live) })}
            </Button>
          </div>
        </section>

        {/* How a night goes: three steps, in order */}
        <section id="how" className="mx-auto max-w-6xl px-5 py-12">
          <h2 className="mb-7 text-2xl font-extrabold">{t("nightTitle")}</h2>
          <ol className="grid gap-7 md:grid-cols-3 md:gap-10">
            {(
              [
                [<Code key="a" />, t("night1"), t("night1Body")],
                [<Message key="b" />, t("night2"), t("night2Body")],
                [<WildCard key="c" width={52} className="rotate-6" />, t("night3"), t("night3Body")],
              ] as const
            ).map(([art, title, body]) => (
              <li key={title} className="flex items-center gap-5 md:flex-col md:items-start md:gap-4">
                <span className="grid h-20 w-24 shrink-0 place-items-center md:place-items-start">{art}</span>
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="text-ink-2">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <ul className="mt-10 grid gap-3 border-t border-line-strong pt-6 text-sm text-ink-2 md:grid-cols-3 md:gap-10">
            {(["factServer", "factCpu", "factPhones"] as const).map((k, i) => (
              <li key={k} className="flex gap-3">
                <Icon name={(["dice", "bot", "users"] as const)[i]} size={20} className="mt-0.5 shrink-0 text-ink" />
                {t(k)}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

/** A room code, the way it looks in a room. */
function Code() {
  return (
    <span className="grid grid-cols-3 gap-1" aria-hidden>
      {"ABC234".split("").map((c) => (
        <span key={c} className="font-display grid h-8 w-7 place-items-center rounded-[6px] border-2 border-ink bg-surface text-base font-extrabold">
          {c}
        </span>
      ))}
    </span>
  );
}

/** The invite in a group chat. */
function Message() {
  return (
    <span className="relative flex h-16 w-24 items-center justify-center rounded-card rounded-bl-[4px] bg-accent text-accent-ink" aria-hidden style={{ ["--suit-cut" as string]: "var(--accent)" }}>
      <HandArt className="h-12 w-[74px]" />
      <span className="absolute -right-1.5 -bottom-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-bg bg-marigold text-marigold-ink">
        <Suit family="party" size={13} />
      </span>
    </span>
  );
}
