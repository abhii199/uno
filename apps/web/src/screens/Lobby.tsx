import { TARGET_OPTIONS, type Action, type GameView } from "@last-card/game-core";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../components/Seat";
import { copyInvite, TopBar } from "../components/TopBar";
import { inviteLink, takeBotRequest } from "../lib/identity";
import type { Status } from "../lib/net";

const TILE_TONES = ["var(--red)", "var(--yellow)", "var(--green)", "var(--blue)"];

export function Lobby({ view, room, status, send, onLeave, error }: {
  view: GameView;
  room: string;
  status: Status;
  send: (a: Action) => void;
  onLeave: () => void;
  error: string | null;
}) {
  const isHost = view.hostId === view.me;
  const host = view.players.find((p) => p.id === view.hostId);
  const [copied, setCopied] = useState(false);
  const enough = view.players.length >= 2;
  const full = view.players.length >= 10;

  // "Play against the computer" from the home screen: fill the room once we're its host.
  const filled = useRef(false);
  useEffect(() => {
    if (filled.current || !isHost) return;
    filled.current = true;
    const wanted = takeBotRequest(room) - view.players.filter((p) => p.bot).length;
    for (let i = 0; i < wanted; i++) send({ type: "addBot" });
  }, [isHost, room, send, view.players]);

  return (
    <div className="lobby">
      <TopBar room={room} status={status} onLeave={onLeave} />
      <main className="lobby__main">
        <section className="lobby__code">
          <p className="muted">Room code</p>
          <div className="tiles" aria-label={room}>
            {room.split("").map((ch, i) => (
              <motion.span
                key={i}
                className="tile"
                style={{ background: TILE_TONES[i] }}
                initial={{ y: -40, rotate: -20, opacity: 0 }}
                animate={{ y: 0, rotate: (i - 1.5) * 4, opacity: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 20, delay: 0.06 * i }}
              >
                {ch}
              </motion.span>
            ))}
          </div>
          <button
            className="btn"
            onClick={async () => {
              if (await copyInvite(room)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }
            }}
          >
            {copied ? "Link copied" : "Copy invite link"}
          </button>
          <p className="lobby__link muted">{inviteLink(room)}</p>
        </section>

        <section className="lobby__players">
          <h2>
            Players <span className="muted">{view.players.length} of 10</span>
          </h2>
          <ul>
            <AnimatePresence initial={false}>
              {view.players.map((p) => (
                <motion.li
                  key={p.id}
                  layout
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: p.connected ? 1 : 0.5, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                >
                  <Avatar player={p} isTurn={false} size={36} />
                  <span className="lobby__name">
                    {p.name}
                    {p.id === view.me && <span className="muted"> (you)</span>}
                  </span>
                  {p.id === view.hostId && <span className="pill">Host</span>}
                  {p.bot && <span className="pill pill--bot">Computer</span>}
                  {!p.connected && <span className="pill pill--away">Away</span>}
                  {isHost && p.id !== view.me && (
                    <button className="btn btn--tiny btn--ghost" onClick={() => send({ type: "kick", targetId: p.id })}>
                      Remove
                    </button>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {isHost && !full && (
            <button className="btn btn--add" onClick={() => send({ type: "addBot" })}>
              + Add a computer player
            </button>
          )}
          {!enough && <p className="muted">You need at least one more player. Send friends the link, or add a computer player.</p>}

          <div className="lobby__settings">
            <h3>Play to</h3>
            <div className="segmented" role="radiogroup" aria-label="Points to win">
              {TARGET_OPTIONS.map((t) => (
                <button
                  key={t}
                  role="radio"
                  aria-checked={view.targetScore === t}
                  className={view.targetScore === t ? "is-on" : ""}
                  disabled={!isHost}
                  onClick={() => send({ type: "setTarget", score: t })}
                >
                  {view.targetScore === t && <motion.i layoutId="seg" className="segmented__thumb" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                  <span>{t === 0 ? "One round" : `${t} pts`}</span>
                </button>
              ))}
            </div>
          </div>

          {isHost ? (
            <motion.button className="btn btn--primary btn--big" disabled={!enough} onClick={() => send({ type: "start" })} whileTap={{ scale: 0.96 }}>
              Deal the cards
            </motion.button>
          ) : (
            <p className="lobby__wait">Waiting for {host?.name ?? "the host"} to deal</p>
          )}
          {error && <p className="error">{error}</p>}
        </section>

        <details className="rules">
          <summary>How to play</summary>
          <ul>
            <li>Match the top card by colour, number or symbol. Wild cards go on anything.</li>
            <li>Can't or don't want to play? Draw one card. If it fits, you may play it straight away.</li>
            <li>Skip makes the next player miss a turn. Reverse changes direction (with two players it works like Skip). Draw Two makes the next player draw 2 and miss their turn.</li>
            <li>Wild Draw Four is only allowed when you hold no card of the current colour. The next player can challenge it.</li>
            <li>Press "Last card!" before your second-to-last card leaves your hand. Get caught without it and you draw 2.</li>
            <li>Empty your hand to win the round and score the cards left in everyone else's hands: numbers at face value, action cards 20, wilds 50.</li>
          </ul>
        </details>
      </main>
    </div>
  );
}
