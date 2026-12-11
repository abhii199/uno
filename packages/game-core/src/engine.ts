import { cardPoints, createDeck, nextRandom, shuffle } from "./deck";
import {
  COLORS,
  type Action,
  type Card,
  type Color,
  type GameEvent,
  type GameState,
  type Player,
} from "./types";

export const HAND_SIZE = 7;
export const MAX_PLAYERS = 10;
export const MIN_PLAYERS = 2;
export const TARGET_OPTIONS = [0, 100, 200, 300, 500] as const;
export const BOT_NAMES = ["Pixel", "Gizmo", "Nova", "Sprocket", "Bleep", "Widget", "Ziggy", "Cosmo", "Rivet"];

/** A move that breaks the rules. The message is safe to show to the player. */
export class RuleError extends Error {}

export interface Result {
  state: GameState;
  events: GameEvent[];
}

export function createGame(seed: number): GameState {
  return {
    phase: "lobby",
    players: [],
    hostId: null,
    drawPile: [],
    discard: [],
    currentColor: null,
    turn: 0,
    direction: 1,
    dealer: 0,
    pending: null,
    vulnerableId: null,
    round: 0,
    targetScore: 500,
    roundResult: null,
    winnerId: null,
    rng: seed >>> 0,
    version: 0,
  };
}

// ───────────────────────── helpers ─────────────────────────

const isColor = (c: unknown): c is Color => COLORS.includes(c as Color);

function indexOf(s: GameState, id: string): number {
  const i = s.players.findIndex((p) => p.id === id);
  if (i < 0) throw new RuleError("You are not in this game.");
  return i;
}

/** Seat `n` steps from `from` in the current direction of play. */
function step(s: GameState, from: number, n = 1): number {
  const len = s.players.length;
  return (((from + s.direction * n) % len) + len) % len;
}

export function topCard(s: GameState): Card | undefined {
  return s.discard[s.discard.length - 1];
}

export function isPlayable(s: GameState, card: Card): boolean {
  if (card.color === null) return true; // Wild and Wild Draw Four can always be played
  const top = topCard(s);
  return card.color === s.currentColor || (top !== undefined && card.value === top.value);
}

/** Card ids this player may legally play right now. */
export function playableCardIds(s: GameState, playerId: string): string[] {
  if (s.phase !== "playing") return [];
  const i = s.players.findIndex((p) => p.id === playerId);
  if (i < 0 || s.turn !== i) return [];
  const p = s.players[i]!;
  if (s.pending) {
    if (s.pending.kind === "drawnPlayable" && s.pending.playerId === playerId) return [s.pending.cardId];
    return [];
  }
  return p.hand.filter((c) => isPlayable(s, c)).map((c) => c.id);
}

function refill(s: GameState, ev: GameEvent[]): boolean {
  if (s.discard.length <= 1) return false;
  const top = s.discard.pop()!;
  const rest = s.discard;
  s.discard = [top];
  s.drawPile = shuffle(rest, s);
  ev.push({ type: "reshuffle", count: rest.length });
  return true;
}

function drawCards(s: GameState, playerIdx: number, n: number, ev: GameEvent[]): Card[] {
  const p = s.players[playerIdx]!;
  const got: Card[] = [];
  for (let i = 0; i < n; i++) {
    if (s.drawPile.length === 0 && !refill(s, ev)) break;
    got.push(s.drawPile.pop()!);
  }
  if (got.length) {
    p.hand.push(...got);
    p.saidLastCard = false;
    if (s.vulnerableId === p.id) s.vulnerableId = null;
  }
  ev.push({ type: "draw", playerId: p.id, count: got.length, cards: got });
  return got;
}

