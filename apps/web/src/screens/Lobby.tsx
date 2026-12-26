import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CAR_MODELS, type CarModel } from "@toli/shared";
import { Avatar, PLAYER_COLORS, type PlayerColor } from "../design/Avatar";
import { Button } from "../design/Button";
import { GameArt } from "../design/GameArt";
import { HandArt } from "../design/Suit";
import { Icon } from "../design/Icon";
import { Badge, Modal, RoomCodeTiles, Segmented } from "../design/primitives";
import { useToast } from "../design/Toast";
import { ACHIEVEMENTS, LIVE_GAME_IDS, incompatibility } from "@toli/shared";
import {
  QUIZ_CATEGORIES,
  type QuizCategory,
} from "@toli/shared/games/quizCategories";
import {
  catOf,
  gameById,
  minutesLabel,
  playersLabel,
  type GameId,
} from "../data/games";
import { cn } from "../lib/cn";
import { inviteLink, navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { useRoomClient } from "../room/RoomProvider";
import type { Player, RoomState } from "../room/types";
import { useDecorative3D } from "../three/support";
import { PLAYER_HEX } from "../three/colors";
import { GameGrid, HowToPlay } from "./GameLibrary";
import { BottomBar, ConnectionBanner, RoomHeader } from "./layout";
import { leaveRoom } from "./RoomGate";

const CarPreview = lazy(() => import("../three/CarPreview"));
const CAR_LABEL: Record<CarModel, string> = {
  sprinter: "Sprinter",
  buggy: "Buggy",
  rocket: "Rocket",
};
const LEVEL_LABEL = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;

export function Lobby({ room }: { room: RoomState }) {
  // Warm up the game screen while people get ready, so Start feels instant.
  useEffect(() => void import("./GameScreen"), []);
  const { t } = useSettings();
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const isHost = me.isHost;
  const game = gameById(room.selectedGame);
  const [pickOpen, setPickOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const humans = room.players.filter((p) => !p.isBot);
  const guestsNotReady = humans.filter((p) => !p.isHost && !p.ready).length;
  const total = room.players.length;
  const enough = total >= 2;
  const canStart = isHost && room.phase === "READY";
  const startHint = !enough
    ? "Add a computer player or invite a friend to start"
    : humans.some((p) => p.connection !== "online")
      ? "Waiting for everyone to reconnect"
      : guestsNotReady > 0
        ? t("waitingFor", { n: guestsNotReady })
        : t("everyoneReady");
  const seatsNote =
    total > game.maxPlayers
      ? `${game.name} seats ${game.maxPlayers}: the first ${game.maxPlayers} to join play, the rest watch.`
      : game.exact && !game.exact.includes(total)
        ? `${game.name} needs exactly ${game.exact.join(" or ")} players. Add or remove a computer player.`
        : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <RoomHeader room={room} onLeave={() => setLeaveOpen(true)} />
      <ConnectionBanner room={room} />
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-5 px-4 pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8 lg:px-6 lg:pt-8">
        <aside className="flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1">
          <InviteCard room={room} />
          <section
            aria-labelledby="game-h"
            className="rounded-card border border-line bg-surface p-4"
            data-testid="lobby-game"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 id="game-h" className="eyebrow">
                Game
              </h2>
              {isHost && (
                <button
                  onClick={() => setPickOpen(true)}
                  className="rounded-full px-3 py-1 text-sm font-bold text-accent-text hover:bg-surface-2"
                  data-testid="change-game"
                >
                  {t("changeGame")}
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span
                className="grid h-16 w-20 shrink-0 place-items-center rounded-control"
                style={{ background: catOf(game).soft }}
              >
                <GameArt id={game.id} className="h-14" />
              </span>
              <span className="min-w-0">
                <span
                  className="block text-lg font-bold"
                  data-testid="selected-game"
                >
                  {game.name}
                </span>
                <span className="block text-sm text-ink-2">
                  {playersLabel(game)} · {minutesLabel(game)}
                </span>
              </span>
            </div>
            <GameSettings room={room} isHost={isHost} />
            {seatsNote && (
              <p className="mt-3 text-sm text-warning">{seatsNote}</p>
            )}
            <details className="group mt-3 rounded-control bg-surface-2 px-3 py-2">
              <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold">
                <Icon name="help" size={16} /> How to play
                <Icon
                  name="chevronDown"
                  size={16}
                  className="ml-auto transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="pt-3 pb-1">
                <HowToPlay game={game} />
              </div>
            </details>
          </section>
          <button
            onClick={() => navigate(`/room/${room.code}/party`)}
            className="press lip-rani flex items-center gap-3 rounded-card bg-rani p-3 text-left text-rani-ink"
            data-testid="lobby-party"
          >
            <HandArt className="h-12 w-[74px] shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="font-display block font-extrabold">
                {room.partyDraft?.queue.length
                  ? `${room.partyDraft.title || t("partyShort")}: ${room.partyDraft.queue.length} games ready`
                  : t("partyCta")}
              </span>
              <span className="block text-sm font-semibold opacity-85">
                {isHost
                  ? "Build a playlist, play it here, crown a champion"
                  : "See the playlist the host is building"}
              </span>
            </span>
            <Icon name="chevronRight" size={20} />
          </button>
          <VotePanel room={room} />
          {game.id === "race" && <CarPicker me={me} />}
          <div className="hidden lg:block">
            <ActionBar
              room={room}
              me={me}
              canStart={canStart}
              startHint={startHint}
              gameName={game.name}
            />
          </div>
        </aside>

        <section
          aria-labelledby="players-h"
          className="min-w-0 lg:col-start-1 lg:row-start-1"
        >
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="players-h" className="text-xl font-extrabold">
              {t("players")}{" "}
              <span className="text-ink-3">
                {room.players.length}/{room.maxPlayers}
              </span>
            </h2>
          </div>
          <PlayerGrid room={room} isHost={isHost} />
          <BotPanel room={room} isHost={isHost} />
          <SessionPanel room={room} />
          <RoomHistory room={room} />
        </section>
      </main>

      <div className="lg:hidden">
        <BottomBar>
          <ActionBar
            room={room}
            me={me}
            canStart={canStart}
            startHint={startHint}
            gameName={game.name}
          />
        </BottomBar>
      </div>

      <Modal
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        title={t("chooseGame")}
      >
        <GameGrid
          mode="single"
          selected={[room.selectedGame]}
          players={room.players.length}
          onSelect={(id: GameId) => {
            client.send("select", { game: id });
            setPickOpen(false);
          }}
        />
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Leave this room?"
        footer={
          <>
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>
              Stay
            </Button>
            {isHost && room.players.some((p) => !p.isBot && !p.isYou) && (
              <Button
                variant="outline"
                icon="x"
                onClick={() => client.send("closeRoom")}
                data-testid="close-room"
              >
                Close room for everyone
              </Button>
            )}
            <Button
              variant="danger"
              icon="logout"
              onClick={() => leaveRoom(client)}
            >
              {t("leave")}
            </Button>
          </>
        }
      >
        <p className="text-ink-2">
          {isHost
            ? "You're the host. If you leave, the person who joined earliest becomes host. Closing the room sends everyone out and retires the code."
            : "You can rejoin with the same code while the room is open."}
        </p>
      </Modal>
    </div>
  );
}

/* ---------------- game settings ---------------- */

function GameSettings({ room, isHost }: { room: RoomState; isHost: boolean }) {
  const client = useRoomClient();
  const set = (settings: Record<string, unknown>) =>
    client.send("settings", { settings });
  if (room.selectedGame === "ludo")
    return (
      <div className="mt-4 flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Tokens each</span>
        <Segmented
          label="Tokens each"
          options={[2, 4] as const}
          value={room.settings.ludoTokens}
          onChange={(v) => set({ ludoTokens: v })}
          format={(v) => (v === 2 ? "2 · Quick" : "4 · Classic")}
          disabled={!isHost}
        />
      </div>
    );
  if (room.selectedGame === "race")
    return (
      <div className="mt-4 flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Laps</span>
        <Segmented
          label="Laps"
          options={[1, 2, 3] as const}
          value={room.settings.raceLaps}
          onChange={(v) => set({ raceLaps: v })}
          format={(v) => `${v} lap${v > 1 ? "s" : ""}`}
          disabled={!isHost}
        />
      </div>
    );
  if (room.selectedGame === "quiz") {
    const cats = room.settings.quizCategories;
    return (
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Questions</span>
          <Segmented
            label="Questions"
            options={[5, 8, 10] as const}
            value={room.settings.quizRounds}
            onChange={(v) => set({ quizRounds: v })}
            disabled={!isHost}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Categories</span>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Quiz categories"
          >
            {(
              Object.entries(QUIZ_CATEGORIES) as Array<[QuizCategory, string]>
            ).map(([k, label]) => {
              const on = cats.includes(k);
              return (
                <button
                  key={k}
                  disabled={!isHost || (on && cats.length === 1)}
                  aria-pressed={on}
                  onClick={() =>
                    set({
                      quizCategories: on
                        ? cats.filter((c) => c !== k)
                        : [...cats, k],
                    })
                  }
                  className={cn(
                    "h-9 rounded-full border-2 px-3 text-sm font-semibold disabled:cursor-default",
                    on
                      ? "border-[var(--rani)] bg-rani-soft text-rani-text"
                      : "border-line text-ink-3",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }
  if (room.selectedGame === "imposter")
    return (
      <div className="mt-4 flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Imposters</span>
        <Segmented
          label="Imposters"
          options={[1, 2] as const}
          value={room.settings.imposters}
          onChange={(v) => set({ imposters: v })}
          format={(v) => (v === 1 ? "1" : "2 (6+ players)")}
          disabled={!isHost}
        />
      </div>
    );
  return null;
}

/* ---------------- next-game vote ---------------- */

function VotePanel({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const me = room.players.find((p) => p.isYou)!;
  const n = room.players.length;
  const tally: Partial<Record<GameId, number>> = {};
  for (const g of Object.values(room.votes)) tally[g] = (tally[g] ?? 0) + 1;
  const top = (Object.entries(tally) as Array<[GameId, number]>).sort(
    (a, b) => b[1] - a[1],
  )[0];
  const mine = room.votes[me.id];
  const options = LIVE_GAME_IDS.filter(
    (g) => !incompatibility(g, n) || n > gameById(g).maxPlayers,
  );
  return (
    <section
      aria-labelledby="vote-h"
      className="rounded-card border border-line bg-surface p-4"
      data-testid="vote-panel"
    >
      <h2 id="vote-h" className="eyebrow mb-2">
        {t("voteNext")}
      </h2>
      <div className="flex flex-wrap gap-1.5">
        {options.map((g) => (
          <button
            key={g}
            onClick={() => client.send("vote", { game: mine === g ? null : g })}
            aria-pressed={mine === g}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-semibold",
              mine === g
                ? "border-ink bg-surface-2"
                : "border-line text-ink-2 hover:border-line-strong",
            )}
            data-vote-game={g}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: catOf(gameById(g)).color }}
            />
            {gameById(g).name}
            {tally[g] ? (
              <span className="font-display font-extrabold text-ink">
                {tally[g]}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {top && (
        <div className="mt-3 flex items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-ink-2">
            Most wanted: <b className="text-ink">{gameById(top[0]).name}</b> (
            {top[1]} vote{top[1] > 1 ? "s" : ""})
          </span>
          {me.isHost && room.selectedGame !== top[0] && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => client.send("select", { game: top[0] })}
              data-testid="pick-voted"
            >
              Pick it
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/* ---------------- tonight: challenge, achievements, stats ---------------- */

function SessionPanel({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const c = room.challenge;
  const rows = room.players.filter(
    (p) => room.stats[p.id]?.played || room.achievements[p.id]?.length,
  );
  return (
    <section
      aria-labelledby="tonight-h"
      className="mt-5 grid gap-3 sm:grid-cols-2"
      data-testid="session-panel"
    >
      <div className="rounded-card border border-line bg-surface p-4">
        <h2 id="tonight-h" className="eyebrow mb-2">
          {t("dailyChallenge")}
        </h2>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid h-11 w-11 shrink-0 place-items-center rounded-control",
              c.done
                ? "bg-success-soft text-success"
                : "bg-marigold-soft text-marigold-text",
            )}
          >
            <Icon name={c.done ? "check" : "flag"} size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-bold">{c.title}</div>
            <div className="text-sm text-ink-2">{c.detail}</div>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="h-2 flex-1 rounded-full bg-surface-2">
            <div
              className="h-2 rounded-full bg-marigold transition-[width]"
              style={{ width: `${(c.progress / c.goal) * 100}%` }}
            />
          </div>
          <span className="font-display tabular text-sm font-extrabold">
            {c.progress}/{c.goal}
          </span>
        </div>
        <p className="mt-2 text-xs text-ink-3">
          Same challenge for every room today. Progress counts for this room
          only.
        </p>
      </div>
      <div className="rounded-card border border-line bg-surface p-4">
        <h2 className="eyebrow mb-2">{t("sessionStats")}</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-ink-3">
            Play a game and wins, streaks and achievements show up here. They
            last as long as the room.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((p) => {
              const st = room.stats[p.id];
              const ach = room.achievements[p.id] ?? [];
              return (
                <li key={p.id} className="flex items-start gap-2">
                  <Avatar face={p.face} color={p.color} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold">
                      {p.isYou ? "You" : p.name}{" "}
                      <span className="font-semibold text-ink-3">
                        · {st?.wins ?? 0}/{st?.played ?? 0} won
                        {st && st.streak >= 2 ? ` · ${st.streak} in a row` : ""}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {ach.map((a) => (
                        <span
                          key={a}
                          title={ACHIEVEMENTS[a]?.detail}
                          className="rounded-full bg-marigold-soft px-2 py-0.5 text-xs font-bold text-marigold-text"
                        >
                          {ACHIEVEMENTS[a]?.title ?? a}
                        </span>
                      ))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/* ---------------- computer players ---------------- */

export function BotPanel({
  room,
  isHost,
}: {
  room: RoomState;
  isHost: boolean;
}) {
  const client = useRoomClient();
  const bots = room.players.filter((p) => p.isBot);
  const full = room.players.length >= room.maxPlayers;
  return (
    <section
      aria-labelledby="bots-h"
      className="mt-5 rounded-card border border-line bg-surface p-4"
      data-testid="bot-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="bots-h" className="flex items-center gap-2 font-bold">
            <Icon name="bot" size={18} /> Computer players
          </h3>
          <p className="text-sm text-ink-3">
            Run by the server, same rules as everyone. Always labelled CPU.
          </p>
        </div>
        {isHost && (
          <Button
            variant="outline"
            size="sm"
            icon="plus"
            disabled={full}
            onClick={() => client.send("addBot")}
            data-testid="add-bot"
          >
            Add computer
          </Button>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Difficulty</span>
        <Segmented
          label="Computer difficulty"
          options={["easy", "medium", "hard"] as const}
          value={room.settings.botLevel}
          onChange={(v) =>
            client.send("settings", { settings: { botLevel: v } })
          }
          format={(v) => LEVEL_LABEL[v]}
          disabled={!isHost}
        />
      </div>
      {bots.length === 0 && !isHost && (
        <p className="mt-3 text-sm text-ink-3">
          The host can add computer players.
        </p>
      )}
      {full && isHost && (
        <p className="mt-3 text-sm text-ink-3">
          The room is full. Remove someone to add a computer.
        </p>
      )}
    </section>
  );
}

/* ---------------- car picker ---------------- */

function CarPicker({ me }: { me: Player }) {
  const client = useRoomClient();
  const show3D = useDecorative3D();
  const set = (model: CarModel, color: PlayerColor) =>
    client.send("car", { model, color });
  return (
    <section
      aria-labelledby="car-h"
      className="rounded-card border border-line bg-surface p-4"
      data-testid="car-picker"
    >
      <h2 id="car-h" className="eyebrow mb-2">
        Your car
      </h2>
      <div className="h-44 overflow-hidden rounded-card bg-bg-2">
        {show3D ? (
          <Suspense fallback={null}>
            <CarPreview model={me.car.model} color={me.car.color} />
          </Suspense>
        ) : (
          <div className="grid h-full place-items-center">
            <Icon
              name="car"
              size={72}
              style={{ color: PLAYER_HEX[me.car.color] }}
            />
          </div>
        )}
      </div>
      <div
        role="radiogroup"
        aria-label="Car model"
        className="mt-3 grid grid-cols-3 gap-2"
      >
        {CAR_MODELS.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={me.car.model === m}
            onClick={() => set(m, me.car.color)}
            className={cn(
              "press h-11 rounded-control border-2 text-sm font-bold",
              me.car.model === m
                ? "border-accent bg-accent text-accent-ink"
                : "border-line bg-surface-2 text-ink-2 hover:border-line-strong",
            )}
          >
            {CAR_LABEL[m]}
          </button>
        ))}
      </div>
      <div
        role="radiogroup"
        aria-label="Car colour"
        className="mt-3 flex flex-wrap gap-2"
      >
        {PLAYER_COLORS.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={me.car.color === c}
            aria-label={`Colour ${c}`}
            onClick={() => set(me.car.model, c)}
            className={cn(
              "press h-9 w-9 rounded-full border-[3px]",
              me.car.color === c ? "border-ink" : "border-transparent",
            )}
            style={{ background: `var(--p${c})` }}
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-3">
        All cars drive the same. Pick the one you like the look of.
      </p>
    </section>
  );
}

/* ---------------- invite ---------------- */

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function inviteText(room: RoomState) {
  return `Join my Wildcard room "${room.name}"! Code ${room.code}\n${inviteLink(room.code)}`;
}

export function InviteCard({ room }: { room: RoomState }) {
  const { t } = useSettings();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const doCopy = async () => {
    const ok = await copyText(inviteText(room));
    setCopied(ok);
    toast(
      ok
        ? { text: t("copied"), tone: "success", icon: "check" }
        : {
            text: "Couldn't copy. Long-press the code instead.",
            tone: "warning",
            icon: "info",
          },
    );
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  const waHref = `https://wa.me/?text=${encodeURIComponent(inviteText(room))}`;
  const share = (e: React.MouseEvent) => {
    const embedded = window.self !== window.top;
    if (!navigator.share || embedded) return;
    e.preventDefault();
    navigator
      .share({ title: "Join my Wildcard room", text: inviteText(room) })
      .catch(() => {});
  };

  return (
    <section
      aria-labelledby="invite-h"
      className="rounded-card border border-line bg-surface p-4"
    >
      <h2 id="invite-h" className="eyebrow mb-3">
        {t("roomCode")}
      </h2>
      <div data-testid="room-code" data-code={room.code}>
        <RoomCodeTiles code={room.code} size="md" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button
          variant="primary"
          icon={copied ? "check" : "copy"}
          onClick={doCopy}
        >
          {copied ? t("copied") : t("copyInvite")}
        </Button>
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={share}
          className="press lip-line font-display inline-flex h-12 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-base font-bold whitespace-nowrap text-ink hover:bg-surface-2"
        >
          <Icon name="whatsapp" size={18} />
          {t("shareWhatsApp")}
        </a>
      </div>
      {room.hasPassword && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-3">
          <Icon name="lock" size={14} /> Password protected. Share the password
          separately.
        </p>
      )}
    </section>
  );
}

/* ---------------- players ---------------- */

export function PlayerGrid({
  room,
  isHost,
}: {
  room: RoomState;
  isHost: boolean;
}) {
  const { t } = useSettings();
  const client = useRoomClient();
  const [menu, setMenu] = useState<Player | null>(null);
  const [confirmKick, setConfirmKick] = useState(false);
  const close = () => {
    setMenu(null);
    setConfirmKick(false);
  };
  const empties = Math.max(
    0,
    Math.min(room.maxPlayers, Math.max(4, room.players.length + 1)) -
      room.players.length,
  );
  return (
    <ul
      className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2 lg:grid-cols-3"
      aria-live="polite"
      data-testid="player-list"
    >
      {room.players.map((p) => (
        <li key={p.id} className="anim-pop min-w-0">
          <PlayerTile
            p={p}
            canRemove={isHost && !p.isYou}
            onRemove={() =>
              p.isBot ? client.send("removeBot", { id: p.id }) : setMenu(p)
            }
          />
        </li>
      ))}
      {Array.from({ length: empties }, (_, i) => (
        <li key={`empty-${i}`} className="min-w-0">
          <div className="flex h-full min-h-[84px] w-full items-center gap-3 rounded-card border-2 border-dashed border-line p-3 text-ink-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-dashed border-line-strong">
              <Icon name="plus" size={18} />
            </span>
            <span className="text-sm font-semibold">{t("emptySeat")}</span>
          </div>
        </li>
      ))}
      <Modal
        open={!!menu}
        onClose={close}
        title={menu ? (confirmKick ? `Remove ${menu.name}?` : menu.name) : ""}
        footer={
          menu &&
          (confirmKick ? (
            <>
              <Button variant="outline" onClick={() => setConfirmKick(false)}>
                Keep them
              </Button>
              <Button
                variant="danger"
                icon="logout"
                onClick={() => {
                  client.send("kick", { id: menu.id });
                  close();
                }}
                data-testid="kick-confirm"
              >
                Remove
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={close}>
              Cancel
            </Button>
          ))
        }
      >
        {menu && !confirmKick && (
          <div className="flex flex-col gap-2" data-testid="player-actions">
            <Button
              variant="outline"
              icon="crown"
              disabled={menu.connection !== "online"}
              onClick={() => {
                client.send("transferHost", { id: menu.id });
                close();
              }}
              data-testid="make-host"
            >
              Make {menu.name} the host
            </Button>
            <Button
              variant="outline"
              icon="logout"
              onClick={() => setConfirmKick(true)}
              data-testid="kick"
            >
              Remove from the room
            </Button>
          </div>
        )}
        {menu && confirmKick && (
          <p className="text-ink-2">
            They'll be sent out of this room and can't rejoin it with this code.
          </p>
        )}
      </Modal>
    </ul>
  );
}

function PlayerTile({
  p,
  canRemove,
  onRemove,
}: {
  p: Player;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { t } = useSettings();
  const offline = !p.isBot && p.connection !== "online";
  return (
    <div
      className={cn(
        "relative flex min-h-[84px] items-center gap-3 rounded-card border-2 bg-surface p-3",
        p.isYou ? "border-accent" : "border-line",
      )}
      data-player={p.name}
      data-bot={p.isBot ? "1" : undefined}
    >
      <Avatar face={p.face} color={p.color} size={48} dimmed={offline} />
      <div className={cn("min-w-0 flex-1", canRemove && "pr-8")}>
        <div className="flex items-start gap-1.5">
          {/* Names wrap to a second line rather than being cut off (guest names are at most 16 characters). */}
          <span
            className="line-clamp-2 font-bold leading-snug break-words"
            title={p.name}
          >
            {p.name}
          </span>
          {p.isHost && (
            <span title={t("host")} className="mt-0.5 shrink-0 text-warning">
              <Icon name="crown" size={15} />
              <span className="sr-only">{t("host")}</span>
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {p.isBot ? (
            <>
              <Badge icon="bot">CPU</Badge>
              <span className="text-xs font-semibold text-ink-3">
                {LEVEL_LABEL[p.botLevel ?? "medium"]}
              </span>
            </>
          ) : offline ? (
            <Badge tone="warning" icon="wifiOff">
              {t("reconnecting")}
            </Badge>
          ) : p.isHost ? (
            <Badge tone="neutral" icon="crown">
              {t("host")}
            </Badge>
          ) : p.ready ? (
            <Badge tone="success" icon="check">
              {t("ready")}
            </Badge>
          ) : (
            <Badge>{t("notReady")}</Badge>
          )}
          {p.isYou && <Badge tone="accent">{t("you")}</Badge>}
        </div>
      </div>
      {canRemove && (
        <button
          onClick={onRemove}
          aria-label={p.isBot ? `Remove ${p.name}` : `Options for ${p.name}`}
          title={p.isBot ? `Remove ${p.name}` : `Options for ${p.name}`}
          className="absolute top-1 right-1 grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
          data-testid={p.isBot ? "remove-bot" : "player-menu"}
        >
          <Icon name={p.isBot ? "x" : "more"} size={17} />
        </button>
      )}
    </div>
  );
}

/* ---------------- actions ---------------- */

function ActionBar({
  room,
  me,
  canStart,
  startHint,
  gameName,
}: {
  room: RoomState;
  me: Player;
  canStart: boolean;
  startHint: string;
  gameName: string;
}) {
  const { t } = useSettings();
  const client = useRoomClient();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {!me.isHost && (
          <Button
            variant={me.ready ? "outline" : "primary"}
            size="lg"
            icon={me.ready ? "check" : undefined}
            className={cn("flex-1", me.ready && "border-success text-success")}
            aria-pressed={me.ready}
            onClick={() => client.send("ready", { ready: !me.ready })}
            data-testid="ready"
          >
            {me.ready ? t("ready") : t("imReady")}
          </Button>
        )}
        {me.isHost && (
          <Button
            variant="primary"
            size="lg"
            icon="play"
            className="flex-1"
            disabled={!canStart}
            onClick={() => client.send("start")}
            data-testid="start"
          >
            {t("startGame", { game: gameName })}
          </Button>
        )}
      </div>
      <p
        className="text-center text-sm font-semibold text-ink-3"
        aria-live="polite"
        data-testid="start-hint"
      >
        {me.isHost
          ? startHint
          : room.phase === "READY"
            ? `${t("everyoneReady")} · ${t("hostWillStart")}`
            : t("hostWillStart")}
      </p>
    </div>
  );
}

/** This room's finished matches. Temporary: it lives on the server only while the room is open. */
function RoomHistory({ room }: { room: RoomState }) {
  if (!room.history?.length) return null;
  return (
    <section
      aria-labelledby="history-h"
      className="mt-5 rounded-card border border-line bg-surface p-4"
      data-testid="room-history"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="history-h" className="text-lg font-bold">
          Matches in this room
        </h2>
        <span className="text-xs text-ink-3">Kept while the room is open</span>
      </div>
      <ol className="mt-2 divide-y divide-line">
        {room.history.map((h) => (
          <li key={h.matchNo} className="flex items-center gap-3 py-2 text-sm">
            <span className="tabular w-16 shrink-0 text-ink-3">
              Match {h.matchNo}
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {gameById(h.game)?.name ?? h.game}
            </span>
            <span className="min-w-0 truncate text-ink-2">
              {h.draw
                ? "Draw"
                : h.winners.length
                  ? `${h.winners.join(" & ")} won`
                  : "—"}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
