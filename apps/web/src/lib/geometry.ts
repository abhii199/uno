import type { Card, Color, PlayerView } from "@last-card/game-core";

export interface Point {
  x: number;
  y: number;
}

export interface Place extends Point {
  rotate: number;
  scale: number;
  z: number;
}

/** Every position on the table, in pixels, from the viewport size. Cards are positioned by their centre. */
export interface Geo {
  w: number;
  h: number;
  cw: number;
  ch: number;
  center: Point;
  draw: Point;
  discard: Point;
  handY: number;
  mePlate: Point;
  seats: Map<string, Point>;
  compact: boolean;
}

export function computeGeo(w: number, h: number, players: PlayerView[], me: string): Geo {
  const compact = w < 640;
  const cw = Math.round(Math.max(64, Math.min(118, w / 7.2, h / 6.4)));
  const ch = Math.round(cw * 1.42);
  // Leave room under the hand for the arc and the tilt of the outer cards.
  const handY = h - ch * 0.5 - Math.max(14, h * 0.025) - cw * 0.24;
  const center = { x: w / 2, y: Math.min(h * (compact ? 0.47 : 0.44), handY - ch * 1.45) };
  const gap = cw * 0.68;

  // Opponents sit on an arc from my left, over the top, to my right — the order play passes in.
  const seats = new Map<string, Point>();
  const meIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const others = players.length - 1;
  const rx = Math.min(w / 2 - (compact ? 44 : 90), w * 0.42);
  // The top seat stays clear of the top bar.
  const ry = Math.max(center.y + 8 - (compact ? 108 : 96), 60);
  for (let k = 1; k <= others; k++) {
    const p = players[(meIdx + k) % players.length]!;
    const t = k / (others + 1);
    const a = Math.PI + 0.18 + (Math.PI - 0.36) * t;
    seats.set(p.id, { x: center.x + rx * Math.cos(a), y: center.y + 8 + ry * Math.sin(a) });
  }

  return {
    w,
    h,
    cw,
    ch,
    center,
    draw: { x: center.x - gap, y: center.y },
    discard: { x: center.x + gap, y: center.y },
    handY,
    mePlate: compact ? { x: 58, y: handY - ch * 1.02 } : { x: 96, y: handY - ch * 0.1 },
    seats,
    compact,
  };
}

export function seatOf(geo: Geo, playerId: string, me: string): Point {
  if (playerId === me) return { x: geo.center.x, y: geo.handY };
  return geo.seats.get(playerId) ?? geo.center;
}

/** A gentle arc, with neighbours making room for the hovered card. */
export function handLayout(geo: Geo, n: number, hover: number | null): Place[] {
  const maxW = Math.min(geo.w - (geo.compact ? geo.cw * 0.7 : 24), geo.cw * 13);
  const spacing = n <= 1 ? 0 : Math.min(geo.cw * 0.74, (maxW - geo.cw) / (n - 1));
  const spread = Math.min(5, 44 / Math.max(n, 1));
  const radius = geo.cw * 4.5;
  const out: Place[] = [];
  for (let i = 0; i < n; i++) {
    const rel = i - (n - 1) / 2;
    const rot = rel * spread;
    let x = geo.center.x + rel * spacing;
    let y = geo.handY + (1 - Math.cos((rot * Math.PI) / 180)) * radius;
    let rotate = rot;
    let scale = 1;
    let z = 10 + i;
    if (hover !== null) {
      const d = i - hover;
      if (d === 0) {
        y -= geo.ch * 0.3;
        rotate = rot * 0.3;
        scale = 1.12;
        z = 500;
      } else {
        const push = Math.max(0, geo.cw * 0.62 - spacing) * 0.9;
        x += Math.sign(d) * push * Math.max(0, 1 - (Math.abs(d) - 1) * 0.45);
      }
    }
    out.push({ x, y, rotate, scale, z });
  }
  return out;
}

/** Stable pseudo-random number from a card id, so the pile looks tossed but never jitters. */
export function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function discardPlace(geo: Geo, id: string, i: number): Place {
  const h = hash(id);
  return {
    x: geo.discard.x + ((h % 13) - 6) * (geo.cw / 110),
    y: geo.discard.y + (((h >> 6) % 11) - 5) * (geo.cw / 110),
    rotate: ((h >> 12) % 31) - 15,
    scale: 1,
    z: 200 + i,
  };
}

const COLOR_ORDER: (Color | null)[] = ["red", "yellow", "green", "blue", null];
const VALUE_ORDER = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2", "wild", "wild4"];

export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) =>
      COLOR_ORDER.indexOf(a.color) - COLOR_ORDER.indexOf(b.color) ||
      VALUE_ORDER.indexOf(a.value) - VALUE_ORDER.indexOf(b.value) ||
      a.id.localeCompare(b.id),
  );
}

export const COLOR_HEX: Record<Color, string> = {
  red: "#EF4B3F",
  yellow: "#F7B928",
  green: "#1FA67A",
  blue: "#3D74F0",
};

export const COLOR_NAME: Record<Color, string> = { red: "Red", yellow: "Yellow", green: "Green", blue: "Blue" };

export function cardLabel(c: Card): string {
  const v =
    c.value === "draw2"
      ? "Draw Two"
      : c.value === "wild4"
        ? "Wild Draw Four"
        : c.value === "wild"
          ? "Wild"
          : c.value[0]!.toUpperCase() + c.value.slice(1);
  return c.color ? `${COLOR_NAME[c.color]} ${v}` : v;
}
