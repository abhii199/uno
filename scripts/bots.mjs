// Test helper: joins a room with computer players that make legal moves.
// Usage: node scripts/bots.mjs ROOM [count] [host]
// Example: node scripts/bots.mjs KQZT 2

const [, , roomArg, countArg = "2", host = "localhost:8787"] = process.argv;
if (!roomArg) {
  console.error("Usage: node scripts/bots.mjs ROOM [count] [host]");
  process.exit(1);
}
const room = roomArg.toLowerCase();
const proto = host.startsWith("localhost") || host.startsWith("127.") ? "ws" : "wss";
const NAMES = ["Robo Rita", "Bolt", "Cog", "Dyna", "Echo", "Fizz", "Gizmo", "Hex", "Ion"];
const COLORS = ["red", "yellow", "green", "blue"];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function bot(i) {
  const id = `bot-${room}-${i}-xxxxxxxx`;
  const ws = new WebSocket(`${proto}://${host}/parties/game-room/${room}`);
  let busy = false;
  const send = (action) => ws.send(JSON.stringify({ type: "action", action }));

  ws.onopen = () => ws.send(JSON.stringify({ type: "hello", playerId: id, name: NAMES[i % NAMES.length] }));
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "error") return console.log(`${NAMES[i]}: ${m.message}`);
    const v = m.view;
    if (busy || v.phase !== "playing") return;

    // Sometimes catch a player who forgot to call their last card.
    if (v.vulnerableId && v.vulnerableId !== id && Math.random() < 0.35) {
      busy = true;
      await pause(900 + Math.random() * 1200);
      busy = false;
      return send({ type: "catch", targetId: v.vulnerableId });
    }
    if (v.turnPlayerId !== id && !(v.pending?.kind === "challenge" && v.pending.victimId === id)) return;

    busy = true;
    await pause(900 + Math.random() * 700);
    busy = false;
    const favourite = () => {
      const counts = Object.fromEntries(COLORS.map((c) => [c, 0]));
      v.hand.forEach((c) => c.color && counts[c.color]++);
      return COLORS.sort((a, b) => counts[b] - counts[a])[0];
    };
    if (v.pending?.kind === "chooseColor") return send({ type: "chooseColor", color: favourite() });
    if (v.pending?.kind === "challenge") return send({ type: Math.random() < 0.3 ? "challenge" : "accept" });
    if (v.hand.length === 2 && v.playable.length && Math.random() < 0.7) send({ type: "callLast" });
    if (v.playable.length) {
      const pick = v.playable[Math.floor(Math.random() * v.playable.length)];
      const card = v.hand.find((c) => c.id === pick);
      if (!card) {
        console.log("MISMATCH", JSON.stringify({ pick, playable: v.playable, hand: v.hand.map((c) => c.id) }));
        return;
      }
      return send({ type: "play", cardId: card.id, color: card.color ? undefined : favourite() });
    }
    if (v.pending?.kind === "drawnPlayable") return send({ type: "keep" });
    send({ type: "draw" });
  };
  ws.onclose = () => console.log(`${NAMES[i]} disconnected`);
}

const n = Number(countArg);
for (let i = 0; i < n; i++) bot(i);
console.log(`${n} bot(s) joined room ${room.toUpperCase()}. Ctrl+C to stop.`);
