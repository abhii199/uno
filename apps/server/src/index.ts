import { routePartykitRequest, Server, type Connection } from "partyserver";
import {
  addPlayer,
  applyAction,
  botAction,
  botCatchers,
  createGame,
  redactEvents,
  RuleError,
  setConnected,
  viewFor,
  type Action,
  type ClientMessage,
  type GameEvent,
  type GameState,
  type ServerMessage,
} from "@last-card/game-core";

interface Env {
  GameRoom: DurableObjectNamespace<GameRoom>;
}

interface ConnState {
  playerId?: string;
}

/** Rooms nobody has touched for this long are wiped. */
const IDLE_MS = 24 * 60 * 60 * 1000;
/** How often a computer player catches someone who forgot to call their last card. */
const CATCH_CHANCE = 0.5;

/** The next move a computer player will make, and when. */
type BotPlan = { due: number; botId: string; catchTarget?: string };

/** Give people time to watch the last move land before a computer player answers it. */
function botDelay(events: GameEvent[]): number {
  let ms = 850 + Math.random() * 650;
  for (const e of events) {
    if (e.type === "deal") ms += 2600;
    if (e.type === "draw") ms += 110 * e.count;
    if (e.type === "challenge" || e.type === "reshuffle") ms += 700;
  }
  if (events.at(-1)?.type === "lastCall") ms = 450 + Math.random() * 200; // play right after calling it
  return ms;
}

/**
 * One instance per room code. Holds the authoritative game, validates every move with
 * the shared rules engine, sends each player only what they are allowed to see, and
 * plays for the computer players.
 */
export class GameRoom extends Server<Env> {
  static options = { hibernate: true };

  game!: GameState;
  touched = 0;
  botPlan: BotPlan | null = null;
  /** The last "forgot to call" moment a catch was decided for, and whether a bot will catch it. */
  catchDecision: { key: string; due: number | null } | null = null;

  async onStart() {
    const [saved, touched] = await Promise.all([
      this.ctx.storage.get<GameState>("game"),
      this.ctx.storage.get<number>("touched"),
    ]);
    this.game = saved ?? createGame(crypto.getRandomValues(new Uint32Array(1))[0]!);
    this.touched = touched ?? Date.now();
  }

  async onMessage(conn: Connection<ConnState>, raw: string | ArrayBuffer) {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return this.sendError(conn, "Bad message.");
    }

