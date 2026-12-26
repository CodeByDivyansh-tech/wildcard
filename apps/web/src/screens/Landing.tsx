import { useState } from "react";
import { checkCode } from "@toli/shared";
import { Button } from "../design/Button";
import { GameTable } from "../design/GameTable";
import { Hand } from "../design/Hand";
import { Icon } from "../design/Icon";
import { PosterCard } from "../design/PosterCard";
import { GAMES, gameById, type GameId } from "../data/games";
import { useArcade } from "../lib/arcadeStore";
import { cn } from "../lib/cn";
import { FIRST_HAND, dealHand } from "../lib/deal";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile } from "../room/RoomProvider";
import { SiteFooter, SiteHeader } from "./layout";

const withProfile = (path: string) => navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);

export function goCreate(game?: GameId) {
  withProfile(game ? `/create?game=${game}` : "/create");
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
 * Home. Three screens, and each one starts a game: the table (friends, solo,
 * a code, or tap a game on it), a few games for the situation you're in, and
 * a Game Party ready to play. Nothing here explains; it only plays.
 */
export function Landing() {
  const { t } = useSettings();
  const [code, setCode] = useState("");
  const checked = checkCode(code);
  const [hand, setHand] = useState<{ games: GameId[]; deal: number }>({ games: FIRST_HAND, deal: 0 });
  const [pick, setPick] = useState<Pick>("pickGang");
  const saved = Object.values(useArcade().progress).filter((p) => !!p);
  const live = GAMES.filter((g) => g.status === "live").length;
  const dealAgain = () => setHand((h) => ({ games: dealHand(h.games), deal: h.deal + 1 }));
  const playHand = () => navigate(`/party?games=${hand.games.join(",")}`);

  return (
    <div className="min-h-dvh overflow-x-clip">
      <SiteHeader night />
      <main>
        {/* 1. The table */}
        <section data-theme="dark" className="bg-bg text-ink">
          <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)] items-center gap-3 px-5 pb-8 lg:min-h-[min(760px,calc(100dvh-64px))] lg:grid-cols-[372px_minmax(0,1fr)] lg:gap-6 lg:pb-6">
            <div className="mx-auto flex w-full max-w-md flex-col gap-3 lg:max-w-none lg:gap-4">
              {saved.length > 0 && (
                <div className="flex flex-col gap-2" data-testid="home-continue">
                  {saved.slice(0, 2).map((p) => (
                    <button key={p!.game} onClick={() => navigate(`/arcade/${p!.game}`)} className="press flex min-h-11 items-center gap-3 rounded-control bg-surface px-4 py-2 text-left">
                      <Icon name="play" size={18} className="shrink-0 text-marigold" />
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
              <h1 className="text-center text-2xl font-extrabold sm:text-3xl lg:mb-2 lg:max-w-[11ch] max-lg:[@media(max-height:620px)]:text-xl lg:text-left lg:text-4xl" data-testid="hero-title">
                {t("heroTitle")}
              </h1>
              <Button variant="party" size="lg" icon="users" full onClick={() => goCreate()} data-testid="cta-create">
                {t("playFriends")}
              </Button>
              <div className="grid grid-cols-2 gap-3">
                <Button className="px-2" onClick={() => navigate("/games?players=1")} data-testid="cta-solo">
                  {t("playSolo")}
                </Button>
                <Button className="px-2" onClick={() => navigate("/games")} data-testid="cta-games">
                  {t("allGames", { n: String(live) })}
                </Button>
              </div>
              <form
                className="flex items-center gap-2 rounded-card border border-line-strong p-1 pl-4 focus-within:border-ink"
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
            </div>
            <GameTable
              className="order-first mx-auto w-full max-w-[min(100%,calc(34dvh*1.3))] max-md:[@media(max-height:620px)]:max-w-[calc(27dvh*1.3)] md:max-w-[min(100%,calc(46dvh*1.3))] lg:order-none lg:max-w-[min(100%,calc((100dvh-90px)*1.3))]"
              hand={hand.games}
              deal={hand.deal}
              onDeal={dealAgain}
              onFriends={goCreate}
              onSolo={(id) => withProfile(`/quick/${id}`)}
              onParty={playHand}
            />
          </div>
        </section>

        {/* 2. A few games for the situation you're in */}
        <section id="games">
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

        {/* 3. A Game Party, ready to play */}
        <section className="bg-rani text-white" data-testid="party-band">
          <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-6 px-5 py-10 md:grid-cols-2 md:gap-12 md:py-14">
            <Hand games={hand.games} deal={hand.deal} />
            <div className="flex flex-col gap-2 text-center md:text-left">
              <h2 className="text-2xl font-extrabold sm:text-3xl">{t("handTitle")}</h2>
              <p className="text-lg" aria-live="polite">
                {t("handBody", { games: hand.games.map((g) => gameById(g).name).join(", ") })}
              </p>
              <div className="mt-4 flex w-full max-w-md gap-2 max-md:mx-auto" data-theme="light">
                <Button size="lg" icon="play" className="min-w-0 flex-1 border-transparent px-4" onClick={playHand} data-testid="cta-party">
                  {t("playHand")}
                </Button>
                <button type="button" onClick={dealAgain} className="press font-display inline-flex h-14 items-center justify-center gap-2 rounded-card border-2 border-white/70 px-4 font-bold whitespace-nowrap text-white hover:bg-white/10" data-testid="deal-again">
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
