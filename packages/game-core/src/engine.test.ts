import { describe, expect, it } from "vitest";
import {
  addPlayer,
  applyAction,
  cardPoints,
  COLORS,
  createDeck,
  createGame,
  playableCardIds,
  redactEvents,
  RuleError,
  viewFor,
  type Action,
  type Card,
  type Color,
  type GameState,
} from "./index";

// ───────── helpers ─────────

function lobby(n: number, seed = 1): GameState {
  let s = createGame(seed);
  for (let i = 0; i < n; i++) s = addPlayer(s, `p${i}`, `P${i}`).state;
  return s;
}

function started(n: number, seed = 1, target = 500): GameState {
  let s = lobby(n, seed);
  s = applyAction(s, "p0", { type: "setTarget", score: target }).state;
  return applyAction(s, "p0", { type: "start" }).state;
}

const c = (color: Color | null, value: Card["value"], id = `${color}-${value}-${Math.random()}`): Card => ({
  id,
  color,
  value,
});

/** A hand-built mid-round position: player p0 to move. */
function position(hands: Card[][], top: Card, opts: Partial<GameState> = {}): GameState {
  const s = lobby(hands.length);
  s.phase = "playing";
  s.round = 1;
  s.players.forEach((p, i) => (p.hand = hands[i]!));
  s.discard = [top];
  s.currentColor = top.color;
  s.drawPile = createDeck().slice(0, 40);
  s.turn = 0;
  s.direction = 1;
  Object.assign(s, opts);
  return s;
}

const act = (s: GameState, id: string, a: Action) => applyAction(s, id, a);
const totalCards = (s: GameState) =>
  s.drawPile.length + s.discard.length + s.players.reduce((n, p) => n + p.hand.length, 0);

// ───────── deck ─────────

describe("deck", () => {
  it("has the standard 108 cards", () => {
    const d = createDeck();
    expect(d).toHaveLength(108);
    expect(new Set(d.map((x) => x.id)).size).toBe(108);
    for (const color of COLORS) expect(d.filter((x) => x.color === color)).toHaveLength(25);
    expect(d.filter((x) => x.value === "0")).toHaveLength(4);
    expect(d.filter((x) => x.value === "7")).toHaveLength(8);
    expect(d.filter((x) => x.value === "skip")).toHaveLength(8);
    expect(d.filter((x) => x.value === "wild")).toHaveLength(4);
    expect(d.filter((x) => x.value === "wild4")).toHaveLength(4);
  });

  it("scores cards by the standard values", () => {
    expect(cardPoints(c("red", "7"))).toBe(7);
    expect(cardPoints(c("red", "draw2"))).toBe(20);
    expect(cardPoints(c(null, "wild4"))).toBe(50);
    expect(createDeck().reduce((n, x) => n + cardPoints(x), 0)).toBe(1240);
  });
});

// ───────── setup ─────────

describe("starting a round", () => {
  it("deals 7 to each player and flips one card", () => {
    const s = started(4);
    expect(s.phase).toBe("playing");
    expect(totalCards(s)).toBe(108);
    expect(s.discard).toHaveLength(1);
    expect(s.discard[0]!.value).not.toBe("wild4");
  });

  it("needs two players and the host", () => {
    expect(() => act(lobby(1), "p0", { type: "start" })).toThrow(RuleError);
    expect(() => act(lobby(3), "p1", { type: "start" })).toThrow(/host/);
  });

  it("applies the first card's effect", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 3000 && seen.size < 5; seed++) {
      let s = lobby(4, seed);
      const r = act(s, "p0", { type: "start" });
      s = r.state;
      const first = s.discard[0]!;
      const left = (s.dealer + 1) % 4;
      seen.add(first.value.length > 1 ? first.value : "number");
      expect(first.value).not.toBe("wild4");
      switch (first.value) {
        case "skip":
          expect(s.turn).toBe((s.dealer + 2) % 4);
          break;
        case "reverse":
          expect(s.direction).toBe(-1);
          expect(s.turn).toBe(s.dealer);
          break;
        case "draw2":
          expect(s.players[left]!.hand).toHaveLength(9);
          expect(s.turn).toBe((s.dealer + 2) % 4);
          break;
        case "wild":
          expect(s.pending).toEqual({ kind: "chooseColor", playerId: s.players[left]!.id });
          expect(s.turn).toBe(left);
          break;
        default:
          expect(s.turn).toBe(left);
      }
    }
    expect(seen).toEqual(new Set(["number", "skip", "reverse", "draw2", "wild"]));
  });
});

