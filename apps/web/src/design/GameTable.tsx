import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { gameById, minutesLabel, playersLabel, type GameId } from "../data/games";
import { cn } from "../lib/cn";
import { useSettings } from "../lib/settings";
import type { Quality, TableScene, Thing } from "../three/table/scene";
import { hasWebGL, prefersReducedMotion, useOnScreen, usePageVisible } from "../three/support";
import { MuteButton } from "../screens/layout";
import { Button, IconButton } from "./Button";
import { posterUrl } from "./Posters";

/**
 * Where each game sits on the picture, in percent: left, top, right, bottom.
 * Measured from the 3D scene; tests/e2e_table.py checks they still match.
 */
export const SPOTS: Record<Thing, [number, number, number, number]> = {
  party: [35.5, 7, 64.5, 36],
  carrom: [20.5, 36, 46, 60],
  pool: [52, 36, 81, 56],
  ludo: [38.5, 54, 62, 76.5],
  race: [68, 65, 83, 82],
};
const ORDER: Thing[] = ["party", "carrom", "pool", "ludo", "race"];

/** Tests and curious people can force a version: localStorage "toli.table" = full, light or off. */
const forced = (): Quality | "off" | null => {
  try {
    const v = localStorage.getItem("toli.table") ?? sessionStorage.getItem("toli.table");
    return v === "full" || v === "light" || v === "off" ? v : null;
  } catch {
    return null;
  }
};

/** Which version of the table this device gets. Everyone gets at least the still picture. */
function choose(lowData: boolean): Quality | "off" {
  if (lowData || prefersReducedMotion() || !hasWebGL()) return "off";
  const f = forced();
  if (f) return f;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 4) <= 2) return "off";
  return matchMedia("(min-width: 1024px) and (pointer: fine)").matches && (nav.hardwareConcurrency ?? 4) >= 4 ? "full" : "light";
}

const whenQuiet = (run: () => void) => {
  const idle = () => ("requestIdleCallback" in window ? window.requestIdleCallback(run, { timeout: 2000 }) : setTimeout(run, 300));
  if (document.readyState === "complete") idle();
  else addEventListener("load", idle, { once: true });
};

const covers = (games: GameId[]) => games.map((id) => ({ name: gameById(id).name, cover: posterUrl(id) }));

/**
 * The table on the homepage. A picture of it shows at once and is fully usable;
 * the 3D version takes its place when the page is quiet and the device can
 * manage it. The buttons over each game are ordinary buttons either way, so
 * touch, keyboard and screen readers work the same with or without 3D.
 */
