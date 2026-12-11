import { playableCardIds } from "./engine";
import { COLORS, type Action, type Card, type Color, type GameState } from "./types";

type Rand = () => number;

/** The colour a player holds most of (ties broken at random). */
function favouriteColor(hand: Card[], rand: Rand): Color {
  const counts = new Map<Color, number>(COLORS.map((c) => [c, 0]));
  for (const c of hand) if (c.color) counts.set(c.color, counts.get(c.color)! + 1);
  const best = Math.max(...counts.values());
  const top = COLORS.filter((c) => counts.get(c) === best);
  return top[Math.floor(rand() * top.length)]!;
}

function choosePlay(s: GameState, botIdx: number, ids: string[], rand: Rand): Action {
  const me = s.players[botIdx]!;
  const n = s.players.length;
  const next = s.players[(((botIdx + s.direction) % n) + n) % n]!;
  const threatened = next.id !== me.id && next.hand.length <= 2; // next player is about to go out
  const holdsCurrentColor = me.hand.some((c) => c.color === s.currentColor);

  let best: Card | null = null;
  let bestScore = -Infinity;
  for (const id of ids) {
    const card = me.hand.find((c) => c.id === id)!;
    let score: number;
    if (card.value === "wild4") {
      // Only played when it's legal, so a challenge never pays off against a computer player.
      score = holdsCurrentColor ? -1000 : threatened ? 40 : 1;
    } else if (card.value === "wild") {
      score = threatened ? 6 : 2;
    } else {
      const sameColor = me.hand.filter((c) => c.color === card.color).length;
      const isAction = card.value === "skip" || card.value === "reverse" || card.value === "draw2";
      score = 10 + sameColor * 2 + (isAction ? 3 : Number(card.value) / 3);
      if (threatened && isAction) score += 25;
    }
    score += rand() * 2; // a little personality
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  const card = best!;
  if (card.color !== null) return { type: "play", cardId: card.id };
  const rest = me.hand.filter((c) => c.id !== card.id);
  return { type: "play", cardId: card.id, color: favouriteColor(rest, rand) };
}

/**
 * What a computer player does right now, or null if it has nothing to do.
 * Bots play by the same rules as people: every action goes through applyAction.
 */
export function botAction(s: GameState, botId: string, rand: Rand = Math.random): Action | null {
  if (s.phase !== "playing") return null;
  const i = s.players.findIndex((p) => p.id === botId);
  if (i < 0) return null;
  const me = s.players[i]!;
  const pending = s.pending;

  if (pending?.kind === "chooseColor")
    return pending.playerId === botId ? { type: "chooseColor", color: favouriteColor(me.hand, rand) } : null;
  if (pending?.kind === "challenge") {
    if (pending.victimId !== botId) return null;
    return { type: rand() < 0.25 ? "challenge" : "accept" };
  }
  if (s.turn !== i) return null;

  const ids = playableCardIds(s, botId);
  if (ids.length === 0) return pending?.kind === "drawnPlayable" ? { type: "keep" } : { type: "draw" };

  // Call "last card" before playing the second-to-last card — usually.
  if (me.hand.length === 2 && !me.saidLastCard && rand() < 0.85) return { type: "callLast" };

  if (pending?.kind === "drawnPlayable") {
    const card = me.hand.find((c) => c.id === pending.cardId)!;
    if (card.value === "wild4" && me.hand.some((c) => c.color === s.currentColor)) return { type: "keep" };
    return card.color
      ? { type: "play", cardId: card.id }
      : { type: "play", cardId: card.id, color: favouriteColor(me.hand.filter((c) => c.id !== card.id), rand) };
  }
  return choosePlay(s, i, ids, rand);
}

/** Computer players who could catch someone that forgot to call their last card. */
export function botCatchers(s: GameState): string[] {
  if (s.phase !== "playing" || !s.vulnerableId) return [];
  return s.players.filter((p) => p.bot && p.id !== s.vulnerableId).map((p) => p.id);
}

export function hasBots(s: GameState): boolean {
  return s.players.some((p) => p.bot);
}
