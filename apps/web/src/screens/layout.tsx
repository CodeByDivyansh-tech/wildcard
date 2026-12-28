import { useState, type ReactNode } from "react";
import { Button, IconButton } from "../design/Button";
import { Icon, type IconName } from "../design/Icon";
import { ConnectionPill, Logo, Modal, Toggle } from "../design/primitives";
import { AutoGas, RaceGraphics } from "../design/RaceGraphics";
import { useMuted } from "../lib/sound";
import { cn } from "../lib/cn";
import { navigate, useRoute } from "../lib/router";
import { useSlowServer } from "../lib/server";
import { useSettings } from "../lib/settings";
import type { RoomState } from "../room/types";

/* ---------- Settings: theme, language, low-data ---------- */

/** Language only appears in the site's own settings (home and arcade pages), never in rooms or games. */
export function SettingsButton({
  withLanguage = false,
}: {
  withLanguage?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const s = useSettings();
  return (
    <>
      <IconButton
        icon="settings"
        label="Settings"
        onClick={() => setOpen(true)}
      />
      <Modal open={open} onClose={() => setOpen(false)} title="Settings">
        <div className="flex flex-col gap-5">
          {withLanguage && (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Language · भाषा</span>
              <div
                role="radiogroup"
                aria-label="Language"
                className="grid grid-cols-2 gap-2"
              >
                {(["en", "hi"] as const).map((l) => (
                  <button
                    key={l}
                    role="radio"
                    aria-checked={s.lang === l}
                    onClick={() => s.setLang(l)}
                    className={cn(
                      "h-11 rounded-md border-2 font-semibold",
                      s.lang === l ? "border-ink bg-surface-2" : "border-line",
                    )}
                  >
                    {l === "en" ? "English" : "हिन्दी"}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Toggle
            checked={s.theme === "dark"}
            onChange={s.toggleTheme}
            label="Dark theme"
            help="Easier on the eyes at night."
          />
          <Toggle
            checked={s.lowData}
            onChange={s.setLowData}
            label="Low-data mode"
            help="Turns off animations and the 3D race view. Useful on slow networks and older phones."
          />
          <SoundToggle />
          <AutoGas />
          {!s.lowData && <RaceGraphics />}
        </div>
      </Modal>
    </>
  );
}

function SoundToggle() {
  const [muted, setMuted] = useMuted();
  return (
    <Toggle
      checked={!muted}
      onChange={(v) => setMuted(!v)}
      label="Sound"
      help="Dice, moves, engines and celebrations."
    />
  );
}

export function ThemeButton() {
  const { theme, toggleTheme } = useSettings();
  return (
    <IconButton
      icon={theme === "dark" ? "sun" : "moon"}
      label={
        theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      }
      onClick={toggleTheme}
    />
  );
}

export function LangButton() {
  const { lang, setLang } = useSettings();
  return (
    <button
      onClick={() => setLang(lang === "en" ? "hi" : "en")}
      className="h-11 rounded-full px-3 text-sm font-bold text-ink-2 hover:bg-surface-2 hover:text-ink"
      aria-label={lang === "en" ? "हिन्दी में देखें" : "View in English"}
    >
      {lang === "en" ? "हिन्दी" : "EN"}
    </button>
  );
}

/* ---------- Site header: home, games and the party builder ---------- */

/** `night`: the homepage is dark in both themes, and its header lets the moving background through. */
export function SiteHeader({ night }: { night?: boolean } = {}) {
  const { t } = useSettings();
  const link = "inline-flex h-11 items-center rounded-control px-3.5 hover:bg-surface-3 hover:text-ink";
  return (
    <>
      <header data-theme={night ? "dark" : undefined} className={cn("sticky top-0 z-30 text-ink", night ? "bg-linear-to-b from-[#111316] from-55% to-[#111316]/0" : "border-b border-line bg-bg")}>
        <div className={cn("mx-auto flex h-16 items-center gap-1 px-4 sm:px-5", night ? "max-w-[1320px]" : "max-w-6xl")}>
          <a href="#/" aria-label="Wildcard home" className="mr-auto">
            <Logo />
          </a>
          <nav aria-label="Main" className="mr-1 hidden items-center gap-0.5 text-base font-semibold text-ink-2 md:flex">
            <a href="#/games" className={link}>
              Games
            </a>
            <a href="#/party" className={link} data-testid="nav-party">
              {t("partyShort")}
            </a>
            <a href="#/join" className={link}>
              {t("joinRoom")}
            </a>
          </nav>
          {/* The homepage is dark in both themes, so a theme button there would seem to do nothing. */}
          {!night && (
            <span className="hidden sm:block">
              <ThemeButton />
            </span>
          )}
          <SettingsButton withLanguage />
        </div>
      </header>
      <TabBar />
    </>
  );
}

/** Phones: the four places you go, always under your thumb. Never shown inside a room or a game. */
function TabBar() {
  const { t } = useSettings();
  const route = useRoute().name;
  const tabs: Array<{ href: string; label: string; icon: IconName; on: boolean }> = [
    { href: "#/", label: t("tabHome"), icon: "home", on: route === "landing" },
    { href: "#/games", label: t("tabGames"), icon: "cards", on: route === "games" || route === "game" },
    { href: "#/party", label: t("tabParty"), icon: "trophy", on: route === "partyBuilder" },
    { href: "#/join", label: t("tabJoin"), icon: "link", on: route === "join" },
  ];
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface pb-[env(safe-area-inset-bottom)] md:hidden" data-testid="tab-bar">
      <ul className="mx-auto grid max-w-md grid-cols-4">
        {tabs.map((x) => (
          <li key={x.href}>
            <a
              href={x.href}
              aria-current={x.on ? "page" : undefined}
              className={cn("relative flex h-[62px] flex-col items-center justify-center gap-0.5 text-xs font-semibold", x.on ? "text-ink" : "text-ink-3")}
            >
              {x.on && <span className="absolute top-0 h-[3px] w-10 rounded-b-full bg-rani" aria-hidden />}
              <Icon name={x.icon} size={23} />
              {x.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Shown when the game server is slow to answer, so a long wait has a reason. */
export function SlowServerNote({ waiting }: { waiting: boolean }) {
  const { t } = useSettings();
  if (!useSlowServer(waiting)) return null;
  return (
    <p role="status" className="rounded-control bg-marigold-soft px-4 py-3 text-left text-sm font-medium text-marigold-text" data-testid="slow-server">
      {t("slowServer")}
    </p>
  );
}

/* ---------- Page header for the entry flow ---------- */

export function FlowHeader({
  back = "/",
  title,
}: {
  back?: string;
  title?: string;
}) {
  return (
    <header className="mx-auto flex h-16 w-full max-w-xl items-center gap-1 px-2">
      <IconButton
        icon="chevronLeft"
        label="Back"
        onClick={() =>
          window.history.length > 1 ? window.history.back() : navigate(back)
        }
      />
      <a href="#/" className="ml-1" aria-label="Wildcard home">
        <Logo size={24} withWord={!title} />
      </a>
      {title && (
        <span className="ml-2 truncate text-sm font-semibold text-ink-2">
          {title}
        </span>
      )}
      <div className="ml-auto flex items-center">
        <SettingsButton />
      </div>
    </header>
  );
}

/* ---------- Room header: the room code is always visible ---------- */

export function RoomHeader({
  room,
  onLeave,
  center,
  extra,
}: {
  room: RoomState;
  onLeave: () => void;
  center?: ReactNode;
  extra?: ReactNode;
}) {
  const { t } = useSettings();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-2 sm:gap-2 sm:px-4">
        <IconButton icon="chevronLeft" label={t("leave")} onClick={onLeave} data-testid="leave-room" />
        <div className="min-w-0 flex-1">
          {center ?? (
            <>
              <div className="truncate text-base font-bold leading-tight">
                {room.name}
              </div>
              <div className="text-xs font-semibold text-ink-3">
                <span className="max-[379px]:sr-only">{t("roomCode")}</span>{" "}
                <span className="font-display tabular tracking-[0.12em] text-accent-text">
                  {room.code}
                </span>
              </div>
            </>
          )}
        </div>
        <ConnectionPill
          state={room.connection}
          labels={{
            online: t("online"),
            reconnecting: t("reconnecting"),
            offline: t("offline"),
          }}
        />
        {extra}
        <MuteButton />
        <SettingsButton />
      </div>
    </header>
  );
}

/* ---------- Offline / reconnecting banner shown inside every room screen ---------- */

export function ConnectionBanner({ room }: { room: RoomState }) {
  const { t } = useSettings();
  if (room.connection === "online") return null;
  const offline = room.connection === "offline";
  return (
    <div
      role="alert"
      className={cn(
        "border-b px-4 py-2.5 text-sm font-semibold",
        offline
          ? "border-danger/30 bg-danger-soft text-danger"
          : "border-warning/30 bg-warning-soft text-warning",
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <Icon
          name={offline ? "wifiOff" : "refresh"}
          size={18}
          className={offline ? "" : "anim-spin"}
        />
        <span>
          {offline
            ? `${t("netLostTitle")}. ${t("netLostBody")}`
            : t("reconnecting")}
        </span>
      </div>
    </div>
  );
}

/* ---------- Full-page state (errors, closed rooms, invalid links) ---------- */

export function StateScreen({
  icon,
  tone = "neutral",
  title,
  body,
  actions,
  children,
  compact,
}: {
  icon: IconName;
  tone?: "neutral" | "warning" | "danger" | "info";
  title: string;
  body: string;
  actions?: ReactNode;
  children?: ReactNode;
  compact?: boolean;
}) {
  const ring = {
    neutral: "bg-surface-2 text-ink",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
    info: "bg-info-soft text-info",
  }[tone];
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-md flex-col items-center text-center",
        compact ? "gap-3 py-6" : "gap-4 px-5 py-14",
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-full",
          ring,
          compact ? "h-14 w-14" : "h-20 w-20",
        )}
      >
        <Icon name={icon} size={compact ? 26 : 36} />
      </span>
      <h1 className={cn("font-bold", compact ? "text-lg" : "text-2xl")}>
        {title}
      </h1>
      <p className={cn("text-ink-2", compact && "text-sm")}>{body}</p>
      {children}
      {actions && (
        <div className="mt-2 flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center">
          {actions}
        </div>
      )}
    </div>
  );
}

/* ---------- Footer ---------- */

export function SiteFooter() {
  const { t } = useSettings();
  return (
    <footer className="border-t border-line pb-[calc(62px+env(safe-area-inset-bottom))] md:pb-0">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-ink-3">
        <Logo size={22} />
        <p>{t("footerNote")}</p>
        <nav className="flex flex-wrap gap-4 font-semibold">
          <a className="hover:text-ink" href="#/games">
            Games
          </a>
          <a className="hover:text-ink" href="#/party">
            Game Party
          </a>
          <a className="hover:text-ink" href="#/join">
            Join with a code
          </a>
        </nav>
      </div>
    </footer>
  );
}

/* ---------- Sound on/off: one switch for every game ---------- */

export function MuteButton() {
  const [muted, setMuted] = useMuted();
  return (
    <IconButton
      icon={muted ? "volumeOff" : "volume"}
      label={muted ? "Turn sound on" : "Mute sound"}
      aria-pressed={muted}
      onClick={() => setMuted(!muted)}
    />
  );
}

/** The screen's one main action: under your thumb on phones, in the side column on wide screens. The page leaves room for it with `pb-32`. */
export function ActionBar({ children }: { children: ReactNode }) {
  return <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:border-t max-lg:border-line max-lg:bg-bg max-lg:px-4 max-lg:pt-3 max-lg:pb-[max(12px,env(safe-area-inset-bottom))]">{children}</div>;
}

export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-20 border-t border-line bg-bg px-4 pt-3 safe-bottom lg:static lg:border-0 lg:bg-transparent lg:p-0">
      {children}
    </div>
  );
}

export { Button };
