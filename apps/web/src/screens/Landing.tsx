import { useRef, useState } from "react";
import { checkCode } from "@toli/shared";
import { Button } from "../design/Button";
import { GlowGroup, glow, glowClass } from "../design/Glow";
import { Hand } from "../design/Hand";
import { HeroTitle } from "../design/HeroTitle";
import { Icon } from "../design/Icon";
import { Poster } from "../design/Posters";
import { ShaderCanvas } from "../design/ShaderCanvas";
import { BEAMS, RIPPLE } from "../design/shaders";
import { GAMES, gameById, minutesLabel, playersShort, type Family, type GameId, type GameMeta } from "../data/games";
import { useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { FIRST_HAND, dealHand } from "../lib/deal";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { sfx } from "../lib/sound";
import { loadProfile } from "../room/RoomProvider";
import { prefersReducedMotion } from "../three/support";
import { SiteFooter, SiteHeader } from "./layout";

export function goCreate(game?: GameId) {
  const path = game ? `/create?game=${game}` : "/create";
  navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);
}

/** Good picks for the situations friends are actually in. Every game here fits its situation. */
const PICKS = {
  pick2: ["pool", "four", "ludo", "carrom"],
  pickGang: ["wild", "rumble", "sky", "imposter"],
  pick5: ["clash", "race", "four", "memory"],
  pick1: ["runner", "freecell", "golf", "tiles"],
} satisfies Record<string, GameId[]>;
type Pick = keyof typeof PICKS;

/** The light on a card's edge, by family of game. */
const LIGHT: Record<Family, string> = { board: "#35c9cd", party: "#ff4f8e", action: "#ffb52b", puzzle: "#86d86c" };

/** The order games pass by: the loudest covers first, and no two neighbours alike. */
const PASSING: GameId[] = ["sky", "wild", "rumble", "carrom", "race", "quiz", "pool", "ludo", "runner", "imposter", "golf", "four", "freecell", "clash", "snakes", "tiles", "memory"];

/**
 * Home. Three screens, and each one starts a game: friends, solo or a code
 * over a moving background with every game passing by; a few games for the
 * situation you're in; and a Game Party ready to play. It explains nothing.
 */
