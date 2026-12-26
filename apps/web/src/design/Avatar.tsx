import { cn } from "../lib/cn";

/**
 * Avatar system: every player is a "token" – a disc in their seat colour with
 * a face they pick. Seat colour = identity on boards; face = personality.
 * Pure SVG, ~0 bytes of image data, crisp at any size.
 */
export const FACES = ["smile", "grin", "wink", "cool", "wow", "sleepy", "cheeky", "starry", "calm", "laugh", "shy", "boss"] as const;
export type Face = (typeof FACES)[number];
export const PLAYER_COLORS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

const INK = "#17181c";

function FaceMarks({ face }: { face: Face }) {
  const eye = (cx: number) => <circle cx={cx} cy={21} r={2.6} fill={INK} />;
  switch (face) {
    case "smile":
      return (<>{eye(16)}{eye(32)}<path d="M16 29c4 4.5 12 4.5 16 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></>);
    case "grin":
      return (<>{eye(16)}{eye(32)}<path d="M14 27h20c-1 6-5.5 8.5-10 8.5S15 33 14 27z" fill={INK} /><path d="M17 28h14" stroke="#fff" strokeWidth={2} /></>);
    case "wink":
      return (<>{eye(16)}<path d="M29 21.5h6" stroke={INK} strokeWidth={2.6} strokeLinecap="round" /><path d="M17 29c3.5 3.5 10.5 3.5 14 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></>);
    case "cool":
      return (<><path d="M9 18h30v3.5c0 3-2 5-5 5h-4c-3 0-5-2-5-5h-2c0 3-2 5-5 5h-4c-3 0-5-2-5-5z" fill={INK} /><path d="M18 31.5c3.5 2 8.5 2 12 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></>);
    case "wow":
      return (<>{eye(16)}{eye(32)}<ellipse cx={24} cy={31} rx={3.6} ry={4.4} fill={INK} /></>);
    case "sleepy":
      return (<><path d="M13 22c2 1.5 4.5 1.5 6.5 0M28.5 22c2 1.5 4.5 1.5 6.5 0" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" /><path d="M20 31h8" stroke={INK} strokeWidth={2.6} strokeLinecap="round" /></>);
    case "cheeky":
      return (<>{eye(16)}{eye(32)}<path d="M16 28.5c4 3.5 12 3.5 16 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /><path d="M25 30.5h5v3.5a2.5 2.5 0 01-5 0z" fill="#e5484d" /></>);
    case "starry":
      return (<><path d="M16 17.5l1.3 2.6 2.8.4-2 2 .5 2.8-2.6-1.4-2.6 1.4.5-2.8-2-2 2.8-.4zM32 17.5l1.3 2.6 2.8.4-2 2 .5 2.8-2.6-1.4-2.6 1.4.5-2.8-2-2 2.8-.4z" fill={INK} /><path d="M16 29c4 4.5 12 4.5 16 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></>);
    case "calm":
      return (<><path d="M13 21.5c2-1.8 4.5-1.8 6.5 0M28.5 21.5c2-1.8 4.5-1.8 6.5 0" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" /><path d="M19 30c3 2.2 7 2.2 10 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" /></>);
    case "laugh":
      return (<><path d="M13 22l3.5-2.5L20 22M28 22l3.5-2.5L35 22" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M15 27h18c-1.5 6-5 8-9 8s-7.5-2-9-8z" fill={INK} /></>);
    case "shy":
      return (<>{eye(16)}{eye(32)}<circle cx={12} cy={27} r={3} fill="#ffffff" opacity={0.45} /><circle cx={36} cy={27} r={3} fill="#ffffff" opacity={0.45} /><path d="M20.5 30.5c2 1.3 5 1.3 7 0" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" /></>);
    case "boss":
      return (<><path d="M12.5 17.5l7 2.5M35.5 17.5l-7 2.5" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />{eye(17)}{eye(31)}<path d="M18 31.5h12" stroke={INK} strokeWidth={2.6} strokeLinecap="round" /></>);
  }
}

export function Avatar({
  face,
  color,
  size = 48,
  ring,
  dimmed,
  className,
  label,
}: {
  face: Face;
  color: PlayerColor;
  size?: number;
  ring?: boolean;
  dimmed?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <span
      className={cn("relative inline-flex shrink-0 rounded-full", ring && "ring-[3px] ring-accent ring-offset-2 ring-offset-surface", className)}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 48 48" width={size} height={size} className={cn("rounded-full", dimmed && "grayscale opacity-45")}>
        <circle cx={24} cy={24} r={24} fill={`var(--p${color})`} />
        {/* soft top highlight: a flat shape, not a gradient */}
        <path d="M6 18a19 19 0 0136 0" stroke="#ffffff" strokeOpacity={0.22} strokeWidth={4} fill="none" strokeLinecap="round" />
        <FaceMarks face={face} />
      </svg>
    </span>
  );
}

export function AvatarPicker({ value, color, onChange }: { value: Face; color: PlayerColor; onChange: (f: Face) => void }) {
  return (
    <div role="radiogroup" aria-label="Avatar" className="grid grid-cols-6 gap-2 sm:gap-3">
      {FACES.map((f) => {
        const selected = f === value;
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`Face: ${f}`}
            onClick={() => onChange(f)}
            className={cn(
              "press grid aspect-square place-items-center rounded-control border-2",
              selected ? "border-ink bg-surface-2" : "border-transparent hover:bg-surface-2",
            )}
          >
            <Avatar face={f} color={color} size={40} />
          </button>
        );
      })}
    </div>
  );
}
