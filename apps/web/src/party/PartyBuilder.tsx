import { INTEGRITY, INTEGRITY_TEXT, type ChallengeGame } from "@toli/shared/games/challenge";
import { useMemo, useState, type ReactNode } from "react";
import { MAX_GAMES, MIN_GAMES, incompatibility, playlistMinutes, recommend, validatePlaylist, type GameId, type Mood } from "@toli/shared";
import { Button, IconButton } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { GameCard } from "../design/GameCard";
import { Icon } from "../design/Icon";
import { Input, Segmented } from "../design/primitives";
import { GAMES, catOf, gameById, minutesLabel, playersLabel } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import type { BuilderDraft } from "./favourites";

const TIMES = [15, 30, 45, 60, 90] as const;

/**
 * The Game Party builder. Used before a room exists (the /party page) and
 * inside a room (the host's party screen). It only edits a draft; the server
 * checks the playlist again before anything starts.
 */
export function PartyBuilder({
  draft,
  onChange,
  playersFixed,
  readOnly,
  side,
}: {
  draft: BuilderDraft;
  onChange: (d: BuilderDraft) => void;
  /** Inside a room the player count is the room's, not a choice. */
  playersFixed?: boolean;
  readOnly?: boolean;
  /** Extra content under the playlist: favourites, start buttons. */
  side?: ReactNode;
}) {
  const { t } = useSettings();
  const n = draft.players;
  const rec = useMemo(() => recommend(n, draft.targetMinutes, draft.mood), [n, draft.targetMinutes, draft.mood]);
  const errors = validatePlaylist(draft.queue, n);
  const total = playlistMinutes(draft.queue);
  const set = (patch: Partial<BuilderDraft>) => onChange({ ...draft, ...patch });
  const [note, setNote] = useState<string | null>(null);

  const add = (id: GameId) => {
    if (draft.queue.includes(id)) return set({ queue: draft.queue.filter((x) => x !== id) });
    if (draft.queue.length >= MAX_GAMES) return setNote(`A party has at most ${MAX_GAMES} games. Remove one first.`);
    setNote(null);
    set({ queue: [...draft.queue, id] });
  };
  const move = (i: number, d: -1 | 1) => {
    const q = [...draft.queue];
    const j = i + d;
    if (j < 0 || j >= q.length) return;
    [q[i], q[j]] = [q[j], q[i]];
    set({ queue: q });
  };
  const remove = (id: GameId) => set({ queue: draft.queue.filter((x) => x !== id) });
  const sameAsRec = rec.games.length > 0 && rec.games.join() === draft.queue.join();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-6">
        {!readOnly && (
          <section aria-label="Your group" className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">{t("partyTitleLabel")}</span>
              <Input value={draft.title} maxLength={40} onChange={(e) => set({ title: e.target.value.slice(0, 40) })} placeholder={t("partyTitlePlaceholder")} data-testid="party-title" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t("howMany")}</span>
                {playersFixed ? (
                  <p className="flex h-12 items-center gap-2 rounded-control bg-surface-2 px-3 font-bold">
                    <Icon name="users" size={18} /> {n} in the room
                  </p>
                ) : (
                  <div className="flex h-12 items-center justify-between rounded-control border-2 border-line bg-bg px-1.5">
                    <IconButton icon="minus" label="Fewer players" onClick={() => set({ players: Math.max(2, n - 1) })} disabled={n <= 2} data-testid="players-minus" />
                    <span className="font-display tabular text-xl font-extrabold" data-testid="players-count" aria-live="polite">
                      {n} players
                    </span>
                    <IconButton icon="plus" label="More players" onClick={() => set({ players: Math.min(12, n + 1) })} disabled={n >= 12} data-testid="players-plus" />
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t("howLong")}</span>
                <Segmented label={t("howLong")} options={TIMES} value={(TIMES as readonly number[]).includes(draft.targetMinutes) ? (draft.targetMinutes as (typeof TIMES)[number]) : 30} onChange={(v) => set({ targetMinutes: v })} format={(v) => `${v}m`} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">{t("mood")}</span>
              <Segmented<Mood>
                label={t("mood")}
                options={["competitive", "fun", "mixed"]}
                value={draft.mood}
                onChange={(v) => set({ mood: v })}
                format={(v) => (v === "competitive" ? t("moodCompetitive") : v === "fun" ? t("moodFun") : t("moodMixed"))}
              />
            </div>
          </section>
        )}

        {!readOnly && rec.games.length >= MIN_GAMES && (
          <section aria-labelledby="rec-h" className="rounded-card border-2 border-[var(--rani)]/40 bg-rani-soft p-4" data-testid="recommendation">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="rec-h" className="font-display flex items-center gap-2 text-lg font-extrabold">
                <Icon name="sparkle" size={18} className="text-rani-text" /> {t("suggested")}
              </h2>
              <span className="text-sm font-semibold text-ink-2">
                {rec.games.length} games · ~{rec.minutes} min
              </span>
            </div>
            <ul className="mb-3 flex flex-col gap-1.5">
              {rec.reasons.map(({ game, why }) => (
                <li key={game} className="flex items-baseline gap-2 text-sm">
                  <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: catOf(gameById(game)).color }} />
                  <span className="font-bold">{gameById(game).name}</span>
                  <span className="text-ink-2">{why}</span>
                </li>
              ))}
            </ul>
            {rec.note && <p className="mb-3 text-sm text-ink-2">{rec.note}</p>}
            <p className="mb-3 text-xs text-ink-3">Picked by simple rules: games that seat exactly your group, match the mood, mix different kinds of game and fit the time. You can change anything.</p>
            <Button variant="primary" size="sm" icon="check" disabled={sameAsRec} onClick={() => set({ queue: rec.games })} data-testid="use-suggestion">
              {sameAsRec ? "Using this playlist" : t("useSuggestion")}
            </Button>
          </section>
        )}

        {!readOnly && (
          <section aria-labelledby="add-h">
            <h2 id="add-h" className="font-display mb-3 text-lg font-extrabold">
              {t("addGames")}
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="group" aria-label="Games to add">
              {GAMES.map((g) => {
                const why = g.status === "soon" ? undefined : incompatibility(g.id, n) ?? undefined;
                const picked = draft.queue.includes(g.id);
                return (
                  <li key={g.id} className="flex">
                    <GameCard game={g} compact mode="multi" selected={picked} order={picked ? draft.queue.indexOf(g.id) + 1 : undefined} blocked={why} onSelect={() => add(g.id)} />
                  </li>
                );
              })}
            </ul>
            {note && (
              <p role="status" className="mt-2 text-sm font-semibold text-warning">
                {note}
              </p>
            )}
          </section>
        )}
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <section aria-labelledby="pl-h" className="rounded-card border border-line bg-surface p-4" data-testid="playlist">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 id="pl-h" className="font-display text-lg font-extrabold">
              {draft.title || t("yourPlaylist")}
            </h2>
            <span className="text-sm font-semibold text-ink-3">
              {draft.queue.length}/{MAX_GAMES}
            </span>
          </div>
          {draft.queue.length === 0 ? (
            <p className="rounded-control border-2 border-dashed border-line p-4 text-center text-sm text-ink-3">{t("emptyPlaylist")}</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {draft.queue.map((id, i) => {
                const g = gameById(id);
                const cat = catOf(g);
                const why = incompatibility(id, n);
                return (
                  <li key={id} className={cn("anim-slide-in flex items-center gap-2 rounded-card border-2 bg-bg p-2", why ? "border-warning" : "border-line")} data-item={id}>
                    <span className="font-display w-5 shrink-0 text-center font-extrabold text-ink-3">{i + 1}</span>
                    <span className="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-control" style={{ background: cat.soft }}>
                      <GameArt id={id} className="h-11 w-auto" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{g.name}</div>
                      <div className="truncate text-xs font-semibold text-ink-3">
                        <span style={{ color: cat.text }}>{cat.short}</span> · {playersLabel(g)} · {minutesLabel(g)}
                      </div>
                      {g.partyKind === "challenge" && (
                        <div className="text-xs font-bold text-rani-text" title={INTEGRITY_TEXT[INTEGRITY[g.id as ChallengeGame]]}>
                          Challenge round · {INTEGRITY[g.id as ChallengeGame] === "casual" ? "casual (moves checked, can't prove who played)" : "cards kept on the server"}
                        </div>
                      )}
                      {why && <div className="text-xs font-semibold text-warning">{why}</div>}
                    </div>
                    {!readOnly && (
                      <div className="flex shrink-0 items-center">
                        <IconButton icon="arrowUp" size={36} label={`Move ${g.name} up`} onClick={() => move(i, -1)} disabled={i === 0} className="disabled:opacity-30" />
                        <IconButton icon="arrowDown" size={36} label={`Move ${g.name} down`} onClick={() => move(i, 1)} disabled={i === draft.queue.length - 1} className="disabled:opacity-30" />
                        <IconButton icon="x" size={36} label={`Remove ${g.name}`} onClick={() => remove(id)} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-ink-2">
            <Icon name="clock" size={16} />
            {t("estTotal", { m: total })}
          </div>
          {errors.length > 0 && draft.queue.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-sm font-semibold text-warning" data-testid="playlist-errors">
              {[...new Set(errors)].map((e) => (
                <li key={e} className="flex items-start gap-1.5">
                  <Icon name="alert" size={15} className="mt-0.5 shrink-0" /> {e}
                </li>
              ))}
            </ul>
          )}
        </section>

        <ScoringRules />
        {side}
      </aside>
    </div>
  );
}

export function ScoringRules({ open }: { open?: boolean }) {
  const { t } = useSettings();
  return (
    <details className="group rounded-card border border-line bg-surface p-4" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-bold">
        <span className="flex items-center gap-2">
          <Icon name="trophy" size={18} className="text-marigold-text" /> {t("scoringRules")}
        </span>
        <Icon name="chevronDown" size={18} className="transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        {[
          ["1st", 10, "bg-marigold text-marigold-ink"],
          ["2nd", 7, "bg-surface-3"],
          ["3rd", 5, "bg-marigold-soft text-marigold-text"],
          ["Rest", 2, "bg-surface-2"],
        ].map(([label, pts, cls]) => (
          <div key={String(label)} className={cn("rounded-control px-1 py-2", cls as string)}>
            <div className="font-display text-2xl leading-none font-extrabold">{pts}</div>
            <div className="text-xs font-bold">{label}</div>
          </div>
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-1.5 text-sm text-ink-2">
        {(["rule1", "rule2", "rule3", "rule4"] as const).map((k) => (
          <li key={k} className="flex gap-2">
            <Icon name="check" size={15} className="mt-1 shrink-0 text-accent-text" />
            {t(k)}
          </li>
        ))}
      </ul>
    </details>
  );
}