    try {
      if (msg.type === "hello") {
        const { playerId, name } = msg;
        if (typeof playerId !== "string" || playerId.length < 8 || playerId.length > 64)
          return this.sendError(conn, "Bad player id.");
        if (typeof name !== "string") return this.sendError(conn, "Bad name.");
        const r = addPlayer(this.game, playerId, name);
        conn.setState({ playerId });
        await this.commit(r.state, r.events);
        return;
      }
      if (msg.type === "action") {
        const playerId = conn.state?.playerId;
        if (!playerId) return this.sendError(conn, "Join the room first.");
        if (!msg.action || typeof msg.action !== "object") return this.sendError(conn, "Bad action.");
        const r = applyAction(this.game, playerId, msg.action);
        await this.commit(r.state, r.events);
        return;
      }
      this.sendError(conn, "Unknown message.");
    } catch (err) {
      if (err instanceof RuleError) return this.sendError(conn, err.message);
      console.error(err);
      this.sendError(conn, "Something went wrong on the server.");
      // Re-send the true state so the client can roll back anything it showed early.
      this.sendState(conn, []);
    }
  }

  async onClose(conn: Connection<ConnState>) {
    const playerId = conn.state?.playerId;
    if (!playerId) return;
    for (const other of this.getConnections<ConnState>()) {
      if (other.id !== conn.id && other.state?.playerId === playerId) return; // still open in another tab
    }
    if (!this.game.players.some((p) => p.id === playerId)) return;
    await this.commit(setConnected(this.game, playerId, false), []);
  }

  async onAlarm() {
    const now = Date.now();
    if (!this.botPlan) this.planBots([]); // the plan lives in memory; rebuild it after a sleep
    if (this.botPlan && this.botPlan.due <= now + 50) {
      await this.runBot(this.botPlan);
      return;
    }
    if (!this.botPlan && !this.anyoneOnline() && now - this.touched >= IDLE_MS) {
      await this.ctx.storage.deleteAll();
      this.game = createGame(crypto.getRandomValues(new Uint32Array(1))[0]!);
      return;
    }
    await this.armAlarm();
  }

  // ───────── computer players ─────────

  private humansOnline(): boolean {
    for (const c of this.getConnections<ConnState>()) {
      const p = this.game.players.find((x) => x.id === c.state?.playerId);
      if (p && !p.bot && c.readyState === 1) return true;
    }
    return false;
  }

  private anyoneOnline(): boolean {
    for (const c of this.getConnections()) if (c.readyState === 1) return true;
    return false;
  }

  /** Work out which computer player moves next. Bots wait while no person is connected. */
  private planBots(events: GameEvent[]) {
    this.botPlan = null;
    const g = this.game;
    if (g.phase !== "playing" || !g.players.some((p) => p.bot) || !this.humansOnline()) return;

    // Someone forgot to call their last card: decide once whether a bot notices.
    const catchers = botCatchers(g);
    if (catchers.length && g.vulnerableId) {
      const key = `${g.vulnerableId}:${g.discard.at(-1)?.id}`;
      if (this.catchDecision?.key !== key) {
        const catches = Math.random() < CATCH_CHANCE;
        this.catchDecision = { key, due: catches ? Date.now() + 900 + Math.random() * 900 : null };
      }
      if (this.catchDecision.due !== null) {
        const catcher = catchers[Math.floor(Math.random() * catchers.length)]!;
        this.botPlan = { due: this.catchDecision.due, botId: catcher, catchTarget: g.vulnerableId };
        return;
      }
    }

    const actor = g.players.find((p) => p.bot && botAction(g, p.id) !== null);
    if (actor) this.botPlan = { due: Date.now() + botDelay(events), botId: actor.id };
  }

  private async runBot(plan: BotPlan) {
    this.botPlan = null;
    if (!this.humansOnline()) return this.armAlarm();
    const action: Action | null = plan.catchTarget
      ? { type: "catch", targetId: plan.catchTarget }
      : botAction(this.game, plan.botId);
    if (plan.catchTarget) this.catchDecision = { key: this.catchDecision?.key ?? "", due: null };
    if (!action) {
      this.planBots([]);
      return this.armAlarm();
    }
    try {
      const r = applyAction(this.game, plan.botId, action);
      await this.commit(r.state, r.events);
    } catch (err) {
      if (!(err instanceof RuleError)) console.error(err);
      this.planBots([]); // the moment passed (e.g. someone called last card first)
      await this.armAlarm();
    }
  }

  private async armAlarm() {
    const at = Math.min(this.botPlan?.due ?? Infinity, this.touched + IDLE_MS);
    await this.ctx.storage.setAlarm(at);
  }

  // ───────── state ─────────

  private async commit(next: GameState, events: GameEvent[]) {
    this.game = next;
    this.touched = Date.now();
    await this.ctx.storage.put({ game: next, touched: this.touched });
    for (const conn of this.getConnections<ConnState>()) this.sendState(conn, events);
    this.planBots(events);
    await this.armAlarm();
  }

  private sendState(conn: Connection<ConnState>, events: GameEvent[]) {
    const playerId = conn.state?.playerId;
    if (!playerId) return;
    const msg: ServerMessage = {
      type: "state",
      view: viewFor(this.game, playerId),
      events: redactEvents(events, playerId),
    };
    conn.send(JSON.stringify(msg));
  }

  private sendError(conn: Connection, message: string) {
    const msg: ServerMessage = { type: "error", message };
    conn.send(JSON.stringify(msg));
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const routed = await routePartykitRequest(request, env as unknown as Record<string, unknown>);
    if (routed) return routed;
    if (new URL(request.url).pathname === "/") return new Response("Last Card server is running.");
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
