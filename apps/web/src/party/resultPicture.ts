import type { PartyState } from "@toli/shared";
import { posterUrl } from "../design/Posters";
import type { RoomState } from "../room/types";
import { championsOf, isDraw, person, winnersOf } from "./partyView";
import { gameById } from "../data/games";

const W = 1080, H = 1350;
const NIGHT = "#14181a", WHITE = "#f1f5f3", SOFT = "#cbd2cf", GOLD = "#ffb52b";

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });

/** Shorten text with "…" until it fits. */
function fit(c: CanvasRenderingContext2D, text: string, width: number) {
  if (c.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && c.measureText(`${s}…`).width > width) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/**
 * Tonight as one picture for the group chat: the games, the champion and the
 * final table. Drawn in this browser from the same results the page shows.
 */
export async function drawResult(room: RoomState): Promise<Blob | null> {
  const p = room.party as PartyState;
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) return null;
  const css = getComputedStyle(document.documentElement);
  const colour = (n: number) => css.getPropertyValue(`--p${n}`).trim() || "#5cc5c8";
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size: number, weight = 700) => (c.font = `${weight} ${size}px ${family}`);

  c.fillStyle = NIGHT;
  c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W / 2, 250, 40, W / 2, 250, 760);
  glow.addColorStop(0, "#5a1836");
  glow.addColorStop(1, "rgba(20,24,26,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, 900);

  // The games, fanned like a hand of cards. Up to five fit.
  const played = p.rounds.filter((r) => r.status === "done").slice(0, 5);
  const art = await Promise.all(played.map((r) => load(posterUrl(r.game))));
  const mid = (played.length - 1) / 2;
  played.forEach((_, i) => {
    const cw = 200, ch = 267, k = i - mid;
    c.save();
    c.translate(W / 2 + k * 150, 235 + Math.abs(k) * 16);
    c.rotate(k * 0.11);
    c.fillStyle = "#fff";
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 30;
    c.beginPath();
    c.roundRect(-cw / 2 - 9, -ch / 2 - 9, cw + 18, ch + 18, 24);
    c.fill();
    c.shadowBlur = 0;
    c.beginPath();
    c.roundRect(-cw / 2, -ch / 2, cw, ch, 16);
    c.clip();
    const img = art[i];
    if (img) c.drawImage(img, -cw / 2, -ch / 2, cw, ch);
    c.restore();
  });

  const champs = championsOf(p);
  c.textAlign = "center";
  c.fillStyle = SOFT;
  font(36, 600);
  c.fillText(fit(c, p.title, W - 160), W / 2, 478);
  c.fillStyle = GOLD;
  const names = champs.map((x) => person(room, x.playerId).name).join(" & ");
  let size = 104;
  font(size, 800);
  while (size > 52 && c.measureText(names).width > W - 140) font((size -= 4), 800);
  c.fillText(fit(c, names, W - 140), W / 2, 588);
  c.fillStyle = WHITE;
  font(38, 600);
  c.fillText(champs.length > 1 ? "Joint champions" : "Party Champion", W / 2, 646);

  // The table: up to eight people, then a line for the rest.
  const rows = p.standings.slice(0, 8);
  const top = 700, rh = Math.min(94, 520 / Math.max(rows.length, 1));
  rows.forEach((s, i) => {
    const who = person(room, s.playerId);
    const y = top + i * rh, cy = y + rh / 2 - 4;
    c.fillStyle = s.rank === 1 ? "rgba(255,181,43,.16)" : "rgba(255,255,255,.06)";
    c.beginPath();
    c.roundRect(90, y, W - 180, rh - 8, 18);
    c.fill();
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.fillStyle = s.rank === 1 ? GOLD : SOFT;
    font(s.rank ? 34 : 22, 800);
    c.fillText(s.rank ? String(s.rank) : "CPU", 138, cy);
    c.fillStyle = colour(who.color);
    c.beginPath();
    c.arc(208, cy, Math.min(24, rh / 2 - 9), 0, Math.PI * 2);
    c.fill();
    c.textAlign = "left";
    c.fillStyle = WHITE;
    font(34, 700);
    c.fillText(fit(c, who.name, 380), 252, cy);
    const wins = p.rounds.filter((r) => r.status === "done" && !isDraw(r) && winnersOf(r).includes(s.playerId)).map((r) => gameById(r.game).name);
    if (wins.length) {
      c.fillStyle = SOFT;
      font(24, 500);
      c.textAlign = "right";
      c.fillText(fit(c, wins.length > 1 ? `Won ${wins.length} games` : `Won ${wins[0]}`, 280), W - 220, cy);
    }
    c.textAlign = "right";
    c.fillStyle = WHITE;
    font(38, 800);
    c.fillText(String(s.points), W - 122, cy);
    c.textBaseline = "alphabetic";
  });
  c.textAlign = "center";
  c.fillStyle = WHITE;
  font(34, 800);
  c.fillText("Wildcard", W / 2, H - 72);
  c.fillStyle = SOFT;
  font(26, 500);
  c.fillText(location.host, W / 2, H - 34);
  return new Promise((ok) => canvas.toBlob(ok, "image/png"));
}
