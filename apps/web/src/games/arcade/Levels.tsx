import { useState } from "react";
import { Icon } from "../../design/Icon";
import { Modal } from "../../design/primitives";
import { levelOf, useArcade } from "../../lib/arcadeStore";
import { cn } from "../../lib/cn";

/**
 * The level you are on, and the way to another one. Levels you have reached
 * stay open; the next ones show what is coming. `all`: every level is open from
 * the start (they are ways to play, not steps).
 */
export function LevelButton({ game, count, name, about, all, onGo }: { game: string; count: number; name: (n: number) => string; about: (n: number) => string; all?: boolean; onGo: (n: number) => void }) {
  const [open, show] = useState(false);
  const { at, open: reached } = levelOf(useArcade(), game);
  const top = Math.max(count, reached);
  return (
    <>
      <button onClick={() => show(true)} className="press flex h-10 min-w-0 items-center gap-1.5 rounded-full border-2 border-line-strong bg-surface pr-2.5 pl-3 text-sm font-extrabold" data-testid="level-button" aria-label={`Level ${at}: ${name(at)}. Choose a level`}>
        <span className="truncate">
          Level {at}
          <span className="font-bold text-ink-2 max-[430px]:hidden"> · {name(at)}</span>
        </span>
        <Icon name="chevronDown" size={15} className="shrink-0 text-ink-3" />
      </button>
      <Modal open={open} onClose={() => show(false)} title="Choose a level">
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="levels">
          {Array.from({ length: top }, (_, i) => i + 1).map((n) => {
            const can = all || n <= reached;
            return (
              <li key={n}>
                <button
                  disabled={!can}
                  onClick={() => {
                    show(false);
                    onGo(n);
                  }}
                  aria-current={n === at || undefined}
                  data-level={n}
                  className={cn("flex w-full items-center gap-3 rounded-[16px] border-2 p-2.5 text-left", n === at ? "border-accent bg-accent-soft" : "border-line bg-surface", can ? "press" : "opacity-55")}
                >
                  <span className={cn("font-display grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-lg font-extrabold", can ? "bg-marigold text-marigold-ink" : "bg-surface-2 text-ink-3")}>{can ? n : <Icon name="lock" size={18} />}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{name(n)}</span>
                    <span className="block text-[13px] leading-snug text-ink-2">{about(n)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {!all && <p className="mt-3 text-sm text-ink-2">Finish a level to open the next one.</p>}
      </Modal>
    </>
  );
}
