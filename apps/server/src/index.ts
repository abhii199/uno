import { routePartykitRequest, Server, type Connection } from "partyserver";
import {
  addPlayer,
  applyAction,
  createGame,
  redactEvents,
  RuleError,
  setConnected,
  viewFor,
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

/**
 * One instance per room code. Holds the authoritative game, validates every move with
 * the shared rules engine and sends each player only what they are allowed to see.
 */
export class GameRoom extends Server<Env> {
  static options = { hibernate: true };

  game!: GameState;

  async onStart() {
    const saved = await this.ctx.storage.get<GameState>("game");
    this.game = saved ?? createGame(crypto.getRandomValues(new Uint32Array(1))[0]!);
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
    if ([...this.getConnections()].length === 0) {
      await this.ctx.storage.deleteAll();
      this.game = createGame(crypto.getRandomValues(new Uint32Array(1))[0]!);
    } else {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    }
  }

  private async commit(next: GameState, events: GameEvent[]) {
    this.game = next;
    await this.ctx.storage.put("game", next);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    for (const conn of this.getConnections<ConnState>()) this.sendState(conn, events);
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