export function GameTable({ hand, deal, onDeal, onFriends, onSolo, onParty, className }: {
  hand: GameId[];
  /** Changes when a new hand is dealt. */
  deal: number;
  onDeal: () => void;
  onFriends: (id: GameId) => void;
  onSolo: (id: GameId) => void;
  onParty: () => void;
  className?: string;
}) {
  const { t, lowData } = useSettings();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TableScene | null>(null);
  const first = useRef({ hand, deal });
  const touched = useRef(false);
  const [mode, setMode] = useState(() => choose(lowData));
  const [live, setLive] = useState(false);
  const [picked, setPicked] = useState<{ thing: Thing; rolled?: number } | null>(null);
  const onScreen = useOnScreen(box, "0px");
  const visible = usePageVisible();

  useEffect(() => setMode(choose(lowData)), [lowData]);

  const wants3D = mode !== "off";
  useEffect(() => {
    if (!wants3D) return;
    let gone = false, ro: ResizeObserver | undefined;
    const el = canvas.current!, frame = box.current!;
    const stop = () => {
      scene.current?.dispose();
      scene.current = null;
      setLive(false);
    };
    const giveUp = () => {
      stop();
      try {
        sessionStorage.setItem("toli.table", "off");
      } catch {
        /* ignore */
      }
      setMode("off");
    };
    whenQuiet(async () => {
      try {
        const [{ createTable }] = await Promise.all([import("../three/table/scene"), document.fonts?.load('800 38px "Anek Latin Variable"').catch(() => undefined)]);
        if (gone) return;
        let q = choose(false) as Quality;
        const s = await createTable(el, {
          quality: q,
          hand: covers(first.current.hand),
          // Too slow? First drop the shadows, then go back to the picture.
          onSlow: () => {
            if (forced()) return;
            if (q === "light") return giveUp();
            q = "light";
            s.setQuality(q);
          },
        });
        if (gone) return s.dispose();
        scene.current = s;
        const fit = () => frame.clientWidth && s.resize(frame.clientWidth, frame.clientHeight);
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(frame);
        setLive(true);
        if (forced()) Object.assign(window, { wildcardTable: s });
        // Hello: the kart drives one quiet lap, once a visit.
        let seen = false;
        try {
          seen = !!sessionStorage.getItem("toli.tableSeen");
          sessionStorage.setItem("toli.tableSeen", "1");
        } catch {
          /* ignore */
        }
        if (!seen && !touched.current) setTimeout(() => !gone && !touched.current && s.act("race", { sound: false }), 500);
      } catch {
        if (!gone) giveUp();
      }
    });
    el.addEventListener("webglcontextlost", giveUp, { once: true });
    return () => {
      gone = true;
      ro?.disconnect();
      el.removeEventListener("webglcontextlost", giveUp);
      stop();
    };
  }, [wants3D]);

  useEffect(() => scene.current?.setActive(onScreen && visible), [onScreen, visible, live]);

  // A new hand was dealt, here or lower down the page: the cards behind the Wild card change.
  const shown = useRef(deal);
  useEffect(() => {
    if (shown.current === deal) return;
    shown.current = deal;
    scene.current?.act("party", { hand: covers(hand), sound: true });
  }, [deal, hand]);

  const tap = (thing: Thing) => {
    touched.current = true;
    if (thing === "party") {
      onDeal();
      return setPicked({ thing });
    }
    const r = scene.current?.act(thing) ?? {};
    setPicked({ thing, ...r });
  };
  const close = useCallback(() => setPicked(null), []);
  useEffect(() => {
    if (!picked) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [picked, close]);

  const lean = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !box.current) return;
    const r = box.current.getBoundingClientRect();
    scene.current?.tilt(Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)));
  };

  const nameOf = (x: Thing) => (x === "party" ? t("partyShort") : gameById(x).name);
  const g = picked && picked.thing !== "party" ? gameById(picked.thing) : null;

  return (
    <div className={cn("relative", className)} onPointerMove={lean} onPointerLeave={() => scene.current?.tilt(0, 0)} data-testid="game-table" data-live={live ? "1" : "0"} data-mode={mode}>
      <div ref={box} role="group" aria-label={t("tableLabel")} className="relative aspect-[13/10] w-full">
        <img
          src={`${import.meta.env.BASE_URL}table.webp`}
          srcSet={`${import.meta.env.BASE_URL}table-s.webp 720w, ${import.meta.env.BASE_URL}table.webp 1200w`}
          sizes="(min-width: 1024px) 860px, 100vw"
          alt=""
          width={1200}
          height={923}
          fetchPriority="high"
          decoding="async"
          className={cn("table-lamp absolute inset-0 h-full w-full transition-opacity delay-200 duration-300", live && "opacity-0")}
        />
        <canvas ref={canvas} aria-hidden className={cn("absolute inset-0 h-full w-full transition-opacity duration-300", !live && "opacity-0")} />
        {ORDER.map((x) => {
          const [l, top, r, b] = SPOTS[x], on = picked?.thing === x;
          return (
            <button
              key={x}
              type="button"
              data-thing={x}
              aria-label={nameOf(x)}
              aria-pressed={on}
              onClick={() => tap(x)}
              onPointerEnter={(e) => e.pointerType === "mouse" && scene.current?.hover(x)}
              onPointerLeave={() => scene.current?.hover(null)}
              onFocus={() => scene.current?.hover(x)}
              onBlur={() => scene.current?.hover(null)}
              className="group absolute rounded-card"
              style={{ left: `${l}%`, top: `${top}%`, width: `${r - l}%`, height: `${b - top}%` }}
            >
              <span className={cn("pointer-events-none absolute left-1/2 -translate-x-1/2 rounded-control bg-white px-3 py-1 text-sm font-bold whitespace-nowrap text-night opacity-0 shadow-2 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100", x === "party" ? "top-full mt-1" : "bottom-full mb-1")} aria-hidden>
                {nameOf(x)}
              </span>
            </button>
          );
        })}
        {live && (
          <span className="absolute top-1 right-1 lg:right-3">
            <MuteButton />
          </span>
        )}
      </div>

      <p className={cn("text-center text-sm font-medium text-ink-2 [@media(max-height:700px)]:hidden", picked && "invisible")}>{t("tapTable")}</p>

      {picked && (
        <div
          key={picked.thing}
          data-theme="light"
          role="status"
          className="anim-rise fixed inset-x-3 bottom-[calc(74px+env(safe-area-inset-bottom))] z-20 rounded-card border border-line-strong bg-surface p-4 text-left text-ink shadow-3 md:absolute md:inset-x-auto md:-bottom-4 md:left-1/2 md:w-[440px] md:-translate-x-1/2"
          data-testid="table-card"
        >
          <div className="mb-3 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-lg leading-tight font-extrabold">{g ? g.name : t("handTitle")}</p>
              <p className="mt-0.5 text-sm text-ink-2">
                {g ? `${playersLabel(g)} · ${minutesLabel(g)}` : hand.map((id) => gameById(id).name).join(" · ")}
                {picked.rolled && <b className="text-ink"> · {t("dieRolled", { n: picked.rolled })}</b>}
              </p>
            </div>
            <IconButton icon="x" label={t("closeLabel")} size={40} className="-mt-1.5 -mr-1.5" onClick={close} />
          </div>
          <div className="flex gap-2">
            {g ? (
              <>
                <Button variant="party" className="min-w-0 flex-1 px-3" onClick={() => onFriends(g.id)} data-testid="table-friends">
                  {t("playFriends")}
                </Button>
                <Button className="px-4" onClick={() => onSolo(g.id)} data-testid="table-solo">
                  {t("playSolo")}
                </Button>
              </>
            ) : (
              <>
                <Button variant="party" className="min-w-0 flex-1 px-3" icon="play" onClick={onParty} data-testid="table-party">
                  {t("playHand")}
                </Button>
                <Button className="px-4" onClick={onDeal} data-testid="table-deal">
                  {t("dealAgain")}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
