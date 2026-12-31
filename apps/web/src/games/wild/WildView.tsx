import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as Wild from "@toli/shared/games/wild";
import { Avatar } from "../../design/Avatar";
import { Icon } from "../../design/Icon";
import { Suit } from "../../design/Suit";
import { buzz, useCalmMotion } from "../../lib/motion";
import { sfx } from "../../lib/sound";
import { useRoomClient, useServerNow } from "../../room/RoomProvider";
import type { Player, RoomState, WildMatch } from "../../room/types";
import { secondsLeft } from "../common";
import { CARD_RATIO, planHand } from "./layout";
import { FACE_HELP, FACE_NAME, SUIT_FAMILY, SUIT_INK, SUIT_NAME, WildCardBack, WildCardFace, cardName } from "./WildCardFace";
import "./wild.css";

const { DECK } = Wild;
const HELP_CARDS: Wild.Face[] = ["stop", "turn", "two", "gift", "wild", "three", "swirl"];
const cardOf = (face: Wild.Face) => DECK.find((c) => c.face === face)!.id;
/** Suits together, numbers in order, wild cards at the end: the hand always looks the same. */
const sorted = (hand: number[]) => [...hand].sort((a, b) => (DECK[a].suit ?? 9) - (DECK[b].suit ?? 9) || a - b);

type Ask = { card: number; step: "suit" | "who" | "give"; give?: number };
interface Ghost { key: number; from: DOMRect; to: DOMRect; delay: number }
interface Laid { key: number; card: number; from: DOMRect | null; tilt: number }
interface Stamp { key: number; seat: number; text: string; bad?: boolean }

/** Rests in place, but arrives from somewhere else on the table. */
function Arrive({ from, delay = 0, children, className, style, calm }: { from: DOMRect | null; delay?: number; children: ReactNode; className?: string; style?: CSSProperties; calm: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !from || calm) return;
    const to = el.getBoundingClientRect();
    if (!to.width) return;
    const x = from.left + from.width / 2 - (to.left + to.width / 2), y = from.top + from.height / 2 - (to.top + to.height / 2);
    const a = el.animate([{ translate: `${x}px ${y}px`, scale: String(Math.max(0.35, from.width / to.width)) }, { translate: "0 0", scale: "1" }], { duration: 340, delay, easing: "cubic-bezier(.2,.75,.3,1)", fill: "backwards" });
    return () => a.cancel();
    // Only when it is first laid down.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} className={className} style={style}>{children}</div>;
}