// ───────── playing cards ─────────

describe("playing", () => {
  it("allows matching colour or symbol, rejects others", () => {
    const s = position([[c("red", "3", "a"), c("blue", "7", "b"), c("green", "1", "x")], [c("red", "1")]], c("blue", "3"));
    expect(playableCardIds(s, "p0").sort()).toEqual(["a", "b"]);
    expect(() => act(s, "p0", { type: "play", cardId: "x" })).toThrow(/match/);
    expect(() => act(s, "p1", { type: "play", cardId: "x" })).toThrow(/turn/);
    const r = act(s, "p0", { type: "play", cardId: "a" });
    expect(r.state.currentColor).toBe("red");
    expect(r.state.turn).toBe(1);
  });

  it("requires a colour for wilds and sets it", () => {
    const s = position([[c(null, "wild", "w"), c("red", "1")], [c("red", "1")]], c("blue", "3"));
    expect(() => act(s, "p0", { type: "play", cardId: "w" })).toThrow(/colour/);
    const r = act(s, "p0", { type: "play", cardId: "w", color: "green" });
    expect(r.state.currentColor).toBe("green");
  });

  it("Skip skips the next player", () => {
    const s = position([[c("red", "skip", "k"), c("red", "1")], [c("red", "1")], [c("red", "1")]], c("red", "3"));
    expect(act(s, "p0", { type: "play", cardId: "k" }).state.turn).toBe(2);
  });

  it("Reverse flips direction with 3+ players", () => {
    const s = position([[c("red", "reverse", "r"), c("red", "1")], [c("red", "1")], [c("red", "1")]], c("red", "3"));
    const r = act(s, "p0", { type: "play", cardId: "r" }).state;
    expect(r.direction).toBe(-1);
    expect(r.turn).toBe(2);
  });

  it("Reverse acts like Skip with 2 players", () => {
    const s = position([[c("red", "reverse", "r"), c("red", "1")], [c("red", "1")]], c("red", "3"));
    expect(act(s, "p0", { type: "play", cardId: "r" }).state.turn).toBe(0);
  });

  it("Draw Two makes the next player draw 2 and lose their turn", () => {
    const s = position([[c("red", "draw2", "d"), c("red", "1")], [c("red", "1")], [c("red", "1")]], c("red", "3"));
    const r = act(s, "p0", { type: "play", cardId: "d" }).state;
    expect(r.players[1]!.hand).toHaveLength(3);
    expect(r.turn).toBe(2);
  });

  it("does not allow stacking Draw Two on Draw Two", () => {
    const s = position([[c("red", "draw2", "d"), c("red", "1")], [c("blue", "draw2", "e"), c("red", "1")], [c("red", "1")]], c("red", "3"));
    const r = act(s, "p0", { type: "play", cardId: "d" }).state;
    expect(() => act(r, "p1", { type: "play", cardId: "e" })).toThrow(/turn/);
  });
});

// ───────── drawing ─────────

describe("drawing", () => {
  it("passes the turn when the drawn card can't be played", () => {
    const s = position([[c("green", "1")], [c("red", "1")]], c("red", "3"));
    s.drawPile = [c("blue", "9", "drawn")];
    const r = act(s, "p0", { type: "draw" }).state;
    expect(r.players[0]!.hand).toHaveLength(2);
    expect(r.turn).toBe(1);
  });

  it("lets you play only the drawn card if it's playable, or keep it", () => {
    const s = position([[c("green", "1", "g"), c("green", "2")], [c("red", "1")]], c("red", "3"));
    s.drawPile = [c("red", "9", "drawn")];
    const r = act(s, "p0", { type: "draw" }).state;
    expect(r.pending).toEqual({ kind: "drawnPlayable", playerId: "p0", cardId: "drawn" });
    expect(r.turn).toBe(0);
    expect(() => act(r, "p0", { type: "draw" })).toThrow();
    expect(act(r, "p0", { type: "keep" }).state.turn).toBe(1);
    const played = act(r, "p0", { type: "play", cardId: "drawn" }).state;
    expect(played.discard.at(-1)!.id).toBe("drawn");
    expect(played.turn).toBe(1);
  });

  it("reshuffles the discard pile when the draw pile runs out", () => {
    const s = position([[c("green", "1")], [c("red", "1")]], c("red", "3"));
    s.discard = [c("blue", "4", "old1"), c("blue", "5", "old2"), c("red", "3", "top")];
    s.drawPile = [];
    const { state, events } = act(s, "p0", { type: "draw" });
    expect(events.some((e) => e.type === "reshuffle")).toBe(true);
    expect(state.discard.map((x) => x.id)).toEqual(["top"]);
    expect(state.drawPile).toHaveLength(1);
  });
});

