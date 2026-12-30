import { useEffect, useId, useState } from "react";
import { Avatar } from "../design/Avatar";
import { Backdrop } from "../design/Backdrop";
import { Button } from "../design/Button";
import { Icon } from "../design/Icon";
import { Field, Input, Segmented, Toggle } from "../design/primitives";
import { cn } from "../lib/cn";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { loadProfile, preloadRoomClient, useRoomClient } from "../room/RoomProvider";
import { FlowHeader, SlowServerNote } from "./layout";
import { gameById, type GameId } from "../data/games";

const SIZES = [2, 4, 6, 8, 12] as const;

export function CreateRoom({ game }: { game?: GameId }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const profile = loadProfile();
  const nameId = useId();
  const pwId = useId();
  const [roomName, setRoomName] = useState("");
  const [max, setMax] = useState<(typeof SIZES)[number]>(8);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => preloadRoomClient(), []);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) navigate(`/guest?next=${encodeURIComponent(game ? `/create?game=${game}` : "/create")}`, { replace: true });
  }, [profile, game]);
  if (!profile) return null;

  const pwError = usePassword && password.length > 0 && password.length < 4 ? "Use at least 4 characters." : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwError || (usePassword && !password)) return;
    setBusy(true);
    setError(null);
    const res = await client.createRoom({ name: roomName.trim() || `${profile.name}'s room`, maxPlayers: max, password: usePassword ? password : undefined, me: profile, game });
    setBusy(false);
    if (res.ok) navigate(`/room/${res.code}`, { replace: true });
    else setError(res.reason === "rate_limited" ? "You've made a lot of rooms in a short time. Wait a few minutes and try again." : "Can't reach the game server. Check your connection and try again.");
  };

  return (
    <div className={cn("min-h-dvh", game && "on-art")}>
      {game && <Backdrop id={game} />}
      <FlowHeader />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-2 pb-10">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold">{t("createTitle")}</h1>
            {game && <p className="text-ink-2">to play {gameById(game).name}. You can switch games in the room.</p>}
          </div>
          <a href={`#/guest?next=${encodeURIComponent(game ? `/create?game=${game}` : "/create")}`} className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-sm font-semibold" aria-label={`Playing as ${profile.name}. Change name or avatar`}>
            <Avatar face={profile.face} color={1} size={28} />
            {profile.name}
          </a>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          <Field label={t("roomName")} help="Optional. Shown at the top of the room." htmlFor={nameId}>
            <Input id={nameId} value={roomName} onChange={(e) => setRoomName(e.target.value.slice(0, 32))} placeholder={`${profile.name}'s room`} aria-describedby={`${nameId}-msg`} />
          </Field>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold">{t("maxPlayers")}</span>
            <Segmented label={t("maxPlayers")} options={SIZES} value={max} onChange={setMax} />
            <p className="text-sm text-ink-3">{max === 2 ? "Perfect for Four in a Row and 1-v-1s." : max <= 4 ? "Good for Ludo and small groups." : max <= 8 ? "Room for big races: up to 8 karts." : "Big groups: quizzes, Imposter and Quick Clash take up to 12."} Computer players count as players.</p>
          </div>

          <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Icon name="lock" size={15} /> {t("privateRoom")}
                </span>
                <p className="text-sm text-ink-3">{t("privateHelp")}</p>
              </div>
              <span className="mt-0.5 shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-ink-2">Always on</span>
            </div>
            <div className="h-px bg-line" />
            <Toggle checked={usePassword} onChange={setUsePassword} label={t("password")} help={t("passwordHelp")} />
            {usePassword && (
              <Field label="Room password" error={pwError} htmlFor={pwId} help="4–40 characters.">
                <div className="relative">
                  <Input id={pwId} type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value.slice(0, 40))} autoComplete="new-password" invalid={!!pwError} className="pr-20" autoFocus />
                  <button type="button" onClick={() => setShowPw((x) => !x)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md px-2 py-1 text-sm font-semibold text-ink-2 hover:bg-surface-2">
                    {showPw ? "Hide" : "Show"}
                  </button>
                </div>
              </Field>
            )}
          </div>

          <Button type="submit" variant="primary" size="lg" full loading={busy} disabled={usePassword && (!password || !!pwError)}>
            {t("createCta")}
          </Button>
          <SlowServerNote waiting={busy} />
          {error && (
            <p role="alert" className="rounded-control bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
              {error}
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
