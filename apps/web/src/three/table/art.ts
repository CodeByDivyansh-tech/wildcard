import * as THREE from "three";

/**
 * The flat artwork on the homepage table, painted in code when the scene
 * loads: no picture files to download. Colours match the games themselves.
 */
export const INK = "#1b1d22";
export const SEATS = ["#ff5f57", "#36b37e", "#f5c400", "#3d86ff"];
export const BALLS = ["#f4c21f", "#1f56b8", "#cf2f2a", "#5b3a9b", "#ee7a22", "#1e7a4b", "#8a2a2f", "#17181b"];

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  draw(el.getContext("2d")!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Small, fixed speckle so cloth and wood don't look like flat plastic. */
function grain(c: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, long = 1) {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    c.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${alpha * rnd()})` : `rgba(0,0,0,${alpha * rnd()})`;
    c.fillRect(rnd() * w, rnd() * h, long > 1 ? long * (0.4 + rnd()) : 1.6, 1.6);
  }
}

/** The table top: peacock cloth in the middle, a race track round the edge. `R` is the table's radius in world units. */
export function tableTop(size: number, R: number, inner: number, outer: number) {
  return paint(size, size, (c) => {
    const k = size / (2 * R), m = size / 2;
    c.fillStyle = "#0e5a5e";
    c.fillRect(0, 0, size, size);
    grain(c, size, size, 26000, 0.07);
    c.translate(m, m);
    const ring = (r: number, w: number, colour: string, dash?: number[]) => {
      c.beginPath();
      c.arc(0, 0, r * k, 0, Math.PI * 2);
      c.lineWidth = w * k;
      c.strokeStyle = colour;
      c.setLineDash(dash?.map((d) => d * k) ?? []);
      c.stroke();
    };
    const mid = (inner + outer) / 2, wide = outer - inner;
    ring(mid, wide, "#33363e");
    ring(mid, 0.07, "#e9ece9", [0.55, 0.55]);
    // Red and white kerbs, as in Kerb Rush.
    for (const r of [inner + 0.12, outer - 0.12]) {
      const n = Math.round((Math.PI * 2 * r) / 0.62 / 2) * 2, seg = (Math.PI * 2) / n;
      for (let i = 0; i < n; i++) {
        c.beginPath();
        c.arc(0, 0, r * k, i * seg, (i + 1) * seg);
        c.lineWidth = 0.24 * k;
        c.setLineDash([]);
        c.strokeStyle = i % 2 ? "#f3f1ea" : "#dc4a3d";
        c.stroke();
      }
    }
    ring(inner - 0.42, 0.035, "#e8b23c");
  });
}

/** A chequered start line, laid across the track. */
export const startLine = () =>
  paint(96, 256, (c) => {
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 3; x++) {
        c.fillStyle = (x + y) % 2 ? INK : "#f3f1ea";
        c.fillRect(x * 32, y * 32, 32, 32);
      }
  });

export const carromBoard = (s: number) =>
  paint(s, s, (c) => {
    c.fillStyle = "#e9c890";
    c.fillRect(0, 0, s, s);
    grain(c, s, s, 5000, 0.05, s / 6);
    const u = s / 100;
    c.strokeStyle = "#3a2417";
    const line = (x1: number, y1: number, x2: number, y2: number, w = 0.45) => {
      c.lineWidth = w * u;
      c.beginPath();
      c.moveTo(x1 * u, y1 * u);
      c.lineTo(x2 * u, y2 * u);
      c.stroke();
    };
    const circle = (x: number, y: number, r: number, fill?: string, w = 0.45) => {
      c.beginPath();
      c.arc(x * u, y * u, r * u, 0, Math.PI * 2);
      if (fill) {
        c.fillStyle = fill;
        c.fill();
      }
      c.lineWidth = w * u;
      c.stroke();
    };
    for (let i = 0; i < 4; i++) {
      line(21, 13.5, 79, 13.5, 0.8);
      line(21, 18.5, 79, 18.5);
      circle(21, 16, 2.5, "#c4302c");
      circle(79, 16, 2.5, "#c4302c");
      line(9, 9, 31, 31);
      circle(33, 33, 3);
      c.translate(s, 0);
      c.rotate(Math.PI / 2);
    }
    circle(50, 50, 15, undefined, 0.6);
    circle(50, 50, 13.8);
  });

export const ludoBoard = (s: number) =>
  paint(s, s, (c) => {
    const u = s / 15;
    c.fillStyle = "#fbfbf8";
    c.fillRect(0, 0, s, s);
    const cell = (x: number, y: number, colour?: string) => {
      if (colour) {
        c.fillStyle = colour;
        c.fillRect(x * u, y * u, u, u);
      }
      c.strokeStyle = "#b9c0bc";
      c.lineWidth = u * 0.05;
      c.strokeRect(x * u, y * u, u, u);
    };
    for (let i = 0; i < 15; i++) for (let j = 6; j < 9; j++) if (i < 6 || i > 8) { cell(i, j); cell(j, i); }
    for (let i = 1; i < 6; i++) { cell(i, 7, SEATS[0]); cell(7, i, SEATS[1]); cell(14 - i, 7, SEATS[2]); cell(7, 14 - i, SEATS[3]); }
    cell(1, 6, SEATS[0]); cell(8, 1, SEATS[1]); cell(13, 8, SEATS[2]); cell(6, 13, SEATS[3]);
    ([[0, 0], [9, 0], [9, 9], [0, 9]] as const).forEach(([x, y], i) => {
      c.fillStyle = SEATS[i];
      c.fillRect(x * u, y * u, 6 * u, 6 * u);
      c.fillStyle = "#fbfbf8";
      c.beginPath();
      c.roundRect((x + 1) * u, (y + 1) * u, 4 * u, 4 * u, u * 0.7);
      c.fill();
    });
    const tri = (a: number, b: number, d: number, e: number, i: number) => {
      c.fillStyle = SEATS[i];
      c.beginPath();
      c.moveTo(7.5 * u, 7.5 * u);
      c.lineTo(a * u, b * u);
      c.lineTo(d * u, e * u);
      c.fill();
    };
    tri(6, 6, 6, 9, 0);
    tri(6, 6, 9, 6, 1);
    tri(9, 6, 9, 9, 2);
    tri(6, 9, 9, 9, 3);
  });

/** One ball: number 0 is the cue ball, 9 to 15 are stripes. */
export const ball = (n: number) =>
  paint(256, 128, (c) => {
    const colour = n === 0 ? "#f4f2ea" : BALLS[(n - 1) % 8];
    c.fillStyle = n > 8 ? "#f4f2ea" : colour;
    c.fillRect(0, 0, 256, 128);
    if (n > 8) {
      c.fillStyle = colour;
      c.fillRect(0, 34, 256, 60);
    }
    if (n === 0) return;
    for (const x of [64, 192]) {
      c.fillStyle = "#f4f2ea";
      c.beginPath();
      c.ellipse(x, 64, 17, 17, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = INK;
      c.font = "800 22px system-ui, sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(n), x, 66);
    }
  });

const SUITS = {
  board: "M12 1.5 22.5 12 12 22.5 1.5 12zM12 8.2 8.2 12 12 15.8 15.8 12z",
  party: "M12 11a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0 12a5 5 0 1 1 0-10 5 5 0 0 1 0 10zM6 17A5 5 0 1 1 6 7a5 5 0 0 1 0 10zm12 0a5 5 0 1 1 0-10 5 5 0 0 1 0 10z",
  action: "M12 12V1.5A10.5 10.5 0 0 1 22.5 12zM12 12v10.5A10.5 10.5 0 0 1 1.5 12zM10 6.6a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0zM20.8 17.4a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0z",
  puzzle: "M2 2h8.6A11.4 11.4 0 0 1 22 13.4V22h-8.6A11.4 11.4 0 0 1 2 10.6z",
};

/** The Wild card's face: the four suits, as in the logo. */
export const wildFace = () =>
  paint(500, 700, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 500, 700);
    const suit = (d: string, colour: string, x: number, y: number) => {
      c.save();
      c.translate(x, y);
      c.scale(6.9, 6.9);
      c.fillStyle = colour;
      c.fill(new Path2D(d), "evenodd");
      c.restore();
    };
    suit(SUITS.board, "#0b6b70", 78, 178);
    suit(SUITS.party, "#c01f5d", 256, 178);
    suit(SUITS.action, "#f0a010", 78, 356);
    suit(SUITS.puzzle, "#3c7a2e", 256, 356);
    c.strokeStyle = "#ffffff";
    c.lineWidth = 18;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(256 + 55, 356 + 55);
    c.lineTo(256 + 110, 356 + 110);
    c.stroke();
    c.fillStyle = INK;
    c.font = '800 100px "Anek Latin Variable", system-ui, sans-serif';
    for (let i = 0; i < 2; i++) {
      c.fillText("W", 44, 118);
      c.translate(500, 700);
      c.rotate(Math.PI);
    }
  });

/** The back of every card. */
export const cardBack = () =>
  paint(250, 350, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 250, 350);
    c.fillStyle = "#c01f5d";
    c.beginPath();
    c.roundRect(16, 16, 218, 318, 18);
    c.fill();
    c.fillStyle = "#ffffff";
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 4; x++) {
        c.save();
        c.translate(38 + x * 46, 46 + y * 46);
        c.scale(1.4, 1.4);
        c.globalAlpha = 0.9;
        c.fill(new Path2D(SUITS.party));
        c.restore();
      }
  });

/** A soft dark patch under each game, for devices that skip real shadows. */
export const softShadow = () =>
  paint(128, 128, (c) => {
    c.filter = "blur(9px)";
    c.fillStyle = "#000000";
    c.beginPath();
    c.roundRect(24, 24, 80, 80, 6);
    c.fill();
  });
