export const COLORS = ["red", "yellow", "green", "blue"] as const;
export type Color = (typeof COLORS)[number];

export const NUMBER_VALUES = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
export type NumberValue = (typeof NUMBER_VALUES)[number];
export type ActionValue = "skip" | "reverse" | "draw2";
export type WildValue = "wild" | "wild4";
export type CardValue = NumberValue | ActionValue | WildValue;

export interface Card {
  id: string;
  /** null for wild cards; the chosen colour lives in GameState.currentColor */
  color: Color | null;
  value: CardValue;
}

export interface Player {
  id: string;
  name: string;
  hand: Card[];
  score: number;
  connected: boolean;
  /** A computer player, run by the room server. */
  bot: boolean;
  /** Called "last card" while holding 1–2 cards; reset whenever they draw. */
  saidLastCard: boolean;
}

export type Phase = "lobby" | "playing" | "roundOver" | "gameOver";

export type Pending =
  /** First flipped card was a Wild: the first player picks the colour. */
  | { kind: "chooseColor"; playerId: string }
  /** A Wild Draw Four was played: the victim may challenge or accept. */
  | { kind: "challenge"; offenderId: string; victimId: string; prevColor: Color }
  /** The current player drew a card that can be played right away. */
  | { kind: "drawnPlayable"; playerId: string; cardId: string };

export interface RoundResult {
  winnerId: string;
  points: number;
  hands: { playerId: string; cards: Card[] }[];
}

export interface GameState {
  phase: Phase;
  players: Player[];
  hostId: string | null;
  drawPile: Card[];
  discard: Card[];
  currentColor: Color | null;
  turn: number;
  direction: 1 | -1;
  dealer: number;
  pending: Pending | null;
  /** Player who went down to one card without calling it, until the next turn action. */
  vulnerableId: string | null;
  round: number;
  /** 0 = single round; otherwise first to reach this score wins. Standard is 500. */
  targetScore: number;
  roundResult: RoundResult | null;
  winnerId: string | null;
  rng: number;
  version: number;
}

export type Action =
  | { type: "start" }
  | { type: "nextRound" }
  | { type: "setTarget"; score: number }
  | { type: "play"; cardId: string; color?: Color }
  | { type: "draw" }
  | { type: "keep" }
  | { type: "callLast" }
  | { type: "catch"; targetId: string }
  | { type: "challenge" }
  | { type: "accept" }
  | { type: "chooseColor"; color: Color }
  | { type: "kick"; targetId: string }
  | { type: "addBot" }
  | { type: "leave" };

export type GameEvent =
  | { type: "deal"; dealerId: string; handSize: number }
  | { type: "flip"; card: Card }
  | { type: "play"; playerId: string; card: Card; color: Color }
  | { type: "draw"; playerId: string; count: number; cards?: Card[] }
  | { type: "skip"; playerId: string }
  | { type: "reverse"; direction: 1 | -1 }
  | { type: "colorChosen"; playerId: string; color: Color }
  | { type: "lastCall"; playerId: string }
  | { type: "caught"; playerId: string; byId: string }
  | { type: "challenge"; challengerId: string; offenderId: string; guilty: boolean }
  | { type: "reshuffle"; count: number }
  | { type: "roundOver"; winnerId: string; points: number }
  | { type: "gameOver"; winnerId: string }
  | { type: "playerLeft"; playerId: string; name: string }
  | { type: "aborted" };

export interface PlayerView {
  id: string;
  name: string;
  handCount: number;
  score: number;
  connected: boolean;
  bot: boolean;
  saidLastCard: boolean;
}

export type PendingView =
  | { kind: "chooseColor"; playerId: string }
  | { kind: "challenge"; offenderId: string; victimId: string; prevColor: Color }
  | { kind: "drawnPlayable"; playerId: string; cardId?: string };

export interface GameView {
  me: string;
  phase: Phase;
  players: PlayerView[];
  hostId: string | null;
  hand: Card[];
  /** Most recent discards, oldest first; the last one is the top card. */
  discardTop: Card[];
  drawCount: number;
  currentColor: Color | null;
  turnPlayerId: string | null;
  direction: 1 | -1;
  pending: PendingView | null;
  vulnerableId: string | null;
  round: number;
  targetScore: number;
  roundResult: RoundResult | null;
  winnerId: string | null;
  playable: string[];
  version: number;
}