// ───────── Wild Draw Four ─────────

describe("Wild Draw Four", () => {
  const setup = (offenderHasColor: boolean) =>
    position(
      [[c(null, "wild4", "w4"), offenderHasColor ? c("red", "8") : c("blue", "8")], [c("red", "1")], [c("red", "2")]],
      c("red", "3"),
    );

  it("accepting: next player draws 4 and is skipped", () => {
    let s = act(setup(true), "p0", { type: "play", cardId: "w4", color: "green" }).state;
    expect(s.pending?.kind).toBe("challenge");
    expect(s.turn).toBe(1);
    s = act(s, "p1", { type: "accept" }).state;
    expect(s.players[1]!.hand).toHaveLength(5);
    expect(s.turn).toBe(2);
  });

  it("successful challenge: offender draws 4, challenger plays", () => {
    let s = act(setup(true), "p0", { type: "play", cardId: "w4", color: "green" }).state;
    const r = act(s, "p1", { type: "challenge" });
    s = r.state;
    expect(r.events).toContainEqual({ type: "challenge", challengerId: "p1", offenderId: "p0", guilty: true });
    expect(s.players[0]!.hand).toHaveLength(5);
    expect(s.players[1]!.hand).toHaveLength(1);
    expect(s.turn).toBe(1);
    expect(s.currentColor).toBe("green");
  });

  it("failed challenge: challenger draws 6 and is skipped", () => {
    let s = act(setup(false), "p0", { type: "play", cardId: "w4", color: "green" }).state;
    s = act(s, "p1", { type: "challenge" }).state;
    expect(s.players[1]!.hand).toHaveLength(7);
    expect(s.turn).toBe(2);
  });

  it("only the next player can respond", () => {
    const s = act(setup(true), "p0", { type: "play", cardId: "w4", color: "green" }).state;
    expect(() => act(s, "p2", { type: "challenge" })).toThrow();
    expect(() => act(s, "p1", { type: "draw" })).toThrow();
  });
});

// ───────── last card call ─────────

describe("calling last card", () => {
  const two = () => position([[c("red", "1", "a"), c("red", "2", "b")], [c("blue", "1"), c("blue", "2")], [c("red", "5")]], c("red", "3"));

  it("forgetting to call can be caught for 2 cards", () => {
    let s = act(two(), "p0", { type: "play", cardId: "a" }).state;
    expect(s.vulnerableId).toBe("p0");
    s = act(s, "p2", { type: "catch", targetId: "p0" }).state;
    expect(s.players[0]!.hand).toHaveLength(3);
    expect(s.vulnerableId).toBeNull();
  });

  it("calling before playing protects you", () => {
    let s = act(two(), "p0", { type: "callLast" }).state;
    s = act(s, "p0", { type: "play", cardId: "a" }).state;
    expect(s.vulnerableId).toBeNull();
    expect(() => act(s, "p2", { type: "catch", targetId: "p0" })).toThrow(/late/);
  });

  it("a late call still counts if nobody caught you", () => {
    let s = act(two(), "p0", { type: "play", cardId: "a" }).state;
    s = act(s, "p0", { type: "callLast" }).state;
    expect(() => act(s, "p2", { type: "catch", targetId: "p0" })).toThrow(/late/);
  });

  it("the window closes once the next player acts", () => {
    let s = act(two(), "p0", { type: "play", cardId: "a" }).state;
    s = act(s, "p1", { type: "draw" }).state;
    expect(() => act(s, "p2", { type: "catch", targetId: "p0" })).toThrow(/late/);
  });

  it("can't call with 3+ cards", () => {
    const s = position([[c("red", "1"), c("red", "2"), c("red", "4")], [c("red", "1")]], c("red", "3"));
    expect(() => act(s, "p0", { type: "callLast" })).toThrow();
  });
});

// ───────── scoring ─────────

