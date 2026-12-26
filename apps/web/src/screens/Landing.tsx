import { useState } from "react";
import { checkCode } from "@toli/shared";
import { Button } from "../design/Button";
import { PosterCard } from "../design/PosterCard";
import { usePlayStats } from "../lib/playStats";
import { Featured } from "../design/Featured";
import { Icon, type IconName } from "../design/Icon";
import { HandArt } from "../design/Suit";
import { GAMES, catOf, gameById, type Family, type GameId } from "../data/games";
import { GameArt } from "../design/GameArt";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile } from "../room/RoomProvider";
import { CategoryFilter } from "./GameLibrary";
import { SiteFooter, SiteHeader } from "./layout";

export function goCreate(game?: GameId) {
  const path = game ? `/create?game=${game}` : "/create";
  navigate(loadProfile() ? path : `/guest?next=${encodeURIComponent(path)}`);
}

export function goParty() {
  navigate("/party");
}

/**
 * Home page. First screen: brand, headline, Create / Join, a prominent Game
 * Party entry and the game table (every game as its own piece). Then the full
 * collection, how Game Party works, and how rooms work.
 */
export function Landing() {
  const { t } = useSettings();
  const [code, setCode] = useState("");
  const checked = checkCode(code);
  const [filter, setFilter] = useState<"all" | Family>("all");
  const stats = usePlayStats();

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <SiteHeader />

      {/* First screen */}
      <section className="relative mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-2 px-5 pt-3 pb-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-6 md:pt-8 md:pb-14">
        <div className="relative z-10 flex flex-col gap-5">
          <span className="eyebrow inline-flex items-center gap-2 !text-accent-text">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden /> {t("heroEyebrow")}
          </span>
          <h1 className="text-3xl leading-[1.02] font-extrabold tracking-tight sm:text-4xl" data-testid="hero-title">
            {t("heroTitle2")}
          </h1>
          <p className="max-w-md text-base text-ink-2">{t("heroBody2")}</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Button variant="primary" size="lg" icon="plus" onClick={() => goCreate()} className="sm:min-w-48" data-testid="cta-create">
              {t("createRoom")}
            </Button>
            <form
              className="flex items-center gap-2 rounded-card border-2 border-line bg-surface p-1.5 pl-3"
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
                className="font-display tabular h-11 w-full min-w-0 bg-transparent text-lg font-bold tracking-[0.12em] outline-none placeholder:font-sans placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-3 sm:w-36"
              />
              <Button type="submit" variant={checked.ok ? "primary" : "outline"} size="sm" iconRight="chevronRight" data-testid="cta-join">
                {t("joinRoom")}
              </Button>
            </form>
          </div>

          {/* Game Party: the headline feature gets its own tactile card */}
          <button
            onClick={goParty}
            data-testid="cta-party"
            className="press lip-rani group flex items-center gap-4 rounded-card bg-rani p-3 pr-4 text-left text-rani-ink"
          >
            <HandArt className="h-16 w-[84px] shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="font-display block text-lg leading-tight font-extrabold">{t("partyCta")}</span>
              <span className="block text-sm leading-snug font-semibold opacity-85">{t("partyTagline")}</span>
            </span>
            <Icon name="chevronRight" size={22} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
          </button>

          {/* On phones the table sits below the fold, so preview the collection here too */}
          <ul className="scroll-soft -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:hidden" aria-label="Games">
            {GAMES.map((g) => (
              <li key={g.id} className="shrink-0">
                <button onClick={() => navigate(`/game/${g.id}`)} className="press flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-sm font-bold">
                  <span className="grid h-8 w-10 place-items-center rounded-full" style={{ background: catOf(g).soft }}>
                    <GameArt id={g.id} className="h-7 w-auto" />
                  </span>
                  {g.name}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <Featured />
      </section>

      {/* Collection */}
      <section id="games" className="border-t border-line bg-bg-2">
        <div className="mx-auto max-w-6xl px-5 py-14">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="eyebrow mb-2">Games</div>
              <h2 className="text-3xl leading-tight font-extrabold">{t("collectionTitle")}</h2>
              <p className="mt-1 max-w-lg text-ink-2">{t("collectionBody")}</p>
            </div>
            <Button variant="outline" iconRight="chevronRight" onClick={() => navigate("/games")}>
              {t("viewAllGames")}
            </Button>
          </div>
          <div className="mb-5">
            <CategoryFilter value={filter} onChange={setFilter} />
          </div>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {GAMES.filter((g) => filter === "all" || g.family === filter).map((g) => (
              <li key={g.id} className="flex [&>div]:w-full">
                <PosterCard game={g} plays={stats?.plays[g.id]} />
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Game Party */}
      <section id="party" className="relative overflow-hidden bg-rani-soft">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-5 py-16 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center">
          <div>
            <div className="eyebrow mb-2 !text-rani-text">{t("partyShort")}</div>
            <h2 className="text-3xl leading-[1.08] font-extrabold sm:text-3xl">{t("partyTagline")}</h2>
            <ol className="mt-6 flex flex-col gap-4">
              {(
                [
                  ["grip", t("partyStep1"), t("partyStep1Body")],
                  ["play", t("partyStep2"), t("partyStep2Body")],
                  ["trophy", t("partyStep3"), t("partyStep3Body")],
                ] as Array<[IconName, string, string]>
              ).map(([icon, title, body]) => (
                <li key={title} className="flex gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-rani text-rani-ink">
                    <Icon name={icon} size={22} />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{title}</h3>
                    <p className="text-ink-2">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Button variant="party" size="lg" icon="trophy" className="mt-7" onClick={goParty} data-testid="party-section-cta">
              {t("buildParty")}
            </Button>
          </div>
          <PartyPreview />
        </div>
      </section>

      {/* How rooms work */}
      <section id="how" className="mx-auto max-w-6xl px-5 py-14">
        <div className="eyebrow mb-2">{t("howTitle")}</div>
        <h2 className="mb-8 text-2xl leading-tight font-extrabold">Three taps to a full room</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["plus", t("how1Title"), t("how1Body")],
              ["whatsapp", t("how2Title"), t("how2Body")],
              ["play", t("how3Title"), t("how3Body")],
            ] as Array<[IconName, string, string]>
          ).map(([icon, title, body], i) => (
            <li key={i} className="relative rounded-sheet border border-line bg-surface p-5">
              <span className="font-display absolute top-4 right-5 text-3xl leading-none font-extrabold text-surface-3">{i + 1}</span>
              <span className="mb-4 grid h-12 w-12 place-items-center rounded-control bg-accent text-accent-ink">
                <Icon name={icon} size={24} />
              </span>
              <h3 className="text-lg font-bold">{title}</h3>
              <p className="text-ink-2">{body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="flex gap-4 rounded-sheet border border-line bg-surface p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-control bg-marigold text-marigold-ink">
              <Icon name="dice" size={24} />
            </span>
            <div>
              <h3 className="text-lg font-bold">{t("fairTitle")}</h3>
              <p className="text-ink-2">{t("fairBody")}</p>
            </div>
          </div>
          <div className="flex gap-4 rounded-sheet border border-line bg-surface p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-control bg-marigold text-marigold-ink">
              <Icon name="bot" size={24} />
            </span>
            <div>
              <h3 className="text-lg font-bold">Short a player? Add a computer</h3>
              <p className="text-ink-2">Easy, Medium or Hard. Computer players are always labelled CPU, take their time to "think", and follow the same rules on the server.</p>
            </div>
          </div>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}

/** A still example of a party in progress: playlist, standings and the podium. Illustrative, clearly labelled. */
function PartyPreview() {
  const list: GameId[] = ["race", "quiz", "carrom", "imposter"];
  const rows: Array<[string, number, string]> = [
    ["Riya", 27, "var(--p5)"],
    ["Kabir", 24, "var(--p6)"],
    ["Aman", 17, "var(--p1)"],
    ["Sana", 12, "var(--p4)"],
  ];
  return (
    <div className="relative" aria-label="Example of a Game Party in progress">
      <div className="rounded-sheet border-2 border-[var(--rani)]/30 bg-surface p-5 shadow-2">
        <div className="mb-3 flex items-center justify-between">
          <span className="font-display text-lg font-extrabold">Friday night showdown</span>
          <span className="rounded-full bg-rani-soft px-2.5 py-1 text-xs font-bold text-rani-text">Example</span>
        </div>
        <ol className="mb-4 flex gap-2 overflow-hidden">
          {list.map((id, i) => {
            const g = gameById(id);
            return (
              <li
                key={id}
                className={
                  "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-control border-2 px-1 py-2 text-center " +
                  (i < 2 ? "border-line bg-surface-2 opacity-70" : i === 2 ? "border-[var(--rani)] bg-rani-soft" : "border-dashed border-line")
                }
              >
                <span className="font-display text-xs font-bold text-ink-3">{i < 2 ? "Done" : i === 2 ? "Now" : "Next"}</span>
                <span className="truncate text-xs font-bold sm:text-sm">{g.name}</span>
              </li>
            );
          })}
        </ol>
        <ul className="flex flex-col gap-2">
          {rows.map(([name, pts, color], i) => (
            <li key={name} className="flex items-center gap-3 rounded-control bg-bg px-3 py-2">
              <span className="font-display w-5 text-center font-extrabold text-ink-3">{i + 1}</span>
              <span className="h-7 w-7 rounded-full border-2 border-ink" style={{ background: color }} />
              <span className="flex-1 font-bold">{name}</span>
              <span className="h-2 flex-[2] overflow-hidden rounded-full bg-surface-3">
                <span className="block h-full rounded-full" style={{ width: `${(pts / 30) * 100}%`, background: color }} />
              </span>
              <span className="font-display tabular w-12 text-right font-extrabold">{pts}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

