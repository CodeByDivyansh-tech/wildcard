import { useEffect, useRef, useState } from "react";
import { validatePlaylist, type GameId } from "@toli/shared";
import { Button } from "../design/Button";
import { HandArt } from "../design/Suit";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile, preloadRoomClient, useRoomClient } from "../room/RoomProvider";
import { SiteFooter, SiteHeader, SlowServerNote } from "../screens/layout";
import { FavouritesPanel } from "./Favourites";
import { loadBuilderDraft, saveBuilderDraft, type BuilderDraft, type SavedParty } from "./favourites";
import { PartyBuilder } from "./PartyBuilder";

const START: BuilderDraft = { title: "", queue: [], targetMinutes: 30, players: 4, mood: "mixed" };

/**
 * /party: build a Game Party before the room exists. The draft is kept in
 * this browser while you build; "Create the party room" makes a room on the
 * server with the playlist attached, and the server checks it again.
 */
export function PartyBuilderPage({ add, games, createNow }: { add?: GameId; games?: GameId[]; createNow?: boolean }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const [draft, setDraft] = useState<BuilderDraft>(() => {
    const d = loadBuilderDraft() ?? START;
    // Arrived with a hand of games from the homepage: that is the playlist.
    if (games) return { ...START, queue: games };
    // Arrived from a game's page: put that game in the playlist.
    if (add && !d.queue.includes(add) && d.queue.length < 6) return { ...d, queue: [...d.queue, add] };
    return d;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => preloadRoomClient(), []);
  useEffect(() => saveBuilderDraft(draft), [draft]);

  // The hand is in the draft now. Drop it from the address, so a reload keeps later changes.
  useEffect(() => {
    if (games) navigate("/party", { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const errors = validatePlaylist(draft.queue, draft.players);

  const create = async (d: BuilderDraft) => {
    const profile = loadProfile();
    saveBuilderDraft(d);
    // First visit: ask for a name, then carry on creating without a second press.
    if (!profile) return navigate(`/guest?next=${encodeURIComponent("/party?create=1")}`);
    const errs = validatePlaylist(d.queue, d.players);
    if (errs.length) return setError(errs[0]);
    setBusy(true);
    setError(null);
    const res = await client.createRoom({
      name: (d.title || `${profile.name}'s Game Party`).slice(0, 32),
      maxPlayers: Math.min(12, Math.max(d.players, 4)),
      me: profile,
      partyDraft: { title: d.title, queue: d.queue, targetMinutes: d.targetMinutes },
    });
    setBusy(false);
    if (res.ok) navigate(`/room/${res.code}/party`, { replace: true });
    else setError(res.reason === "rate_limited" ? "You've made a lot of rooms in a short time. Wait a few minutes and try again." : "Can't reach the game server. Check your connection and try again.");
  };

  // Back from the name step. The address loses "create" first, so Back or a
  // reload can never make a second room.
  const resumed = useRef(false);
  useEffect(() => {
    if (!createNow || resumed.current) return;
    resumed.current = true;
    navigate("/party", { replace: true });
    if (loadProfile()) void create(draft);
  });

  const fromSaved = (p: SavedParty): BuilderDraft => ({ title: p.title, queue: p.queue, targetMinutes: p.targetMinutes, players: p.players, mood: p.mood, editing: p.id });

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <div className="border-b border-line bg-rani-soft">
        <div className="mx-auto flex max-w-6xl items-center gap-5 px-5 py-7">
          <HandArt className="hidden h-24 w-32 shrink-0 sm:block" />
          <div>
            <div className="eyebrow mb-1 !text-rani-text">{t("partyShort")}</div>
            <h1 className="text-2xl leading-tight font-extrabold sm:text-3xl">{t("builderTitle")}</h1>
            <p className="mt-1 max-w-2xl text-ink-2">{t("partyTagline")}</p>
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-14 sm:px-5">
        <PartyBuilder
          draft={draft}
          onChange={(d) => {
            setDraft(d);
            setError(null);
          }}
          side={
            <>
              <div className="flex flex-col gap-2 rounded-card border-2 border-[var(--rani)] bg-surface p-4">
                <Button variant="party" size="lg" full icon="trophy" loading={busy} disabled={errors.length > 0} onClick={() => create(draft)} data-testid="create-party-room">
                  {t("createPartyRoom")}
                </Button>
                <p className="text-center text-xs font-semibold text-ink-3">
                  {errors.length > 0 ? errors[0] : "You'll get one room code for the whole party. Friends join, the host starts."}
                </p>
                <SlowServerNote waiting={busy} />
                {error && (
                  <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
                    {error}
                  </p>
                )}
              </div>
              <FavouritesPanel draft={draft} onLoad={(p) => setDraft(fromSaved(p))} onStart={(p) => create(fromSaved(p))} startLabel="Create room" />
            </>
          }
        />
      </main>
      <SiteFooter />
    </div>
  );
}