describe("ending a round", () => {
  it("scores opponents' cards to the winner", () => {
    const s = position(
      [[c("red", "1", "last")], [c(null, "wild"), c("blue", "7")], [c("green", "skip"), c("red", "2")]],
      c("red", "3"),
      { targetScore: 500 },
    );
    const { state, events } = act(s, "p0", { type: "play", cardId: "last" });
    expect(state.phase).toBe("roundOver");
    expect(state.players[0]!.score).toBe(50 + 7 + 20 + 2);
    expect(events).toContainEqual({ type: "roundOver", winnerId: "p0", points: 79 });
  });

  it("a final Draw Two still makes the next player draw, and those cards score", () => {
    const s = position([[c("red", "draw2", "last")], [c("blue", "7")]], c("red", "3"));
    s.drawPile = [c("blue", "5"), c("blue", "4")];
    const { state } = act(s, "p0", { type: "play", cardId: "last" });
    expect(state.players[1]!.hand).toHaveLength(3);
    expect(state.players[0]!.score).toBe(16);
  });

  it("reaching the target ends the game", () => {
    const s = position([[c("red", "1", "last")], [c(null, "wild")]], c("red", "3"), { targetScore: 100 });
    s.players[0]!.score = 60;
    const { state } = act(s, "p0", { type: "play", cardId: "last" });
    expect(state.phase).toBe("gameOver");
    expect(state.winnerId).toBe("p0");
  });

  it("the host can deal the next round with the next dealer", () => {
    let s = position([[c("red", "1", "last")], [c(null, "wild")]], c("red", "3"));
    s.dealer = 0;
    s = act(s, "p0", { type: "play", cardId: "last" }).state;
    s = act(s, "p0", { type: "nextRound" }).state;
    expect(s.phase).toBe("playing");
    expect(s.dealer).toBe(1);
    expect(s.round).toBe(2);
    expect(totalCards(s)).toBe(108);
  });
});

// ───────── players leaving ─────────

describe("players leaving", () => {
  it("removing the current player passes the turn and keeps all cards", () => {
    let s = started(3, 7);
    const before = totalCards(s);
    const current = s.players[s.turn]!.id;
    const host = s.hostId!;
    const target = current === host ? s.players.find((p) => p.id !== host)!.id : current;
    s = act(s, host, { type: "kick", targetId: target }).state;
    expect(s.players).toHaveLength(2);
    expect(totalCards(s)).toBe(before);
    expect(s.players[s.turn]).toBeDefined();
  });

  it("drops back to the lobby when only one player is left", () => {
    let s = started(2);
    s = act(s, "p1", { type: "leave" }).state;
    expect(s.phase).toBe("lobby");
    expect(s.hostId).toBe("p0");
  });

  it("no one can join mid-game", () => {
    expect(() => addPlayer(started(2), "new", "New")).toThrow(/in progress/);
  });
});

// ───────── hidden information ─────────

describe("views", () => {
  it("never shows other players' cards", () => {
    const s = started(3);
    const v = viewFor(s, "p1");
    expect(v.hand).toEqual(s.players[1]!.hand);
    expect(JSON.stringify(v)).not.toContain(s.players[0]!.hand[0]!.id);
    const events = redactEvents([{ type: "draw", playerId: "p0", count: 1, cards: [c("red", "1")] }], "p1");
    expect(events[0]).toEqual({ type: "draw", playerId: "p0", count: 1, cards: undefined });
  });
});

// ───────── random full games ─────────

function randomMove(s: GameState, rand: () => number): [string, Action] {
  const p = s.players[s.turn]!;
  if (s.pending?.kind === "chooseColor") return [p.id, { type: "chooseColor", color: COLORS[Math.floor(rand() * 4)]! }];
  if (s.pending?.kind === "challenge") return [p.id, { type: rand() < 0.5 ? "challenge" : "accept" }];
  const playable = playableCardIds(s, p.id);
  if (s.pending?.kind === "drawnPlayable" && rand() < 0.3) return [p.id, { type: "keep" }];
  if (playable.length) {
    const id = playable[Math.floor(rand() * playable.length)]!;
    return [p.id, { type: "play", cardId: id, color: COLORS[Math.floor(rand() * 4)]! }];
  }
  return [p.id, { type: "draw" }];
}