function startRound(s: GameState, ev: GameEvent[]) {
  const n = s.players.length;
  s.phase = "playing";
  s.round += 1;
  s.direction = 1;
  s.pending = null;
  s.vulnerableId = null;
  s.roundResult = null;
  s.winnerId = null;
  for (const p of s.players) {
    p.hand = [];
    p.saidLastCard = false;
  }
  s.drawPile = shuffle(createDeck(), s);
  s.discard = [];

  // Deal one card at a time, starting left of the dealer.
  for (let r = 0; r < HAND_SIZE; r++) {
    for (let k = 1; k <= n; k++) s.players[(s.dealer + k) % n]!.hand.push(s.drawPile.pop()!);
  }
  ev.push({ type: "deal", dealerId: s.players[s.dealer]!.id, handSize: HAND_SIZE });

  // Flip the first card. A Wild Draw Four goes back into the deck and another is flipped.
  let first = s.drawPile.pop()!;
  while (first.value === "wild4") {
    s.drawPile.push(first);
    shuffle(s.drawPile, s);
    first = s.drawPile.pop()!;
  }
  s.discard = [first];
  s.currentColor = first.color;
  ev.push({ type: "flip", card: first });

  const left = (s.dealer + 1) % n;
  s.turn = left;
  switch (first.value) {
    case "skip":
      ev.push({ type: "skip", playerId: s.players[left]!.id });
      s.turn = step(s, left, 1);
      break;
    case "reverse":
      // Dealer plays first and play goes the other way. With two players Reverse acts like Skip,
      // which also hands the first turn to the dealer.
      if (n > 2) {
        s.direction = -1;
        ev.push({ type: "reverse", direction: -1 });
      } else {
        ev.push({ type: "skip", playerId: s.players[left]!.id });
      }
      s.turn = s.dealer;
      break;
    case "draw2":
      drawCards(s, left, 2, ev);
      ev.push({ type: "skip", playerId: s.players[left]!.id });
      s.turn = step(s, left, 1);
      break;
    case "wild":
      s.pending = { kind: "chooseColor", playerId: s.players[left]!.id };
      break;
  }
}

function endRound(s: GameState, winnerIdx: number, ev: GameEvent[]) {
  const winner = s.players[winnerIdx]!;
  let points = 0;
  const hands = [];
  for (const p of s.players) {
    if (p === winner) continue;
    points += p.hand.reduce((sum, c) => sum + cardPoints(c), 0);
    hands.push({ playerId: p.id, cards: p.hand });
  }
  winner.score += points;
  s.pending = null;
  s.vulnerableId = null;
  s.roundResult = { winnerId: winner.id, points, hands };
  ev.push({ type: "roundOver", winnerId: winner.id, points });
  if (s.targetScore === 0 || winner.score >= s.targetScore) {
    s.phase = "gameOver";
    s.winnerId = winner.id;
    ev.push({ type: "gameOver", winnerId: winner.id });
  } else {
    s.phase = "roundOver";
  }
}

function resolveCardEffect(s: GameState, pi: number, card: Card, prevColor: Color, ev: GameEvent[]) {
  const n = s.players.length;
  const next = step(s, pi, 1);
  switch (card.value) {
    case "skip":
      ev.push({ type: "skip", playerId: s.players[next]!.id });
      s.turn = step(s, pi, 2);
      break;
    case "reverse":
      if (n === 2) {
        ev.push({ type: "skip", playerId: s.players[next]!.id });
        s.turn = pi;
      } else {
        s.direction = s.direction === 1 ? -1 : 1;
        ev.push({ type: "reverse", direction: s.direction });
        s.turn = step(s, pi, 1);
      }
      break;
    case "draw2":
      drawCards(s, next, 2, ev);
      ev.push({ type: "skip", playerId: s.players[next]!.id });
      s.turn = step(s, pi, 2);
      break;
    case "wild4":
      s.pending = {
        kind: "challenge",
        offenderId: s.players[pi]!.id,
        victimId: s.players[next]!.id,
        prevColor,
      };
      s.turn = next;
      break;
    default:
      s.turn = next;
  }
}

function requireHost(s: GameState, id: string) {
  if (s.hostId !== id) throw new RuleError("Only the host can do that.");
}

function requireTurn(s: GameState, pi: number) {
  if (s.phase !== "playing") throw new RuleError("The round isn't in progress.");
  if (s.turn !== pi) throw new RuleError("It's not your turn.");
}

// ───────────────────────── lobby ─────────────────────────

export function addPlayer(prev: GameState, id: string, rawName: string): Result {
  const s = structuredClone(prev);
  const name = rawName.trim().slice(0, 16) || "Player";
  const existing = s.players.find((p) => p.id === id);
  if (existing) {
    existing.name = name;
    existing.connected = true;
  } else {
    if (s.phase === "playing" || s.phase === "roundOver")
      throw new RuleError("A game is in progress. Wait for it to finish.");
    if (s.players.length >= MAX_PLAYERS) throw new RuleError("This room is full (10 players).");
    const player: Player = { id, name, hand: [], score: 0, connected: true, bot: false, saidLastCard: false };
    s.players.push(player);
  }
  if (!s.hostId) s.hostId = id;
  s.version++;
  return { state: s, events: [] };
}

