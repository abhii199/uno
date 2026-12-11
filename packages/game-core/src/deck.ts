import { COLORS, NUMBER_VALUES, type Card, type CardValue } from "./types";

/** Standard 108-card deck: per colour one 0, two each of 1–9, Skip, Reverse, Draw Two; 4 Wild; 4 Wild Draw Four. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const color of COLORS) {
    cards.push({ id: `${color}-0`, color, value: "0" });
    const doubled: CardValue[] = [...NUMBER_VALUES.slice(1), "skip", "reverse", "draw2"];
    for (const value of doubled) {
      for (const copy of ["a", "b"]) cards.push({ id: `${color}-${value}-${copy}`, color, value });
    }
  }
  for (let i = 1; i <= 4; i++) {
    cards.push({ id: `wild-${i}`, color: null, value: "wild" });
    cards.push({ id: `wild4-${i}`, color: null, value: "wild4" });
  }
  return cards;
}

/** Standard scoring: number cards at face value, action cards 20, wild cards 50. */
export function cardPoints(card: Card): number {
  switch (card.value) {
    case "skip":
    case "reverse":
    case "draw2":
      return 20;
    case "wild":
    case "wild4":
      return 50;
    default:
      return Number(card.value);
  }
}

/** Seeded PRNG (mulberry32); state is stored on the game so replays are deterministic. */
export function nextRandom(holder: { rng: number }): number {
  let t = (holder.rng = (holder.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function shuffle<T>(arr: T[], holder: { rng: number }): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(holder) * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}
