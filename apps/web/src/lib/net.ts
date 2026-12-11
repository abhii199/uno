import { PartySocket } from "partysocket";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, ClientMessage, GameEvent, GameView, ServerMessage } from "@last-card/game-core";

/** Game server address. Set VITE_SERVER_HOST on Vercel; locally it's the wrangler dev server. */
const HOST: string = (import.meta.env.VITE_SERVER_HOST || `${location.hostname}:8787`)
  .replace(/^(https?|wss?):\/\//, "")
  .replace(/\/+$/, "");

export interface Snapshot {
  view: GameView;
  events: GameEvent[];
  seq: number;
}

export type Status = "connecting" | "open" | "closed";

export function useRoom(room: string, playerId: string, name: string) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [error, setError] = useState<{ message: string; seq: number } | null>(null);
  const wsRef = useRef<PartySocket | null>(null);

  useEffect(() => {
    let seq = 0;
    const ws = new PartySocket({ host: HOST, party: "game-room", room: room.toLowerCase() });
    wsRef.current = ws;
    const hello: ClientMessage = { type: "hello", playerId, name };

    const onOpen = () => {
      setStatus("open");
      ws.send(JSON.stringify(hello)); // also re-sent on every reconnect to reclaim the seat
    };
    const onClose = () => setStatus("closed");
    const onMessage = (e: MessageEvent) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.type === "state") setSnap({ view: m.view, events: m.events, seq: ++seq });
      else setError({ message: m.message, seq: ++seq });
    };
    ws.addEventListener("open", onOpen);
    ws.addEventListener("close", onClose);
    ws.addEventListener("message", onMessage);
    return () => {
      ws.removeEventListener("open", onOpen);
      ws.removeEventListener("close", onClose);
      ws.removeEventListener("message", onMessage);
      ws.close();
      wsRef.current = null;
    };
  }, [room, playerId, name]);

  const send = useCallback((action: Action) => {
    const msg: ClientMessage = { type: "action", action };
    wsRef.current?.send(JSON.stringify(msg));
  }, []);

  return { snap, status, error, send };
}
