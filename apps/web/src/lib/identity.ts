const ID_KEY = "lc:id";
const NAME_KEY = "lc:name";

/** A random id kept in this browser so a refreshed tab gets its seat back. */
export function getPlayerId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

export function getName(): string {
  return localStorage.getItem(NAME_KEY) ?? "";
}

export function saveName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim().slice(0, 16));
}

// No vowels or look-alike letters, so codes are easy to read out and never spell words.
const CODE_LETTERS = "BCDFGHJKLMNPRSTVWXZ";

export function newRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}

const AUTO_BOTS_KEY = "lc:autobots";

/** Remember to fill a new room with computer players once we're in its lobby. */
export function requestBots(code: string, count: number) {
  sessionStorage.setItem(AUTO_BOTS_KEY, `${code}:${count}`);
}

/** How many computer players were asked for in this room (read once). */
export function takeBotRequest(code: string): number {
  const raw = sessionStorage.getItem(AUTO_BOTS_KEY);
  if (!raw) return 0;
  const [room, count] = raw.split(":");
  if (room !== code) return 0;
  sessionStorage.removeItem(AUTO_BOTS_KEY);
  return Number(count) || 0;
}

export function inviteLink(code: string): string {
  return `${location.origin}${location.pathname}#${code}`;
}
