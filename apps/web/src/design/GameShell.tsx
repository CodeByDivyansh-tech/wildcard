import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { EMOJIS, QUICK_LINES } from "@toli/shared";
import { Button, IconButton } from "./Button";
import { Icon, type IconName } from "./Icon";
import { Modal, Toggle } from "./primitives";
import { cn } from "../lib/cn";
import { buzz } from "../lib/motion";
import { useSettings } from "../lib/settings";
import { useMuted } from "../lib/sound";
import type { RoomState } from "../room/types";

/*
 * The frame every game screen shares on phones, tablets and desktop:
 *
 *   header (back · title · code · connection · reactions · help · sound · menu)
 *   stage  (the game; gets all the height that's left)
 *   controls (inside the stage, owned by each game)
 *
 * The frame is exactly the visible viewport (100dvh), so nothing scrolls the
 * page sideways or pushes controls below the fold.
 */

export function GameFrame({ children, testId }: { children: ReactNode; testId?: string }) {
  // The page behind a game never scrolls; this also stops pull-to-refresh fights with swipes.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, []);
  return (
    <div className="game-frame" data-testid={testId}>
      {children}
    </div>
  );
}

export function GameHeader({
  title,
  subtitle,
  onBack,
  backLabel,
  onHelp,
  connection,
  reactions,
  menu,
}: {
  title: string;
  subtitle?: ReactNode;
  onBack: () => void;
  backLabel: string;
  onHelp?: () => void;
  connection?: RoomState["connection"];
  reactions?: ReactNode;
  /** Extra rows for the game menu (for example "Leave room"). */
  menu?: ReactNode;
}) {
  return (
    <header className="safe-top relative z-30 shrink-0 border-b border-line bg-bg">
      <div className="mx-auto flex h-[52px] w-full max-w-6xl items-center gap-0.5 px-1 sm:h-14 sm:gap-1 sm:px-3">
        <IconButton icon="chevronLeft" label={backLabel} onClick={onBack} size={44} data-testid="game-back" />
        <div className="min-w-0 flex-1 pl-0.5">
          <h1 className="truncate text-base leading-tight font-bold sm:text-base" data-testid="game-title">
            {title}
          </h1>
          {subtitle && <div className="flex items-center gap-1.5 overflow-hidden text-xs leading-tight font-semibold whitespace-nowrap text-ink-3">{subtitle}</div>}
        </div>
        {connection && <ConnectionChip state={connection} />}
        {reactions}
        {onHelp && <IconButton icon="help" label="How to play" onClick={onHelp} size={44} data-testid="game-help" />}
        {/* On narrow phones there is room for one of the two, and sound is in the settings sheet as well. */}
        <span className={onHelp ? "hidden min-[400px]:inline-flex" : "inline-flex"}>
          <MuteToggle />
        </span>
        <GameMenu onHelp={onHelp} extra={menu} />
      </div>
    </header>
  );
}

/** Room code and match number, kept short so they never get cut off. */
export function RoomSubtitle({ room }: { room: RoomState }) {
  const party = room.party;
  return (
    <>
      <span className="font-display tabular tracking-[0.1em] text-accent-text" data-testid="game-code">
        {room.code}
      </span>
      <span aria-hidden>·</span>
      {party ? (
        <span className="truncate text-rani-text">
          Party {party.index + 1}/{party.queue.length}
        </span>
      ) : (
        <span data-testid="game-match" aria-label={`Match ${room.matchNo + 1}`}>
          <span className="min-[360px]:hidden" aria-hidden>
            M{room.matchNo + 1}
          </span>
          <span className="hidden min-[360px]:inline" aria-hidden>
            Match {room.matchNo + 1}
          </span>
        </span>
      )}
    </>
  );
}

function ConnectionChip({ state }: { state: RoomState["connection"] }) {
  const map = {
    online: { dot: "bg-success", text: "text-ink-2", label: "Online", icon: "wifi" as IconName },
    reconnecting: { dot: "bg-warning anim-pulse", text: "text-warning", label: "Reconnecting", icon: "refresh" as IconName },
    offline: { dot: "bg-danger", text: "text-danger", label: "Offline", icon: "wifiOff" as IconName },
  }[state];
  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={`Connection: ${map.label}`}
      title={`Connection: ${map.label}`}
      className={cn("mx-0.5 inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-1.5 text-xs font-bold min-[430px]:gap-1.5 min-[430px]:border min-[430px]:border-line min-[430px]:bg-surface min-[430px]:px-2", map.text)}
      data-testid="connection"
      data-state={state}
    >
      <span className={cn("h-2 w-2 rounded-full", map.dot)} />
      <Icon name={map.icon} size={14} className={state === "reconnecting" ? "anim-spin" : undefined} />
      <span className="hidden min-[430px]:inline">{map.label}</span>
    </span>
  );
}