export function setConnected(prev: GameState, id: string, connected: boolean): GameState {
  const s = structuredClone(prev);
  const p = s.players.find((x) => x.id === id);
  if (!p) return prev;
  p.connected = connected;
  // Hand the host role to someone still here.
  if (!connected && s.hostId === id) {
    const other = s.players.find((x) => x.connected && !x.bot && x.id !== id);
    if (other) s.hostId = other.id;
  }
  if (connected && s.hostId && !s.players.find((x) => x.id === s.hostId)?.connected) s.hostId = id;
  s.version++;
  return s;
}

function removePlayerMut(s: GameState, id: string, ev: GameEvent[]) {
  const ri = s.players.findIndex((p) => p.id === id);
  if (ri < 0) return;
  const removed = s.players[ri]!;
  ev.push({ type: "playerLeft", playerId: id, name: removed.name });

  if (s.phase === "lobby" || s.phase === "gameOver") {
    s.players.splice(ri, 1);
  } else {
    // Their cards go to the bottom of the draw pile.
    s.drawPile.unshift(...removed.hand);
    let currentId = s.players[s.turn]!.id;
    if (s.phase === "playing") {
      if (s.turn === ri) {
        currentId = s.players[step(s, ri, 1)]!.id;
        s.pending = null;
      } else if (s.pending?.kind === "challenge" && s.pending.offenderId === id) {
        s.pending = null; // the victim simply takes their turn
      }
    }
    const dealerId =
      s.dealer === ri ? s.players[step(s, ri, 1)]!.id : s.players[s.dealer]!.id;
    s.players.splice(ri, 1);
    s.turn = Math.max(0, s.players.findIndex((p) => p.id === currentId));
    s.dealer = Math.max(0, s.players.findIndex((p) => p.id === dealerId));
    if (s.players.length < MIN_PLAYERS) {
      s.phase = "lobby";
      s.drawPile = [];
      s.discard = [];
      s.pending = null;
      s.currentColor = null;
      for (const p of s.players) p.hand = [];
      ev.push({ type: "aborted" });
    }
  }
  if (s.vulnerableId === id) s.vulnerableId = null;
  if (s.hostId === id) {
    const humans = s.players.filter((p) => !p.bot);
    s.hostId = humans.find((p) => p.connected)?.id ?? humans[0]?.id ?? null;
  }
}

// ───────────────────────── actions ─────────────────────────