export function Landing() {
  const { t } = useSettings();
  const hero = useRef<HTMLElement>(null);
  const [code, setCode] = useState("");
  const checked = checkCode(code);
  const [hand, setHand] = useState<{ games: GameId[]; deal: number }>({ games: FIRST_HAND, deal: 0 });
  const [pick, setPick] = useState<Pick>("pickGang");
  const saved = Object.values(useArcade().progress).filter((p) => !!p);
  const live = GAMES.filter((g) => g.status === "live").length;

  return (
    <div data-theme="dark" className="min-h-dvh overflow-x-clip bg-[#111316] text-ink">
      <SiteHeader night />
      <main>
        {/* 1. Start */}
        <section ref={hero} className="relative -mt-16 flex min-h-[100svh] flex-col overflow-hidden pt-16 max-md:pb-[76px]">
          <ShaderCanvas code={RIPPLE} tapArea={hero} />
          <div className="relative flex flex-1 flex-col items-center justify-center gap-5 bg-[radial-gradient(ellipse_70%_46%_at_50%_42%,rgb(17_19_22/.5),transparent)] px-3 py-5 sm:px-5 lg:gap-7">
            <HeroTitle />
            <div className="glass flex w-full max-w-[592px] flex-col gap-3 rounded-sheet p-1.5 min-[390px]:p-3 sm:p-4">
              <div className="grid grid-cols-[1.5fr_1fr] gap-3">
                <Button variant="party" size="lg" icon="users" className="glint px-3 max-[429px]:gap-1.5 max-[429px]:px-2 max-[359px]:[&>svg]:hidden" onClick={() => goCreate()} data-testid="cta-create">
                  {t("playFriends")}
                </Button>
                <Button size="lg" className="px-3" onClick={() => navigate("/games?players=1")} data-testid="cta-solo">
                  {t("playSolo")}
                </Button>
              </div>
              <form
                className="flex items-center gap-2 rounded-card border border-white/25 bg-[#111316]/80 p-1 pl-4 focus-within:border-white"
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
                  className="font-display tabular h-11 min-w-0 flex-1 bg-transparent text-lg font-bold tracking-[0.12em] outline-none placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-2"
                />
                <Button type="submit" variant={checked.ok ? "primary" : "ghost"} data-testid="cta-join">
                  {t("joinRoom")}
                </Button>
              </form>
              {saved.slice(0, 1).map((p) => (
                <div key={p!.game} data-testid="home-continue">
                  <button onClick={() => navigate(`/arcade/${p!.game}`)} className="press flex min-h-11 w-full items-center gap-3 rounded-control bg-surface px-4 py-2 text-left">
                    <Icon name="play" size={18} className="shrink-0 text-marigold" />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <b>
                        {t("keepPlaying")}: {gameById(p!.game).name}
                      </b>{" "}
                      {p!.label}
                    </span>
                    <Icon name="chevronRight" size={18} className="shrink-0" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          <Passing label={t("allGames", { n: String(live) })} />
        </section>

        {/* 2. A few games for the situation you're in */}
        <section id="games" className="relative">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-14 md:py-20">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
              <h2 className="text-3xl font-extrabold md:text-4xl">{t("pickTitle")}</h2>
              <div role="radiogroup" aria-label={t("pickTitle")} className="grid grid-cols-2 gap-2 max-sm:w-full sm:flex">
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
            </div>
            <GlowGroup className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
              {PICKS[pick].map((id, i) => (
                <GameTile key={`${pick}-${id}`} game={gameById(id)} className="anim-rise" delay={i * 70} />
              ))}
            </GlowGroup>
            <Button variant="outline" size="lg" iconRight="chevronRight" className="self-start" onClick={() => navigate("/games")} data-testid="all-games">
              {t("allGames", { n: String(live) })}
            </Button>
          </div>
        </section>

        {/* 3. A Game Party, ready to play */}
        <section className="relative overflow-hidden text-white" data-testid="party-band">
          <ShaderCanvas code={BEAMS} sharp={0.35} still={4} />
          <div className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-6 px-5 py-12 md:grid-cols-2 md:gap-12 md:py-20">
            <Hand games={hand.games} deal={hand.deal} />
            <div className="flex flex-col gap-2 text-center md:text-left">
              <h2 className="text-3xl font-extrabold md:text-4xl">{t("handTitle")}</h2>
              <p className="text-lg" aria-live="polite">
                {t("handBody", { games: hand.games.map((g) => gameById(g).name).join(", ") })}
              </p>
              <div className="mt-4 flex w-full max-w-md gap-2 max-md:mx-auto">
                <Button variant="primary" size="lg" icon="play" className="min-w-0 flex-1 px-4" onClick={() => navigate(`/party?games=${hand.games.join(",")}`)} data-testid="cta-party">
                  {t("playHand")}
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.deal();
                    setHand((h) => ({ games: dealHand(h.games), deal: h.deal + 1 }));
                  }}
                  className="press font-display inline-flex h-14 items-center justify-center gap-2 rounded-card border-2 border-white/70 bg-[#2a0b19]/60 px-4 font-bold whitespace-nowrap text-white hover:bg-white/15"
                  data-testid="deal-again"
                >
                  <Icon name="refresh" size={20} />
                  {t("dealAgain")}
                </button>
              </div>
              <button onClick={() => navigate("/party")} className="mt-1 inline-flex h-11 items-center gap-1 self-center rounded-control px-2 font-semibold text-white underline-offset-4 hover:underline md:-ml-2 md:self-start" data-testid="party-section-cta">
                {t("buildOwn")} <Icon name="chevronRight" size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

/** A game as a big picture with a glowing edge. */
function GameTile({ game, small, className, delay, hidden }: { game: GameMeta; small?: boolean; className?: string; delay?: number; hidden?: boolean }) {
  return (
    <button
      type="button"
      tabIndex={hidden ? -1 : undefined}
      onClick={() => navigate(`/game/${game.id}`)}
      data-poster={hidden ? undefined : game.id}
      {...glow(LIGHT[game.family], { animationDelay: delay ? `${delay}ms` : undefined })}
      className={glowClass(cn("group block text-left", small ? "w-[128px] shrink-0 sm:w-[150px] lg:w-[172px]" : "w-full", className))}
    >
      <span className="relative block aspect-[4/5] overflow-hidden rounded-t-[17px] bg-[#1d2126]">
        <Poster id={game.id} className="h-full w-full transition-transform duration-500 group-hover:scale-[1.06]" />
      </span>
      <span className={cn("block", small ? "px-2.5 py-2" : "px-4 pt-3 pb-3.5")}>
        <span className={cn("block truncate leading-tight font-bold text-ink", small ? "text-sm" : "text-lg")}>{game.name}</span>
        {!small && (
          <span className="mt-1 flex flex-wrap items-center gap-x-3 text-sm font-medium text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="users" size={15} />
              {playersShort(game)}
            </span>
            {minutesLabel(game)}
          </span>
        )}
      </span>
    </button>
  );
}

/** Every game, passing slowly along the bottom of the first screen. The second copy only makes the loop seamless. */
function Passing({ label }: { label: string }) {
  const calm = prefersReducedMotion();
  return (
    <GlowGroup className="relative pb-5" data-testid="passing">
      <div className="marquee" data-calm={calm ? "1" : undefined} role="group" aria-label={label}>
        <div>
          {[false, true].map((copy) => (
            <div key={String(copy)} className="flex gap-4 py-4 pr-4" aria-hidden={copy || undefined}>
              {PASSING.map((id) => (
                <GameTile key={id} game={gameById(id)} small hidden={copy} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </GlowGroup>
  );
}