function GhostCard({ g, host, onDone }: { g: Ghost; host: DOMRect; onDone: (key: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = (r: DOMRect) => `${r.left - host.left + r.width / 2 - 21}px ${r.top - host.top + r.height / 2 - 31}px`;
    const a = ref.current!.animate([{ translate: at(g.from), scale: ".7", opacity: 1 }, { scale: "1.05", offset: 0.5 }, { translate: at(g.to), scale: ".6", opacity: 0.9 }], { duration: 460, delay: g.delay, easing: "cubic-bezier(.4,.1,.3,1)", fill: "both" });
    a.onfinish = () => onDone(g.key);
    return () => a.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} className="wild-ghost" style={{ opacity: 0 }}><WildCardBack width={42} /></div>;
}

/**
 * Wild. The server sends this phone its own hand and how many cards the others
 * hold; nothing here knows more than that. Tap a raised card to play it.
 */
export default function WildView({ room, match }: { room: RoomState; match: WildMatch }) {
  const client = useRoomClient();
  const calm = useCalmMotion();
  const now = useServerNow(room.clockOffset, 200);
  const secret = room.secret?.game === "wild" ? room.secret : null;
  const me = match.players.indexOf(room.players.find((p) => p.isYou)?.id ?? "");
  const person = useCallback((seat: number): Player | undefined => room.players.find((p) => p.id === match.players[seat]), [room.players, match.players]);
  const name = useCallback((seat: number) => (seat === me ? "You" : (person(seat)?.name ?? "A player").replace(" (CPU)", "")), [me, person]);
  const n = match.players.length, playing = match.phase === "play", myTurn = playing && match.turn === me;
  const hand = useMemo(() => sorted(secret?.hand ?? []), [secret?.hand]);
  const can = playing ? secret?.can ?? [] : [];
  const drawn = secret?.drawn ?? null;

  const root = useRef<HTMLDivElement>(null), deck = useRef<HTMLButtonElement>(null), seats = useRef(new Map<number, HTMLElement>()), handBox = useRef<HTMLDivElement>(null);
  const cardRects = useRef(new Map<number, DOMRect>());
  const [box, setBox] = useState({ w: 360, h: 560 });
  useLayoutEffect(() => {
    const el = root.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const low = box.h < 430, wide = box.w >= 760;
  const handWidth = Math.min(low ? box.w * 0.62 : box.w, 860) - 20;
  const plan = planHand(hand.length, handWidth, box.h * (low ? 0.46 : 0.42), low ? 62 : wide ? (box.h > 880 ? 124 : 104) : 78);

  const [ask, setAsk] = useState<Ask | null>(null);
  const [help, setHelp] = useState(false);
  const [no, setNo] = useState<{ card: number; key: number } | null>(null);
  const [line, setLine] = useState("");
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [pile, setPile] = useState<Laid[]>(() => [{ key: 0, card: match.top, from: null, tilt: -3 }]);
  const keys = useRef(1);
  const seen = useRef(Math.max(0, ...match.events.map((e) => e.id)));

  /* A choice that is no longer possible closes by itself. */
  useEffect(() => { if (ask && !can.includes(ask.card)) setAsk(null); }, [ask, can]);

  const rectOf = useCallback((seat: number) => (seat === me ? handBox.current : seats.current.get(seat))?.getBoundingClientRect() ?? null, [me]);
  const stamp = useCallback((seat: number, text: string, bad?: boolean) => {
    const key = keys.current++;
    setStamps((s) => [...s.filter((x) => x.seat !== seat), { key, seat, text, bad }]);
    window.setTimeout(() => setStamps((s) => s.filter((x) => x.key !== key)), 1900);
  }, []);
  const ghost = useCallback((from: DOMRect | null | undefined, to: DOMRect | null | undefined, count = 1, wait = 0) => {
    if (calm || !from || !to) return;
    setGhosts((g) => [...g.slice(-24), ...Array.from({ length: Math.min(5, count) }, (_, i) => ({ key: keys.current++, from, to, delay: wait + i * 90 }))]);
  }, [calm]);

  /* A new round starts with a new pile. */
  const round = useRef(match.round);
  useEffect(() => {
    if (round.current === match.round) return;
    round.current = match.round;
    seen.current = Math.max(0, ...match.events.map((e) => e.id));
    setPile([{ key: keys.current++, card: match.top, from: null, tilt: -3 }]);
    setLine("");
  }, [match.round, match.events, match.top]);

  /* Show what happened since the last message, in order. */
  useEffect(() => {
    const news = match.events.filter((e) => e.id > seen.current);
    if (!news.length) return;
    seen.current = news[news.length - 1].id;
    let wait = 0;
    const lines: string[] = [];
    for (const e of news) {
      const who = "seat" in e ? name(e.seat) : "", s = who === "You" ? "" : "s";
      if (e.what === "play") {
        const from = e.seat === me ? cardRects.current.get(e.card) ?? rectOf(me) : rectOf(e.seat);
        setPile((p) => [...p.slice(-4), { key: keys.current++, card: e.card, from, tilt: ((e.id * 47) % 23) - 11 }]);
        sfx.click(1); sfx.thud(0.35);
        lines.push(`${who} play${s} ${cardName(e.card)}${e.suit !== undefined ? ` and name${s} ${SUIT_NAME[e.suit]}` : ""}`);
        if (e.jump) { stamp(e.seat, "Jump in!"); lines[lines.length - 1] = `${who} jump${s} in with ${cardName(e.card)}`; }
      } else if (e.what === "take") {
        if (e.seat !== me) ghost(deck.current?.getBoundingClientRect(), rectOf(e.seat), e.n, wait);
        sfx.deal();
        if (e.why !== "caught") lines.push(e.n ? `${who} take${s} ${e.n === 1 ? "a card" : `${e.n} cards`}` : `No cards left to take. ${who} pass${s ? "es" : ""}`);
        if (e.why === "owed") { stamp(e.seat, `+${e.n}`, true); if (e.seat === me) { sfx.bad(); buzz(60); } }
      } else if (e.what === "gift") {
        ghost(rectOf(e.seat), rectOf(e.to), 1, 260);
        stamp(e.to, "A gift!");
        lines.push(`${who} give${s} ${e.to === me ? "you" : name(e.to)} a card`);
        if (e.to === me) sfx.pop();
      } else if (e.what === "swap") {
        ghost(rectOf(e.seat), rectOf(e.to), 3, 260); ghost(rectOf(e.to), rectOf(e.seat), 3, 260);
        sfx.whoosh(1);
        lines.push(`${who} swap${s} hands with ${e.to === me ? "you" : name(e.to)}`);
      } else if (e.what === "swirl") {
        for (let i = 0; i < n; i++) ghost(rectOf(i), rectOf((i + match.dir + n) % n), 2, 260);
        sfx.whoosh(1.2);
        lines.push("Every hand moves on to the next player");
      } else if (e.what === "skip") {
        stamp(e.seat, "Miss a turn", true);
        lines.push(`${who} miss${s ? "es" : ""} a turn`);
      } else if (e.what === "storm") {
        lines.push(`The storm turns the suit to ${SUIT_NAME[e.suit]}`);
        sfx.whoosh(1.4);
      } else if (e.what === "said") {
        stamp(e.seat, "Last card!");
        sfx.beep();
      } else if (e.what === "caught") {
        stamp(e.seat, "Caught! +2", true);
        sfx.capture();
        lines.push(`${name(e.by)} caught ${e.seat === me ? "you" : name(e.seat)}: two more cards`);
        if (e.seat === me) buzz(60);
      } else if (e.what === "keep") lines.push(`${who} keep${s} it`);
      wait += 60;
    }
    if (lines.length) setLine(lines.slice(-2).join(". ") + ".");
  }, [match.events, match.dir, n, me, name, rectOf, ghost, stamp]);

  const wasMine = useRef(false);
  useEffect(() => { if (myTurn && !wasMine.current) { sfx.turn(); buzz(20); } wasMine.current = myTurn; }, [myTurn]);
  const phase = useRef(match.phase);
  useEffect(() => {
    if (phase.current === match.phase) return;
    phase.current = match.phase;
    if (match.phase === "round" || match.phase === "over") (match.first === me ? sfx.win : sfx.home)();
    if (match.phase === "house") sfx.deal();
  }, [match.phase, match.first, me]);

  const send = useCallback((card: number, extra: { suit?: number; to?: number; give?: number } = {}) => {
    const el = handBox.current?.querySelector(`[data-card="${card}"]`);
    if (el) cardRects.current.set(card, el.getBoundingClientRect());
    client.send("wild.play", { card, turnNo: match.turnNo, ...extra });
    setAsk(null);
  }, [client, match.turnNo]);
  const tapCard = (card: number) => {
    if (!playing) return;
    if (!can.includes(card)) {
      setNo({ card, key: keys.current++ });
      if (myTurn) setLine(match.owed ? `Answer with a Take card, or take ${match.owed} cards.` : drawn !== null ? "Play the card you just took, or keep it." : `That doesn't fit. Match ${SUIT_NAME[match.suit]}${DECK[match.top].suit !== null ? ` or ${FACE_NAME[DECK[match.top].face]}` : ""}.`);
      return;
    }
    const want = Wild.asks(match, card, hand.length);
    if (want === "suit") setAsk({ card, step: "suit" });
    else if (want === "gift") setAsk({ card, step: "give" });
    // With two players there is only one person to choose.
    else if (want === "swap") n === 2 ? send(card, { to: 1 - me }) : setAsk({ card, step: "who" });
    else send(card);
  };
  const take = () => { if (myTurn && drawn === null) client.send("wild.draw", { turnNo: match.turnNo }); };
  const keep = () => client.send("wild.keep", { turnNo: match.turnNo });
  const say = () => client.send("wild.say");
  const canSay = playing && me >= 0 && !match.said[me] && (hand.length === 1 || (hand.length === 2 && myTurn && can.length > 0));
  const risk = playing && match.risk !== null && match.risk !== me && me >= 0 ? match.risk : null;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.("input,textarea,[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (k === "t") take();
      else if (k === "k" && myTurn && drawn !== null) keep();
      else if (k === "l" && canSay) say();
      else if (k === "c" && risk !== null) client.send("wild.catch");
      else if (k === "escape") { setAsk(null); setHelp(false); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const left = Math.min(secondsLeft(match.deadline, now), playing ? Math.round(match.turnMs / 1000) : 99), frac = playing && match.turnMs ? Math.max(0, Math.min(1, (match.deadline - now) / match.turnMs)) : 0;
  // The others, in the order they play after you.
  const others = Array.from({ length: n }, (_, i) => (Math.max(0, me) + i) % n).filter((s) => s !== me);
  const seatSize = low ? 30 : others.length > 5 && !wide ? 34 : wide ? 48 : 42;
  // The table gets the height that is left between the others and your hand.
  const rows = others.length > 4 && !wide ? 2 : 1, tight = box.h < 600, points = match.rounds > 1 && !low && !(tight && rows === 2);
  const free = box.h - 42 - rows * (seatSize + 32 + (points ? 15 : 0)) - 40 - 50 - 34 - plan.height;
  const pileWidth = low ? 72 : Math.max(50, Math.min((free - 64) / CARD_RATIO, box.w * 0.27, 150));
  const ink = SUIT_INK[match.suit];
  const youCould = myTurn ? (can.length ? (drawn !== null ? "Play it, or keep it" : match.owed ? "Pass it on with a Take card" : "Your turn") : match.owed ? `You must take ${match.owed}` : "Nothing fits. Take a card") : "";

  const seatView = (seat: number, i: number) => {
    const p = person(seat), turn = playing && match.turn === seat, count = match.counts[seat];
    // On a wide table the others sit in a shallow curve.
    const mid = (others.length - 1) / 2, dip = wide && !low && others.length > 2 ? ((i - mid) / (mid || 1)) ** 2 * 22 : 0;
    return (
      <li key={seat} ref={(el) => { if (el) seats.current.set(seat, el); else seats.current.delete(seat); }} className="wild-seat flex-1" data-turn={turn ? 1 : 0} data-testid="wild-seat" data-seat={seat} style={{ maxWidth: 132, transform: `translateY(${dip}px)` }}>
        <span className="relative">
          <TimeRing size={seatSize + 8} frac={turn ? frac : 0} />
          <Avatar face={p?.face ?? "smile"} color={p?.color ?? 1} size={seatSize} dimmed={!p?.isBot && p?.connection !== "online"} label={p?.name} />
          <span className="absolute -right-3 -bottom-1 flex h-[25px] min-w-[21px] items-center justify-center rounded-[5px] border-2 border-[#f7f1e2] bg-[#20242c] px-1 text-[14px] leading-none font-extrabold" data-testid="wild-count" title="Cards in hand">{count ?? "?"}</span>
        </span>
        <span className="flex w-full items-center justify-center gap-1 text-[13px] font-bold"><span className="truncate">{name(seat)}</span>{p?.isBot && <Icon name="bot" size={14} className="shrink-0 opacity-70" aria-label="Computer" />}</span>
        {points && <span className="text-[13px] leading-none text-[#c9c3b4]">{match.totals[seat]} pts</span>}
        {stamps.filter((s) => s.seat === seat).map((s) => <span key={s.key} className="wild-stamp" data-tone={s.bad ? "bad" : ""}>{s.text}</span>)}
      </li>
    );
  };

  const table = (
    <div className="relative flex items-center justify-center" style={{ gap: pileWidth * 0.42 }}>
      <svg className="wild-dir pointer-events-none absolute" width={pileWidth * 3.6} height={pileWidth * 1.95} viewBox="0 0 400 200" aria-hidden style={{ transform: `scaleX(${match.dir})`, color: "rgb(247 241 226 / .3)" }}>
        <path d="M22 88C40 34 120 8 200 8s160 26 178 80M378 112c-18 54-98 80-178 80S40 166 22 112" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        <path d="M362 78l17 14 11-19M38 122l-17-14-11 19" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <button ref={deck} className="press relative rounded-[10%]" onClick={take} disabled={!myTurn || drawn !== null} aria-label={match.owed && myTurn ? `Take ${match.owed} cards` : "Take a card"} data-testid="wild-deck" style={{ width: pileWidth, height: pileWidth * CARD_RATIO }}>
        {[2, 1, 0].map((i) => <WildCardBack key={i} width={pileWidth} className="absolute" style={{ top: i * -2.5, left: i * -2, filter: "drop-shadow(0 2px 2px rgb(0 0 0 / .4))" }} />)}
        {match.owed > 0 && <span className="absolute inset-0 grid place-items-center"><b className="rounded-full bg-[#c4265c] px-3 py-1 text-[24px] leading-none text-white shadow-lg" data-testid="wild-owed">+{match.owed}</b></span>}
      </button>
      <div className="relative" style={{ width: pileWidth, height: pileWidth * CARD_RATIO }} data-testid="wild-pile" data-top={match.top} data-suit={match.suit}>
        {pile.map((c) => (
          <Arrive key={c.key} from={c.from} calm={calm} className="absolute inset-0" style={{ filter: "drop-shadow(0 3px 4px rgb(0 0 0 / .45))" }}>
            <WildCardFace id={c.card} width={pileWidth} style={{ transform: `rotate(${c.tilt}deg)` }} />
          </Arrive>
        ))}
        {/* What to match, in words and in shape: after a wild card or a storm it isn't the card's own suit. */}
        <span className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-1 text-[15px] font-extrabold whitespace-nowrap shadow-lg" style={{ bottom: -27, background: ink.card, color: ink.print, border: "2px solid #f7f1e2", ["--suit-cut" as string]: ink.card }} data-testid="wild-suit">
          <Suit family={SUIT_FAMILY[match.suit]} size={16} /> {SUIT_NAME[match.suit]}
        </span>
      </div>
    </div>
  );

  const actions = (
    <div className="flex min-h-[46px] flex-wrap items-center justify-center gap-2" data-testid="wild-actions">
      {myTurn && drawn === null && <button className="wild-btn" data-quiet={can.length && !match.owed ? 1 : 0} onClick={take} data-testid="wild-take">{match.owed ? `Take ${match.owed} cards` : "Take a card"}</button>}
      {myTurn && drawn !== null && <button className="wild-btn" onClick={keep} data-testid="wild-keep">Keep it</button>}
      {canSay && <button className="wild-btn" data-hot="1" onClick={say} data-testid="wild-say">Last card!</button>}
      {risk !== null && <button className="wild-btn" data-hot="1" onClick={() => client.send("wild.catch")} data-testid="wild-catch">Catch {name(risk)}!</button>}
      {!myTurn && can.length > 0 && <span className="rounded-full bg-[#f7f1e2] px-4 py-2 text-[15px] font-extrabold text-[#1b1d22]">Same card: jump in!</span>}
      {!myTurn && !canSay && risk === null && !can.length && playing && <span className="text-[15px] font-semibold text-[#d9d3c4]">{name(match.turn)}{person(match.turn)?.isBot ? " is thinking…" : "'s turn"}</span>}
    </div>
  );

  const handView = me >= 0 ? (
    <div className="relative isolate mx-auto" style={{ width: handWidth }}>
      <div className="mb-1 flex h-6 items-center justify-center gap-2 text-[15px] font-extrabold" data-testid="wild-you">
        {myTurn ? <><span>{youCould}</span><span className="tabular text-[#ffcb6b]" aria-label={`${left} seconds left`}>{left}</span></> : <span className="font-semibold text-[#c9c3b4]">{match.rounds > 1 && !low ? `You: ${match.totals[me]} pts` : ""}</span>}
      </div>
      {myTurn && <span className="absolute top-[25px] left-1/2 h-[3px] -translate-x-1/2 rounded-full bg-[#ffb52b]" style={{ width: `${frac * 60}%`, transition: "width .2s linear" }} aria-hidden />}
      <div ref={handBox} className="relative" style={{ height: plan.height }} role="group" aria-label={`Your hand, ${hand.length} cards`} data-testid="wild-hand">
        {hand.map((id, i) => {
          const spot = plan.spots[i], ok = can.includes(id), off = myTurn && !ok;
          return (
            <button key={id} className={`wild-card${no?.card === id ? " wild-no" : ""}`} data-card={id} data-can={ok ? 1 : 0} data-off={off ? 1 : 0} onAnimationEnd={() => setNo(null)} onClick={() => tapCard(id)} aria-label={`${cardName(id)}${ok ? "" : ", can't be played now"}`} aria-disabled={!ok} style={{ zIndex: i + 1, transform: `translate(${spot.x}px, ${spot.y - (ok ? 12 : 0)}px)`, width: plan.width, height: plan.width * CARD_RATIO }}>
              <Arrive from={match.phase === "house" || !deck.current ? null : deck.current.getBoundingClientRect()} calm={calm}><WildCardFace id={id} width={plan.width} /></Arrive>
              {id === drawn && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#ffb52b] px-2 text-[13px] font-extrabold text-[#1b1d22]">New</span>}
            </button>
          );
        })}
        {stamps.filter((s) => s.seat === me).map((s) => <span key={s.key} className="wild-stamp" data-tone={s.bad ? "bad" : ""} style={{ top: 8, fontSize: 18, zIndex: 70 }}>{s.text}</span>)}
      </div>
    </div>
  ) : (
    <p className="py-6 text-center text-[15px] text-[#d9d3c4]">You're watching. Hands stay hidden until the round is over.</p>
  );

  const rulesBar = (
    <button className="press mx-auto flex max-w-full items-center gap-2 rounded-full bg-black/30 px-3 py-1.5 text-[13px] font-bold" onClick={() => setHelp(true)} data-testid="wild-rules">
      <span className="whitespace-nowrap">Round {match.round}/{match.rounds}</span>
      {match.house.map((h) => <span key={h} className="truncate rounded-full bg-[#ffb52b] px-2 text-[#1b1d22]">{Wild.HOUSE[h].name}</span>)}
      <Icon name="info" size={16} className="shrink-0" />
    </button>
  );

  return (
    <div ref={root} className="wild" data-testid="wild-view" data-phase={match.phase} data-turn={match.turn} data-me={me}>
      {SUIT_INK.map((c, i) => <div key={i} className="wild-lamp" data-on={i === match.suit ? 1 : 0} style={{ background: `radial-gradient(ellipse 85% 58% at 50% ${low ? 40 : 44}%, color-mix(in oklab, ${c.card} 58%, #15171b), color-mix(in oklab, ${c.card} 20%, #15171b) 58%, #15171b 100%)` }} />)}

      {low ? (
        // A phone on its side: the table on the left, everything of yours on the right.
        <div className="flex min-h-0 flex-1 gap-2 px-2 pt-1 pb-1">
          <div className="flex min-w-0 flex-[0_0_37%] flex-col items-center justify-around">{rulesBar}{table}<p className="line-clamp-1 h-5 w-full pt-1 text-center text-[13px]" aria-live="polite" data-testid="wild-line">{line}</p></div>
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <ul className="flex justify-center gap-1" aria-label="Players">{others.map(seatView)}</ul>
            {actions}
            {handView}
          </div>
        </div>
      ) : (
        <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-2 pt-2 pb-2">
          {rulesBar}
          <ul className={others.length > 4 && !wide ? "mx-auto mt-1 grid w-full grid-cols-4 justify-items-center gap-y-0.5" : "mt-2 flex justify-center gap-1 sm:gap-3"} aria-label="Players">{others.map(seatView)}</ul>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center pb-6">{table}</div>
          <p className="mb-2 line-clamp-2 min-h-[40px] px-3 text-center text-[15px] leading-snug" aria-live="polite" data-testid="wild-line">{line}</p>
          {actions}
          <div className="mt-1">{handView}</div>
        </div>
      )}

      {ghosts.map((g) => root.current && <GhostCard key={g.key} g={g} host={root.current.getBoundingClientRect()} onDone={(k) => setGhosts((x) => x.filter((y) => y.key !== k))} />)}

      {ask && (
        <div className="wild-over" role="dialog" aria-label="Choose" data-testid={`wild-ask-${ask.step}`}>
          <WildCardFace id={ask.card} width={low ? 44 : 84} />
          {ask.step === "suit" && (
            <>
              <h3 className="text-xl font-extrabold">Name a suit</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {SUIT_INK.map((c, i) => (
                  <button key={i} className="press flex h-[72px] w-[136px] items-center justify-center gap-2 rounded-[16px] border-2 border-[#f7f1e2] text-[17px] font-extrabold" style={{ background: c.card, color: c.print, ["--suit-cut" as string]: c.card }} onClick={() => send(ask.card, { suit: i })} data-testid={`wild-suit-${i}`}>
                    <Suit family={SUIT_FAMILY[i]} size={26} />
                    <span className="text-left leading-tight">{SUIT_NAME[i]}<small className="block text-[13px] font-semibold">you have {hand.filter((x) => DECK[x].suit === i).length}</small></span>
                  </button>
                ))}
              </div>
            </>
          )}
          {ask.step === "give" && (
            <>
              <h3 className="text-xl font-extrabold">Which card do you give away?</h3>
              <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                {hand.filter((x) => x !== ask.card).map((x) => <button key={x} className="press rounded-[10%]" data-testid="wild-give" data-card={x} aria-label={`Give ${cardName(x)}`} onClick={() => (n === 2 ? send(ask.card, { give: x, to: 1 - me }) : setAsk({ ...ask, step: "who", give: x }))}><WildCardFace id={x} width={low ? 46 : 60} /></button>)}
              </div>
            </>
          )}
          {ask.step === "who" && (
            <>
              <h3 className="text-xl font-extrabold">{ask.give !== undefined ? "Who gets it?" : "Swap hands with whom?"}</h3>
              <div className="flex max-w-xl flex-wrap justify-center gap-2">
                {others.map((s) => (
                  <button key={s} className="press flex min-h-[56px] items-center gap-2 rounded-[14px] bg-[#f7f1e2] py-1 pr-4 pl-2 font-extrabold text-[#1b1d22]" onClick={() => send(ask.card, { to: s, ...(ask.give !== undefined ? { give: ask.give } : {}) })} data-testid="wild-who" data-seat={s}>
                    <Avatar face={person(s)?.face ?? "smile"} color={person(s)?.color ?? 1} size={36} />
                    <span className="text-left leading-tight">{name(s)}<small className="block text-[13px] font-semibold text-[#555d5c]">{match.counts[s] === null ? "cards hidden" : `${match.counts[s]} card${match.counts[s] === 1 ? "" : "s"}`}</small></span>
                  </button>
                ))}
              </div>
            </>
          )}
          <button className="wild-btn" data-quiet="1" onClick={() => setAsk(null)} data-testid="wild-cancel">Back</button>
        </div>
      )}

      {match.phase === "house" && (
        <div className="wild-over" role="status" data-testid="wild-house">
          <h3 className="text-2xl font-extrabold">Round {match.round}{match.rounds > 1 ? ` of ${match.rounds}` : ""}</h3>
          {match.house.length ? (
            <>
              <p className="text-[#d9d3c4]">{match.house.length === 1 ? "One house rule" : `${match.house.length} house rules`} this round</p>
              <div className="flex flex-wrap justify-center gap-3">{match.house.map((h, i) => <HouseCard key={h} id={h} small={low} delay={i * 260} />)}</div>
            </>
          ) : <p className="max-w-sm text-[17px]">No house rules. Match the suit or the face, and be the first with no cards.</p>}
        </div>
      )}

      {(match.phase === "round" || match.phase === "over") && match.shown && <Count match={match} name={name} person={person} me={me} low={low} left={left} />}

      {help && (
        <div className="wild-over !justify-start" role="dialog" aria-label="Rules" data-testid="wild-help">
          <div className="flex w-full max-w-xl flex-col gap-4 text-left">
            {match.house.length > 0 && <section><h3 className="mb-2 text-lg font-extrabold">House rules this round</h3><ul className="flex flex-col gap-2">{match.house.map((h) => <li key={h}><b className="text-[#ffcb6b]">{Wild.HOUSE[h].name}.</b> {Wild.HOUSE[h].text}</li>)}</ul></section>}
            <section>
              <h3 className="mb-2 text-lg font-extrabold">The cards</h3>
              <ul className="grid gap-2 sm:grid-cols-2">{HELP_CARDS.map((f) => <li key={f} className="flex items-center gap-3"><WildCardFace id={cardOf(f)} width={40} className="shrink-0" /><span className="text-[15px] leading-snug">{FACE_HELP[f]}</span></li>)}</ul>
            </section>
            <p className="text-[15px] text-[#d9d3c4]">Down to one card? Press “Last card!” before somebody catches you. Keyboard: T takes a card, K keeps it, L is “Last card!”, C catches.</p>
            <button className="wild-btn self-center" onClick={() => setHelp(false)} data-testid="wild-help-close">Back to the table</button>
          </div>
        </div>
      )}
    </div>
  );
}

function TimeRing({ size, frac }: { size: number; frac: number }) {
  if (!frac) return null;
  const r = size / 2 - 2, c = 2 * Math.PI * r;
  return <svg className="pointer-events-none absolute -top-1 -left-1 z-10" width={size} height={size} aria-hidden><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffb52b" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray .2s linear" }} /></svg>;
}

function HouseCard({ id, delay, small }: { id: Wild.House; delay: number; small: boolean }) {
  return (
    <div className="wild-flip flex flex-col justify-between rounded-[14px] border-4 border-[#f7f1e2] bg-[#ffb52b] p-3 text-left text-[#1b1d22] shadow-2" style={{ width: small ? 190 : 164, minHeight: small ? 0 : 216, animationDelay: `${delay}ms` }}>
      <b className="text-[20px] leading-tight">{Wild.HOUSE[id].name}</b>
      <span className="text-[15px] leading-snug font-semibold">{Wild.HOUSE[id].text}</span>
    </div>
  );
}

/** The end of a round: every hand on the table, and what it cost. */
function Count({ match, name, person, me, low, left }: { match: WildMatch; name: (s: number) => string; person: (s: number) => Player | undefined; me: number; low: boolean; left: number }) {
  const order = match.players.map((_, i) => i).sort((a, b) => match.totals[a] - match.totals[b] || (a === match.first ? -1 : 0));
  const out = match.first !== null && match.shown![match.first].length === 0;
  return (
    <div className="wild-over" data-testid="wild-count-up">
      <h3 className="text-2xl font-extrabold">{out ? `${name(match.first!)} ${match.first === me ? "are" : "is"} out of cards!` : "Time is up: the smallest hand wins"}</h3>
      <ul className="flex w-full max-w-xl flex-col gap-1.5">
        {order.map((s) => (
          <li key={s} className="flex items-center gap-2 rounded-[14px] px-2 py-1.5" style={{ background: s === match.first ? "rgb(255 181 43 / .22)" : "rgb(247 241 226 / .08)" }}>
            <Avatar face={person(s)?.face ?? "smile"} color={person(s)?.color ?? 1} size={low ? 28 : 34} />
            <span className="w-[74px] shrink-0 truncate text-left text-[15px] font-bold sm:w-28">{name(s)}</span>
            <span className="flex min-w-0 flex-1 items-center overflow-hidden pr-4">
              {match.shown![s].length ? sorted(match.shown![s]).map((c, i, a) => <span key={c} className="shrink-0" style={{ marginLeft: i ? `max(-22px, min(3px, calc((100% - 28px * ${a.length}) / ${a.length})))` : 0 }}><WildCardFace id={c} width={28} /></span>) : <b className="text-[#ffcb6b]">Out first</b>}
            </span>
            <span className="tabular w-10 shrink-0 text-right text-[15px] font-bold">+{match.points![s]}</span>
            {match.rounds > 1 && <span className="tabular w-12 shrink-0 text-right text-[19px] font-extrabold">{match.totals[s]}</span>}
          </li>
        ))}
      </ul>
      <p className="text-[15px] text-[#d9d3c4]">{match.phase === "round" ? `Fewest points wins. Round ${match.round + 1} in ${left}…` : "Fewest points wins."}</p>
    </div>
  );
}
