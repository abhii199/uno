import type { GameEvent, GameView } from "@last-card/game-core";
import { COLOR_HEX, COLOR_NAME, hash, seatOf, type Geo, type Place, type Point } from "./geometry";
import type { SfxName } from "./sfx";

/** Where a card sprite starts when it first appears, and when it should set off. */
export interface Origin extends Place {
  faceDown: boolean;
  delay: number;
}

/** A face-down card that flies somewhere and disappears (cards going to other players). */
export interface Ghost {
  key: string;
  from: Place;
  to: Place;
  delay: number;
}

export type Fx =
  | { id: string; kind: "stamp"; at: Point; delay: number }
  | { id: string; kind: "badge"; at: Point; text: string; tone: "draw" | "call"; delay: number }
  | { id: string; kind: "banner"; text: string; sub?: string; delay: number }
  | { id: string; kind: "ripple"; at: Point; color: string; delay: number }
  | { id: string; kind: "shake"; delay: number };

export interface Choreo {
  origins: Map<string, Origin>;
  ghosts: Ghost[];
  fx: Fx[];
  cues: { sound: SfxName; delay: number }[];
  /** Seconds until the last motion lands. */
  settle: number;
}

let uid = 0;
const nextId = () => `fx${++uid}`;

/**
 * Turns one batch of server events into a timeline. Card positions themselves always come from
 * the game state, so a missed or reordered event can only skip a flourish, never misplace a card.
 */
export function choreograph(events: GameEvent[], view: GameView, geo: Geo): Choreo {
  const me = view.me;
  const out: Choreo = { origins: new Map(), ghosts: [], fx: [], cues: [], settle: 0 };
  const name = (id: string) => (id === me ? "You" : (view.players.find((p) => p.id === id)?.name ?? "Someone"));
  const drawPlace: Place = { ...geo.draw, rotate: 0, scale: 1, z: 0 };
  const toSeat = (id: string): Place => {
    const s = seatOf(geo, id, me);
    return { ...s, rotate: (hash(id) % 30) - 15, scale: id === me ? 1 : 0.42, z: 0 };
  };
  let t = 0;

  for (const e of events) {
    switch (e.type) {
      case "deal": {
        const n = view.players.length;
        const dealerIdx = Math.max(0, view.players.findIndex((p) => p.id === e.dealerId));
        const per = Math.min(0.06, 2.4 / (e.handSize * n));
        out.cues.push({ sound: "whoosh", delay: 0 });
        for (let r = 0; r < e.handSize; r++) {
          for (let k = 1; k <= n; k++) {
            const pid = view.players[(dealerIdx + k) % n]!.id;
            if (pid === me) {
              const card = view.hand[r];
              if (card) out.origins.set(card.id, { ...drawPlace, faceDown: true, delay: t });
            } else {
              out.ghosts.push({ key: `g${nextId()}`, from: drawPlace, to: toSeat(pid), delay: t });
            }
            if ((r * n + k) % 2 === 0) out.cues.push({ sound: "deal", delay: t });
            t += per;
          }
        }
        t += 0.15;
        break;
      }
      case "flip":
        out.origins.set(e.card.id, { ...drawPlace, faceDown: true, delay: t, z: 300 });
        out.cues.push({ sound: "flick", delay: t });
        t += 0.5;
        break;
      case "play": {
        if (e.playerId !== me) {
          const from = toSeat(e.playerId);
          out.origins.set(e.card.id, { ...from, scale: 0.55, faceDown: true, delay: t });
        }
        const land = t + (e.playerId === me ? 0.12 : 0.3);
        out.cues.push({ sound: "slap", delay: land });
        out.fx.push({ id: nextId(), kind: "ripple", at: geo.discard, color: COLOR_HEX[e.color], delay: land });
        t = land + 0.2;
        break;
      }
      case "draw": {
        const dest = toSeat(e.playerId);
        for (let i = 0; i < e.count; i++) {
          const delay = t + i * 0.11;
          const card = e.cards?.[i];
          if (e.playerId === me && card) out.origins.set(card.id, { ...drawPlace, faceDown: true, delay });
          else out.ghosts.push({ key: `g${nextId()}`, from: drawPlace, to: dest, delay });
          out.cues.push({ sound: "deal", delay });
        }
        if (e.count >= 2) {
          out.fx.push({ id: nextId(), kind: "badge", at: dest, text: `+${e.count}`, tone: "draw", delay: t + 0.1 });
          if (e.playerId === me) out.fx.push({ id: nextId(), kind: "shake", delay: t + 0.15 });
        }
        t += e.count * 0.11 + 0.2;
        break;
      }
      case "skip":
        out.fx.push({ id: nextId(), kind: "stamp", at: seatOf(geo, e.playerId, me), delay: t });
        out.cues.push({ sound: "nope", delay: t });
        t += 0.3;
        break;
      case "reverse":
        out.fx.push({ id: nextId(), kind: "banner", text: "Reverse", sub: "Play changes direction", delay: t });
        out.cues.push({ sound: "whoosh", delay: t });
        t += 0.3;
        break;
      case "colorChosen":
        out.fx.push({ id: nextId(), kind: "ripple", at: geo.discard, color: COLOR_HEX[e.color], delay: t });
        out.fx.push({ id: nextId(), kind: "banner", text: `${COLOR_NAME[e.color]} it is`, delay: t });
        out.cues.push({ sound: "pop", delay: t });
        break;
      case "lastCall":
        out.fx.push({ id: nextId(), kind: "badge", at: seatOf(geo, e.playerId, me), text: "Last card!", tone: "call", delay: t });
        out.cues.push({ sound: "alarm", delay: t });
        break;
      case "caught":
        out.fx.push({
          id: nextId(),
          kind: "banner",
          text: e.playerId === me ? "You got caught" : `${name(e.byId)} caught ${name(e.playerId)}`,
          sub: "Forgot to call last card: draw 2",
          delay: t,
        });
        out.cues.push({ sound: "nope", delay: t });
        t += 0.25;
        break;
      case "challenge":
        out.fx.push({
          id: nextId(),
          kind: "banner",
          text: e.guilty ? `${name(e.offenderId)} ${e.offenderId === me ? "were" : "was"} bluffing` : "The Draw Four was fair",
          sub: e.guilty ? `${name(e.offenderId)} draw${e.offenderId === me ? "" : "s"} 4 instead` : `${name(e.challengerId)} draw${e.challengerId === me ? "" : "s"} 6`,
          delay: t,
        });
        t += 0.6;
        break;
      case "reshuffle":
        out.fx.push({ id: nextId(), kind: "banner", text: "Shuffling the discard pile", delay: t });
        for (let i = 0; i < 6; i++)
          out.ghosts.push({
            key: `g${nextId()}`,
            from: { ...geo.discard, rotate: i * 9, scale: 1, z: 0 },
            to: drawPlace,
            delay: t + i * 0.05,
          });
        out.cues.push({ sound: "whoosh", delay: t });
        t += 0.6;
        break;
      case "roundOver":
        out.cues.push({ sound: "win", delay: t + 0.2 });
        t += 0.5;
        break;
      case "playerLeft":
        out.fx.push({ id: nextId(), kind: "banner", text: `${e.name} left the room`, delay: t });
        break;
      case "aborted":
        out.fx.push({ id: nextId(), kind: "banner", text: "Not enough players", sub: "Back to the lobby", delay: t });
        break;
    }
  }
  out.settle = t + 0.5;
  return out;
}