function MuteToggle() {
  const [muted, setMuted] = useMuted();
  return <IconButton icon={muted ? "volumeOff" : "volume"} label={muted ? "Turn sound on" : "Mute sound"} aria-pressed={muted} onClick={() => setMuted(!muted)} size={44} data-testid="game-mute" />;
}

/** Game settings: how to play, sound, theme, low-data. No language switch in games. */
function GameMenu({ onHelp, extra }: { onHelp?: () => void; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const s = useSettings();
  const [muted, setMuted] = useMuted();
  return (
    <>
      <IconButton icon="settings" label="Game settings" onClick={() => setOpen(true)} size={44} data-testid="game-menu" />
      <Modal open={open} onClose={() => setOpen(false)} title="Game settings">
        <div className="flex flex-col gap-4" data-testid="game-menu-sheet">
          {onHelp && (
            <button
              className="press flex h-12 items-center gap-3 rounded-control border border-line bg-surface-2 px-4 text-left font-bold"
              onClick={() => {
                setOpen(false);
                onHelp();
              }}
            >
              <Icon name="help" size={20} />
              How to play
              <Icon name="chevronRight" size={18} className="ml-auto text-ink-3" />
            </button>
          )}
          <Toggle checked={!muted} onChange={(v) => setMuted(!v)} label="Sound" help="Moves, coins, countdowns and wins." />
          <Toggle checked={s.theme === "dark"} onChange={s.toggleTheme} label="Dark theme" help="Easier on the eyes at night." />
          <Toggle checked={s.lowData} onChange={s.setLowData} label="Low-data mode" help="Fewer animations and effects. Smoother on older phones and slow networks." />
          {extra && <div className="flex flex-col gap-2 border-t border-line pt-4">{extra}</div>}
        </div>
      </Modal>
    </>
  );
}

/**
 * Reactions and quick chat in a small panel under the header, so they never
 * sit on top of a game's controls. Rate limiting stays with the caller.
 */
export function ReactionsButton({ onReact, onChat }: { onReact: (emoji: string) => void; onChat: (line: string) => void }) {
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), btn.current?.focus());
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <>
      <IconButton
        ref={btn}
        icon="smile"
        label="Reactions and chat"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((o) => !o);
          setLines(false);
        }}
        size={44}
        className={open ? "bg-surface-2 text-ink" : undefined}
        data-testid="reactions-toggle"
      />
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label="Reactions and quick chat"
          className="absolute top-[calc(100%+6px)] right-2 z-40 w-[min(340px,calc(100vw-16px))] rounded-card border border-line bg-surface p-2.5 shadow-3"
          data-testid="reactions-panel"
        >
          <div className="flex justify-between gap-1" role="group" aria-label="Send a reaction">
            {EMOJIS.map((e) => (
              <button
                key={e}
                onClick={() => {
                  onReact(e);
                  setOpen(false);
                }}
                aria-label={`React ${e}`}
                className="press grid h-11 w-11 place-items-center rounded-full text-xl hover:bg-surface-2"
              >
                {e}
              </button>
            ))}
          </div>
          <button
            className="mt-1.5 flex h-10 w-full items-center gap-2 rounded-control px-2.5 text-sm font-bold text-ink-2 hover:bg-surface-2"
            aria-expanded={lines}
            onClick={() => setLines((l) => !l)}
            data-testid="chat-toggle"
          >
            <Icon name="message" size={18} />
            Quick chat
            <Icon name="chevronDown" size={16} className={cn("ml-auto transition-transform", lines && "rotate-180")} />
          </button>
          {lines && (
            <div className="mt-1 grid max-h-[40dvh] grid-cols-2 gap-1.5 overflow-y-auto" data-testid="chat-lines">
              {QUICK_LINES.map((line) => (
                <button
                  key={line}
                  className="press min-h-11 rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-left text-sm leading-snug font-semibold"
                  onClick={() => {
                    onChat(line);
                    setOpen(false);
                  }}
                >
                  {line}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** One arcade key. Fires once per press (holding it doesn't repeat), works with touch, mouse and keyboard. */
export function ArcadePad({
  icon,
  label,
  onPress,
  disabled,
  control,
  className,
  showLabel = true,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  control?: string;
  className?: string;
  showLabel?: boolean;
}) {
  const [down, setDown] = useState(false);
  const up = () => setDown(false);
  return (
    <button
      type="button"
      className={cn("pad", className)}
      data-pressed={down ? "1" : "0"}
      data-control={control}
      aria-label={label}
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault();
        if (disabled) return;
        setDown(true);
        buzz(6);
        onPress();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Keyboard activation (Enter/Space on a focused key); pointer presses already fired.
        if (e.detail === 0 && !disabled) onPress();
      }}
    >
      <span className="flex flex-col items-center gap-0.5">
        <Icon name={icon} size={26} strokeWidth={2.6} />
        {showLabel && <span className="text-xs leading-none font-extrabold tracking-[0.08em] uppercase opacity-75">{label}</span>}
      </span>
    </button>
  );
}

/**
 * Centres a box of a fixed aspect ratio in whatever space is left, as large as
 * it fits. Boards (Ludo, Snakes, Carrom, Four in a Row) use it so they're never
 * cut off and never stretched.
 */
export function FitBox({ ratio = 1, max = 820, children, className, testId }: { ratio?: number; max?: number; children: ReactNode; className?: string; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const cw = el.clientWidth, ch = el.clientHeight;
      if (!cw || !ch) return;
      const w = Math.floor(Math.min(cw, ch * ratio, max));
      setSize((s) => (s && s.w === w ? s : { w, h: Math.floor(w / ratio) }));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio, max]);
  return (
    <div ref={ref} className={cn("relative grid min-h-0 w-full flex-1 place-items-center", className)} data-testid={testId}>
      {size && (
        <div className="relative" style={{ width: size.w, height: size.h }}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Connection trouble inside the stage: a small notice, or a full cover when nothing can happen until it's back. */
export function ConnectionNotice({ state, blocking, note }: { state: RoomState["connection"]; blocking?: boolean; note?: string }) {
  if (state === "online") return null;
  const offline = state === "offline";
  if (!blocking)
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex justify-center px-3" role="alert" data-testid="connection-notice">
        <span className={cn("flex max-w-full items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold shadow-2", offline ? "bg-danger text-white" : "bg-warning-soft text-warning")}>
          <Icon name={offline ? "wifiOff" : "refresh"} size={16} className={offline ? "" : "anim-spin"} />
          <span className="truncate">{note ?? (offline ? "Connection lost. Trying again…" : "Reconnecting…")}</span>
        </span>
      </div>
    );
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-night/70 p-6 text-center text-on-night" role="alert" data-testid="connection-notice">
      <div className="flex max-w-xs flex-col items-center gap-2">
        <Icon name={offline ? "wifiOff" : "refresh"} size={34} className={offline ? "" : "anim-spin"} />
        <p className="font-display text-xl font-extrabold">{offline ? "Connection lost" : "Reconnecting…"}</p>
        <p className="text-sm opacity-85">{note ?? "Your seat is kept. The game carries on as soon as you're back."}</p>
      </div>
    </div>
  );
}

/** A message over the stage: ready, paused, game over. */
export function StageCard({ children, tone = "dark", testId }: { children: ReactNode; tone?: "dark" | "clear"; testId?: string }) {
  return (
    <div className={cn("absolute inset-0 z-20 grid place-items-center overflow-y-auto p-4 text-center [@media(max-height:480px)]:p-2", tone === "dark" ? "bg-night/70" : "")} data-testid={testId}>
      {/* On short landscape screens the card tightens and, if still too tall, scrolls inside itself. */}
      <div className="anim-rise flex max-h-full w-full max-w-[340px] flex-col items-center gap-3 overflow-y-auto rounded-card border border-white/10 bg-night/95 px-5 py-6 text-on-night shadow-3 [@media(max-height:480px)]:max-w-[520px] [@media(max-height:480px)]:gap-2 [@media(max-height:480px)]:py-3">{children}</div>
    </div>
  );
}

export function StageButton({ children, onClick, icon, variant = "accent", testId }: { children: ReactNode; onClick: () => void; icon?: IconName; variant?: "accent" | "ghost"; testId?: string }) {
  return (
    <Button variant={variant === "accent" ? "primary" : "outline"} size="lg" icon={icon} onClick={onClick} data-testid={testId} className={cn("w-full", variant === "accent" && "!border-transparent !bg-[#f3c65d] !text-[#242824]", variant === "ghost" && "!border-white/25 !bg-transparent !text-on-night")}>
      {children}
    </Button>
  );
}
