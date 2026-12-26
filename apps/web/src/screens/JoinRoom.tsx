import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "../design/Avatar";
import { Button } from "../design/Button";
import { Spinner } from "../design/primitives";
import { CODE_LENGTH, checkCode, normalizeCode } from "@toli/shared";
import { navigate } from "../lib/router";
import { useSettings } from "../lib/settings";
import { cn } from "../lib/cn";
import { loadProfile, preloadRoomClient, useRoomClient } from "../room/RoomProvider";
import type { JoinFailure } from "../room/types";
import { goCreate } from "./Landing";
import { FlowHeader, SlowServerNote, StateScreen } from "./layout";

type Failure = JoinFailure;

export function JoinRoom({ code: fromLink }: { code?: string }) {
  const { t } = useSettings();
  const client = useRoomClient();
  const profile = loadProfile();
  const inputId = useId();
  const linkCheck = fromLink ? checkCode(fromLink) : null;
  const [value, setValue] = useState(linkCheck?.ok ? linkCheck.code : "");
  const [busy, setBusy] = useState(false);
  useEffect(() => preloadRoomClient(), []);
  const [failure, setFailure] = useState<{ reason: Failure; code: string; seats?: number } | null>(null);
  const started = useRef(false);

  const check = checkCode(value);
  const typedError =
    !check.ok && check.reason === "chars" ? t("errChars", { chars: check.badChars!.join(", ") }) : null;

  const [needPassword, setNeedPassword] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const attempt = async (code: string, pw?: string) => {
    if (!loadProfile()) {
      navigate(`/guest?next=/join/${code}`, { replace: true });
      return;
    }
    setBusy(true);
    setFailure(null);
    const res = await client.joinRoom(code, loadProfile()!, pw);
    setBusy(false);
    if (res.ok) navigate(`/room/${code}`, { replace: true });
    else if (res.reason === "wrong_password" && !pw) setNeedPassword(code);
    else setFailure({ reason: res.reason, code, seats: res.seats });
  };

  // Invite link: if we already know your name, go straight in.
  useEffect(() => {
    if (started.current || !linkCheck?.ok) return;
    started.current = true;
    if (!profile) navigate(`/guest?next=/join/${linkCheck.code}`, { replace: true });
    else void attempt(linkCheck.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (fromLink && linkCheck && !linkCheck.ok) {
    return (
      <Page>
        <StateScreen
          icon="link"
          tone="warning"
          title={t("invalidInviteTitle")}
          body={t("invalidInviteBody")}
          actions={
            <>
              <Button variant="primary" onClick={() => navigate("/join", { replace: true })}>
                Type the code
              </Button>
              <Button variant="outline" onClick={() => goCreate()}>
                {t("startOwn")}
              </Button>
            </>
          }
        />
      </Page>
    );
  }

  if (failure) {
    const map = {
      not_found: { icon: "info" as const, tone: "neutral" as const, title: "Room not found", body: t("errNotFound", { code: failure.code }) },
      full: { icon: "users" as const, tone: "warning" as const, title: t("roomFullTitle"), body: failure.seats ? t("errFull", { code: failure.code, max: failure.seats }) : t("errFullUnknown", { code: failure.code }) },
      expired: { icon: "clock" as const, tone: "neutral" as const, title: t("roomExpiredTitle"), body: t("errExpired", { code: failure.code }) },
      wrong_password: { icon: "lock" as const, tone: "warning" as const, title: "Wrong password", body: "Ask the host for the room password." },
      bad_code: { icon: "alert" as const, tone: "warning" as const, title: t("invalidInviteTitle"), body: t("invalidInviteBody") },
      rate_limited: { icon: "clock" as const, tone: "warning" as const, title: "Too many tries", body: "Wait a few minutes, then try the code again." },
      removed: { icon: "logout" as const, tone: "neutral" as const, title: "You were removed from this room", body: "The host removed you. You can start your own room." },
      network: { icon: "wifiOff" as const, tone: "danger" as const, title: "Can't reach the game server", body: "Check your connection and try again. If you're running Wildcard yourself, make sure the server is started." },
    }[failure.reason];
    return (
      <Page>
        <StateScreen
          {...map}
          actions={
            <>
              <Button variant="primary" icon="refresh" onClick={() => { setFailure(null); setValue(""); navigate("/join", { replace: true }); }}>
                Try another code
              </Button>
              <Button variant="outline" onClick={() => goCreate()}>
                {t("startOwn")}
              </Button>
            </>
          }
        />
      </Page>
    );
  }

  if (needPassword) {
    return (
      <Page>
        <main className="mx-auto flex max-w-xl flex-col gap-5 px-5 pt-4 pb-10">
          <div>
            <h1 className="text-2xl font-extrabold">This room has a password</h1>
            <p className="text-ink-2">Room {needPassword}. Ask the host if you don't have it.</p>
          </div>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) void attempt(needPassword, password);
            }}
          >
            <label htmlFor={`${inputId}-pw`} className="text-sm font-semibold">
              Room password
            </label>
            <input
              id={`${inputId}-pw`}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value.slice(0, 40))}
              autoFocus
              autoComplete="off"
              className="h-14 rounded-control border-2 border-line-strong bg-surface px-4 text-lg outline-none focus:border-accent"
            />
            <Button type="submit" variant="primary" size="lg" full disabled={!password} loading={busy}>
              {t("join")}
            </Button>
          </form>
        </main>
      </Page>
    );
  }

  if (busy && fromLink) {
    return (
      <Page>
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          {profile && <Avatar face={profile.face} color={3} size={64} />}
          <Spinner size={28} />
          <p className="text-lg font-bold">{t("joiningRoom", { code: value })}</p>
          <p className="text-sm text-ink-3">as {profile?.name}</p>
          <SlowServerNote waiting />
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-4 pb-10">
        <div>
          <h1 className="text-2xl font-extrabold">{t("joinTitle")}</h1>
          <p className="text-ink-2">{t("joinBody")}</p>
        </div>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (check.ok) void attempt(check.code);
          }}
        >
          <label htmlFor={inputId} className="text-sm font-semibold">
            {t("codeLabel")}
          </label>
          <CodeBoxes id={inputId} value={value} onChange={setValue} invalid={!!typedError} />
          <p id={`${inputId}-msg`} className={cn("min-h-5 text-sm", typedError ? "font-semibold text-danger" : "text-ink-3")} role={typedError ? "alert" : undefined}>
            {typedError ?? (value.length > 0 && value.length < CODE_LENGTH ? `${CODE_LENGTH - value.length} more to go` : t("orOpenLink"))}
          </p>
          <Button type="submit" variant="primary" size="lg" full disabled={!check.ok} loading={busy}>
            {t("join")}
          </Button>
          <SlowServerNote waiting={busy} />
        </form>
      </main>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <FlowHeader />
      {children}
    </div>
  );
}

/**
 * One real <input> drawn as six tiles. Paste works, autocorrect is off, and a
 * screen reader hears a single "Room code" field rather than six boxes.
 */
function CodeBoxes({ id, value, onChange, invalid }: { id: string; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <div className="pointer-events-none grid grid-cols-6 gap-1.5 sm:gap-2" aria-hidden>
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const ch = value[i];
          const active = focused && i === Math.min(value.length, CODE_LENGTH - 1);
          return (
            <span
              key={i}
              className={cn(
                "font-display grid h-16 min-w-0 place-items-center rounded-control border-2 bg-surface text-2xl font-extrabold transition-colors",
                invalid ? "border-danger" : active ? "border-accent" : ch ? "border-line-strong" : "border-line",
              )}
            >
              {ch ?? (active ? <span className="anim-pulse h-7 w-[2px] bg-accent" /> : "")}
            </span>
          );
        })}
      </div>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(normalizeCode(e.target.value).slice(0, CODE_LENGTH))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus
        inputMode="text"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-msg`}
        className="absolute inset-0 h-full w-full cursor-text rounded-control bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        style={{ fontSize: 16 }}
      />
    </div>
  );
}