export function applyAction(prev: GameState, playerId: string, action: Action): Result {
  const s = structuredClone(prev);
  const ev: GameEvent[] = [];
  const pi = indexOf(s, playerId);
  const me = s.players[pi]!;

  switch (action.type) {
    case "setTarget": {
      requireHost(s, playerId);
      if (s.phase !== "lobby" && s.phase !== "gameOver") throw new RuleError("Can't change that mid-game.");
      if (!(TARGET_OPTIONS as readonly number[]).includes(action.score)) throw new RuleError("Invalid target.");
      s.targetScore = action.score;
      break;
    }

    case "start": {
      requireHost(s, playerId);
      if (s.phase !== "lobby" && s.phase !== "gameOver") throw new RuleError("A game is already running.");
      if (s.players.length < MIN_PLAYERS) throw new RuleError("You need at least 2 players.");
      for (const p of s.players) p.score = 0;
      s.round = 0;
      s.dealer = Math.floor(nextRandom(s) * s.players.length);
      startRound(s, ev);
      break;
    }

    case "nextRound": {
      requireHost(s, playerId);
      if (s.phase !== "roundOver") throw new RuleError("The round isn't over.");
      s.dealer = (s.dealer + 1) % s.players.length;
      startRound(s, ev);
      break;
    }

    case "kick": {
      requireHost(s, playerId);
      if (action.targetId === playerId) throw new RuleError("Use Leave to leave the room.");
      indexOf(s, action.targetId);
      removePlayerMut(s, action.targetId, ev);
      break;
    }

    case "addBot": {
      requireHost(s, playerId);
      if (s.phase !== "lobby" && s.phase !== "gameOver") throw new RuleError("Add computer players between games.");
      if (s.players.length >= MAX_PLAYERS) throw new RuleError("This room is full (10 players).");
      const used = new Set(s.players.map((p) => p.name));
      const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${s.players.length + 1}`;
      let n = 1;
      while (s.players.some((p) => p.id === `bot-${n}`)) n++;
      s.players.push({ id: `bot-${n}`, name, hand: [], score: 0, connected: true, bot: true, saidLastCard: false });
      break;
    }

    case "leave": {
      removePlayerMut(s, playerId, ev);
      break;
    }

    case "chooseColor": {
      if (s.pending?.kind !== "chooseColor" || s.pending.playerId !== playerId)
        throw new RuleError("You can't choose a colour now.");
      if (!isColor(action.color)) throw new RuleError("Pick a colour.");
      s.currentColor = action.color;
      s.pending = null;
      ev.push({ type: "colorChosen", playerId, color: action.color });
      break;
    }

    case "callLast": {
      if (s.phase !== "playing") throw new RuleError("The round isn't in progress.");
      if (me.hand.length > 2) throw new RuleError("You can only call it with 2 cards or fewer.");
      if (me.saidLastCard && s.vulnerableId !== playerId) throw new RuleError("You already called it.");
      me.saidLastCard = true;
      if (s.vulnerableId === playerId) s.vulnerableId = null;
      ev.push({ type: "lastCall", playerId });
      break;
    }

    case "catch": {
      if (s.phase !== "playing") throw new RuleError("The round isn't in progress.");
      const ti = indexOf(s, action.targetId);
      if (action.targetId === playerId) throw new RuleError("You can't catch yourself.");
      if (s.vulnerableId !== action.targetId || s.players[ti]!.hand.length !== 1)
        throw new RuleError("Too late — they're safe.");
      s.vulnerableId = null;
      ev.push({ type: "caught", playerId: action.targetId, byId: playerId });
      drawCards(s, ti, 2, ev);
      break;
    }

    case "play": {
      requireTurn(s, pi);
      if (s.pending) {
        const ok = s.pending.kind === "drawnPlayable" && s.pending.cardId === action.cardId;
        if (!ok) {
          if (s.pending.kind === "drawnPlayable")
            throw new RuleError("You can only play the card you just drew, or keep it.");
          throw new RuleError("Resolve the current action first.");
        }
      }
      const ci = me.hand.findIndex((c) => c.id === action.cardId);
      if (ci < 0) throw new RuleError("That card isn't in your hand.");
      const card = me.hand[ci]!;
      if (!isPlayable(s, card)) throw new RuleError("That card doesn't match the colour or symbol.");
      if (card.color === null && !isColor(action.color)) throw new RuleError("Pick a colour for your wild card.");

      s.vulnerableId = null; // a new turn action closes the catch window
      const prevColor = s.currentColor!;
      me.hand.splice(ci, 1);
      s.discard.push(card);
      s.currentColor = card.color ?? action.color!;
      s.pending = null;
      ev.push({ type: "play", playerId, card, color: s.currentColor });

      if (me.hand.length === 1 && !me.saidLastCard) s.vulnerableId = playerId;

      if (me.hand.length === 0) {
        // A final Draw Two / Wild Draw Four still makes the next player draw; those cards count for points.
        const next = step(s, pi, 1);
        if (card.value === "draw2") drawCards(s, next, 2, ev);
        if (card.value === "wild4") drawCards(s, next, 4, ev);
        endRound(s, pi, ev);
        break;
      }
      resolveCardEffect(s, pi, card, prevColor, ev);
      break;
    }

    case "draw": {
      requireTurn(s, pi);
      if (s.pending) throw new RuleError("Resolve the current action first.");
      s.vulnerableId = null;
      const [card] = drawCards(s, pi, 1, ev);
      if (card && isPlayable(s, card)) {
        s.pending = { kind: "drawnPlayable", playerId, cardId: card.id };
      } else {
        s.turn = step(s, pi, 1);
      }
      break;
    }

    case "keep": {
      requireTurn(s, pi);
      if (s.pending?.kind !== "drawnPlayable") throw new RuleError("Nothing to keep.");
      s.pending = null;
      s.turn = step(s, pi, 1);
      break;
    }

    case "accept":
    case "challenge": {
      const p = s.pending;
      if (p?.kind !== "challenge" || p.victimId !== playerId) throw new RuleError("There's nothing to challenge.");
      s.vulnerableId = null;
      s.pending = null;
      if (action.type === "accept") {
        drawCards(s, pi, 4, ev);
        ev.push({ type: "skip", playerId });
        s.turn = step(s, pi, 1);
      } else {
        const oi = indexOf(s, p.offenderId);
        // Wild Draw Four is only legal when the player had no card of the previous colour.
        const guilty = s.players[oi]!.hand.some((c) => c.color === p.prevColor);
        ev.push({ type: "challenge", challengerId: playerId, offenderId: p.offenderId, guilty });
        if (guilty) {
          drawCards(s, oi, 4, ev); // the challenger then takes their turn as normal
        } else {
          drawCards(s, pi, 6, ev);
          ev.push({ type: "skip", playerId });
          s.turn = step(s, pi, 1);
        }
      }
      break;
    }

    default:
      throw new RuleError("Unknown action.");
  }

  s.version++;
  return { state: s, events: ev };
}
