import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSettings } from "../lib/settings";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./Icon";
import { WildMark } from "./Suit";

/* ---------- Field + Input ---------- */

export function Field({
  label,
  help,
  error,
  children,
  htmlFor,
}: {
  label: string;
  help?: string;
  error?: string | null;
  children: ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-msg`} role="alert" className="flex items-start gap-1.5 text-sm text-danger">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : help ? (
        <p id={`${htmlFor}-msg`} className="text-sm text-ink-3">
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ invalid, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        "h-12 w-full rounded-md border-2 bg-surface px-3.5 text-base text-ink placeholder:text-ink-3",
        "outline-none transition-colors focus:border-accent",
        invalid ? "border-danger" : "border-line-strong",
        className,
      )}
      {...rest}
    />
  );
}

/* ---------- Toggle ---------- */

export function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {label}
        </label>
        {help && <p className="text-sm text-ink-3">{help}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-surface-3")}
      >
        <span
          className={cn("absolute top-0.5 left-0.5 h-6 w-6 rounded-full shadow-1 transition-transform", checked ? "translate-x-5 bg-white" : "bg-ink-3")}
        />
      </button>
    </div>
  );
}

/* ---------- Segmented choice (e.g. max players) ---------- */

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  format,
  disabled,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  format?: (v: T) => string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border-2 border-line-strong bg-surface p-1">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          role="radio"
          aria-checked={o === value}
          disabled={disabled}
          onClick={() => onChange(o)}
          className={cn(
            "min-h-10 flex-1 rounded-control px-1.5 text-sm leading-tight font-semibold transition-colors disabled:opacity-60",
            o === value ? "bg-primary text-primary-ink" : "text-ink-2 enabled:hover:bg-surface-2",
          )}
        >
          {format ? format(o) : o}
        </button>
      ))}
    </div>
  );
}

/* ---------- Chip / Badge ---------- */

export function Badge({ children, tone = "neutral", icon, className }: { children: ReactNode; tone?: "neutral" | "accent" | "marigold" | "success" | "warning" | "danger" | "info"; icon?: IconName; className?: string }) {
  const tones = {
    neutral: "bg-surface-2 text-ink-2",
    accent: "bg-accent text-accent-ink",
    marigold: "bg-marigold-soft text-marigold-text",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
    info: "bg-info-soft text-info",
  } as const;
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap", tones[tone], className)}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </span>
  );
}

/* ---------- Connection status: colour + icon + words, never colour alone ---------- */

export type Connection = "online" | "reconnecting" | "offline";

export function ConnectionPill({ state, labels }: { state: Connection; labels: Record<Connection, string> }) {
  const map = {
    online: { dot: "bg-success", text: "text-ink-2", icon: "wifi" as const },
    reconnecting: { dot: "bg-warning anim-pulse", text: "text-warning", icon: "refresh" as const },
    offline: { dot: "bg-danger", text: "text-danger", icon: "wifiOff" as const },
  }[state];
  return (
    <span role="status" aria-live="polite" className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-xs font-semibold", map.text)}>
      <span className={cn("h-2 w-2 rounded-full", map.dot)} />
      <Icon name={map.icon} size={14} />
      <span className="hidden min-[480px]:inline">{labels[state]}</span>
    </span>
  );
}

/* ---------- Room code tiles: the product's signature element ---------- */

export function RoomCodeTiles({ code, size = "md" }: { code: string; size?: "sm" | "md" | "lg" }) {
  const s = { sm: "h-8 w-7 text-base rounded-control", md: "h-12 w-10 text-2xl rounded-control", lg: "h-16 w-[52px] text-3xl rounded-control" }[size];
  return (
    <span className="inline-flex flex-col items-start gap-1.5">
      <span className="inline-flex gap-1.5" aria-label={`Room code ${code.split("").join(" ")}`} role="img">
        {code.split("").map((c, i) => (
          <span key={i} aria-hidden className={cn("font-display grid place-items-center border-2 border-line-strong bg-surface font-bold text-ink lip-line tabular", s)}>
            {c}
          </span>
        ))}
      </span>
    </span>
  );
}

/* ---------- Modal: bottom sheet on phones, dialog on larger screens ---------- */

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; /** For pictures side by side. */ wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // A dialog always wears the chosen theme, even when it opens from the homepage's dark header.
  const { theme } = useSettings();
  // A live match draws the page again and again: that must not move the focus or the scroll position.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => node?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [];
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key === "Tab") {
        const f = Array.from(focusables());
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus();
    };
  }, [open]);

  if (!open) return null;
  // At the end of the page: inside a blurred bar, "fixed" would mean fixed to that bar.
  return createPortal(
    <div data-theme={theme} className="fixed inset-0 z-50 flex items-end justify-center text-ink sm:items-center" role="presentation">
      <div className="absolute inset-0" style={{ background: "var(--scrim)" }} onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn("relative max-h-[88dvh] w-full overflow-auto glass-sheet rounded-t-sheet border p-5 safe-bottom sm:rounded-sheet", wide ? "sm:max-w-3xl" : "sm:max-w-md")}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-surface-3 sm:hidden" aria-hidden />
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-bold">
            {title}
          </h2>
          <button onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2">
            <Icon name="x" size={20} />
          </button>
        </div>
        <div>{children}</div>
        {footer && <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Card ---------- */

export function Card({ children, className, as: As = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "li" }) {
  return <As className={cn("rounded-lg border border-line bg-surface shadow-1", className)}>{children}</As>;
}

/* ---------- Logo: the Wild card, tilted as if just played ---------- */

export function Logo({ size = 32, withWord = true }: { size?: number; withWord?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size * 0.86} height={size} viewBox="0 0 28 32.5" aria-hidden>
        <g transform="rotate(8 14 16)">
          <rect x="3.5" y="2.5" width="21" height="27.5" rx="4" fill="#fff" stroke="var(--ink)" strokeWidth="1.8" />
          <WildMark x={6.4} y={8.6} size={15.2} />
        </g>
      </svg>
      {withWord && (
        <span className="font-display text-xl leading-none font-extrabold" style={{ letterSpacing: "-0.02em" }}>
          wildcard
        </span>
      )}
    </span>
  );
}

/* ---------- Spinner ---------- */

export function Spinner({ size = 24 }: { size?: number }) {
  return <span role="progressbar" aria-label="Loading" className="anim-spin inline-block rounded-full border-[3px] border-surface-3 border-t-accent" style={{ width: size, height: size }} />;
}
