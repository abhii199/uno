export * from "./types";
export * from "./deck";
export * from "./engine";
export * from "./view";
export * from "./bot";

/** Messages the browser sends to the room. */
export type ClientMessage =
  | { type: "hello"; playerId: string; name: string }
  | { type: "action"; action: import("./types").Action };

/** Messages the room sends to each browser. */
export type ServerMessage =
  | { type: "state"; view: import("./types").GameView; events: import("./types").GameEvent[] }
  | { type: "error"; message: string };
