import { playableCardIds } from "./engine";
import type { GameEvent, GameState, GameView, PendingView } from "./types";

/** What one player is allowed to see. Other players' hands are reduced to a count. */
export function viewFor(s: GameState, viewerId: string): GameView {
  const me = s.players.find((p) => p.id === viewerId);
  let pending: PendingView | null = null;
  if (s.pending) {
    if (s.pending.kind === "challenge")
      pending = {
        kind: "challenge",
        offenderId: s.pending.offenderId,
        victimId: s.pending.victimId,
        prevColor: s.pending.prevColor,
      };
    else if (s.pending.kind === "drawnPlayable")
      pending = {
        kind: "drawnPlayable",
        playerId: s.pending.playerId,
        cardId: s.pending.playerId === viewerId ? s.pending.cardId : undefined,
      };
    else pending = { ...s.pending };
  }
  return {
    me: viewerId,
    phase: s.phase,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      handCount: p.hand.length,
      score: p.score,
      connected: p.connected,
      bot: p.bot,
      saidLastCard: p.saidLastCard,
    })),
    hostId: s.hostId,
    hand: me ? me.hand : [],
    discardTop: s.discard.slice(-8),
    drawCount: s.drawPile.length,
    currentColor: s.currentColor,
    turnPlayerId: s.phase === "playing" ? (s.players[s.turn]?.id ?? null) : null,
    direction: s.direction,
    pending,
    vulnerableId: s.vulnerableId,
    round: s.round,
    targetScore: s.targetScore,
    roundResult: s.roundResult,
    winnerId: s.winnerId,
    playable: playableCardIds(s, viewerId),
    version: s.version,
  };
}

/** Strip the faces of cards other players drew. */
export function redactEvents(events: GameEvent[], viewerId: string): GameEvent[] {
  return events.map((e) => (e.type === "draw" && e.playerId !== viewerId ? { ...e, cards: undefined } : e));
}