describe("full random games", () => {
  it("always keep 108 unique cards and finish", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const n = 2 + (seed % 9);
      let s = started(n, seed, 0);
      let r = seed;
      const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      let moves = 0;
      while (s.phase === "playing" && moves < 5000) {
        if (rand() < 0.2) {
          const who = s.players[Math.floor(rand() * n)]!;
          if (who.hand.length <= 2) {
            try {
              s = act(s, who.id, { type: "callLast" }).state;
            } catch {}
          }
        }
        if (s.vulnerableId && rand() < 0.5) {
          const catcher = s.players.find((p) => p.id !== s.vulnerableId)!;
          s = act(s, catcher.id, { type: "catch", targetId: s.vulnerableId }).state;
        }
        const [id, a] = randomMove(s, rand);
        s = act(s, id, a).state;
        moves++;
        const ids = new Set([...s.drawPile, ...s.discard, ...s.players.flatMap((p) => p.hand)].map((x) => x.id));
        expect(ids.size).toBe(108);
        expect(totalCards(s)).toBe(108);
        for (const p of s.players) {
          const v = viewFor(s, p.id);
          for (const id of v.playable) expect(v.hand.some((c) => c.id === id)).toBe(true);
        }
      }
      expect(s.phase).toBe("gameOver");
      expect(s.players.filter((p) => p.hand.length === 0).length).toBeGreaterThanOrEqual(1);
    }
  });
});

// ───────── computer players ─────────

import { botAction, botCatchers } from "./bot";

describe("computer players", () => {
  it("the host can add bots in the lobby, never mid-game", () => {
    let s = lobby(1);
    s = act(s, "p0", { type: "addBot" }).state;
    s = act(s, "p0", { type: "addBot" }).state;
    expect(s.players.map((p) => p.bot)).toEqual([false, true, true]);
    expect(new Set(s.players.map((p) => p.name)).size).toBe(3);
    s = act(s, "p0", { type: "start" }).state;
    expect(() => act(s, "p0", { type: "addBot" })).toThrow();
  });

  it("only the host can add bots", () => {
    expect(() => act(lobby(2), "p1", { type: "addBot" })).toThrow(/host/);
  });

  it("the host role never passes to a bot", () => {
    let s = lobby(2);
    s = act(s, "p0", { type: "addBot" }).state;
    s = act(s, "p0", { type: "leave" }).state;
    expect(s.hostId).toBe("p1");
    s = act(s, "p1", { type: "leave" }).state;
    expect(s.hostId).toBeNull();
  });

  it("never plays an illegal Wild Draw Four", () => {
    const s = position([[c(null, "wild4", "w4"), c("red", "8", "r8"), c("blue", "1")], [c("red", "1"), c("red", "2")]], c("red", "3"));
    for (let i = 0; i < 50; i++) {
      const a = botAction(s, "p0");
      expect(a).not.toMatchObject({ type: "play", cardId: "w4" });
    }
  });

  it("picks a colour it holds for wild cards", () => {
    const s = position([[c(null, "wild", "w"), c("green", "8"), c("green", "1"), c("blue", "1")], [c("red", "1")]], c("red", "3"));
    expect(botAction(s, "p0", () => 0.99)).toEqual({ type: "play", cardId: "w", color: "green" });
  });

  it("calls last card before playing its second-to-last card", () => {
    const s = position([[c("red", "8"), c("red", "1")], [c("red", "1")]], c("red", "3"));
    expect(botAction(s, "p0", () => 0.1)).toEqual({ type: "callLast" });
  });

  it("waits when it's not its turn", () => {
    const s = position([[c("red", "8")], [c("red", "1")]], c("red", "3"));
    expect(botAction(s, "p1")).toBeNull();
  });

  it("only bots other than the forgetful player can catch them", () => {
    let s = lobby(1);
    s = act(s, "p0", { type: "addBot" }).state;
    s = act(s, "p0", { type: "addBot" }).state;
    s.phase = "playing";
    s.vulnerableId = "bot-1";
    expect(botCatchers(s)).toEqual(["bot-2"]);
  });

  it("whole games played only by bots always finish with legal moves", () => {
    for (let seed = 1; seed <= 120; seed++) {
      let s = lobby(1, seed);
      const bots = 1 + (seed % 8);
      for (let b = 0; b < bots; b++) s = act(s, "p0", { type: "addBot" }).state;
      s = act(s, "p0", { type: "setTarget", score: 0 }).state;
      s = act(s, "p0", { type: "start" }).state;
      let r = seed;
      const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
      let moves = 0;
      while (s.phase === "playing" && moves < 3000) {
        const catcher = botCatchers(s)[0];
        if (catcher && rand() < 0.5) {
          s = act(s, catcher, { type: "catch", targetId: s.vulnerableId! }).state;
          continue;
        }
        const actor = s.players.find((p) => botAction(s, p.id, rand) !== null);
        expect(actor).toBeDefined();
        s = act(s, actor!.id, botAction(s, actor!.id, rand)!).state; // throws on an illegal move
        moves++;
        expect(totalCards(s)).toBe(108);
      }
      expect(s.phase).toBe("gameOver");
    }
  });
});
