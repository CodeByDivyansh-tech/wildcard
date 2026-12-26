import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { Icon, type IconName } from "./Icon";

type Tone = "neutral" | "success" | "warning" | "danger" | "info";
interface Toast {
  id: number;
  text: string;
  tone: Tone;
  icon?: IconName;
  lead?: ReactNode;
}

const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

/** Toasts stack at the top on phones (thumbs are at the bottom) and are announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = next.current++;
    setItems((xs) => [...xs.slice(-2), { ...t, id }]);
    window.setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3200);
  }, []);

  const toneClass: Record<Tone, string> = {
    neutral: "text-ink",
    success: "text-success",
    warning: "text-warning",
    danger: "text-danger",
    info: "text-info",
  };

  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 top-[72px] z-[60] flex flex-col items-center gap-2 px-3 sm:top-auto sm:bottom-5">
        {items.map((t) => (
          <div key={t.id} className="flex max-w-sm items-center gap-2.5 rounded-full border border-line bg-surface py-2 pr-4 pl-2.5 text-sm font-semibold shadow-2">
            {t.lead ?? (t.icon && <Icon name={t.icon} size={18} className={cn("shrink-0", toneClass[t.tone])} />)}
            <span className="text-ink">{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
