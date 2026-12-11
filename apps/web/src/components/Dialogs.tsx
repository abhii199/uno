import { COLORS, type Color, type GameView } from "@last-card/game-core";
import confetti from "canvas-confetti";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect } from "react";
import { COLOR_HEX, COLOR_NAME } from "../lib/geometry";
import { CardFace } from "./CardFace";
import { Avatar } from "./Seat";

const POP = { type: "spring", stiffness: 420, damping: 28 } as const;

function Scrim({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      className="scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(e) => e.target === e.currentTarget && onClose?.()}
    >
      {children}
    </motion.div>
  );
}

export function ColorPicker({ title, onPick, onCancel }: { title: string; onPick: (c: Color) => void; onCancel?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const i = ["1", "2", "3", "4"].indexOf(e.key);
      if (i >= 0) onPick(COLORS[i]!);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPick]);
  return (
    <Scrim onClose={onCancel}>
      <motion.div className="dialog dialog--picker" initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={POP}>
        <h2>{title}</h2>
        <div className="petals">
          {COLORS.map((c, i) => (
            <motion.button
              key={c}
              className="petal"
              style={{ background: COLOR_HEX[c] }}
              initial={{ scale: 0, rotate: -90 + i * 30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ ...POP, delay: 0.04 * i }}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => onPick(c)}
              autoFocus={i === 0}
            >
              {COLOR_NAME[c]}
            </motion.button>
          ))}
        </div>
        {onCancel && (
          <button className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </motion.div>
    </Scrim>
  );
}

export function ChallengeDialog({ offender, prevColor, onChallenge, onAccept }: {
  offender: string;
  prevColor: Color;
  onChallenge: () => void;
  onAccept: () => void;
}) {
  return (
    <Scrim>
      <motion.div className="dialog" initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={POP}>
        <h2>{offender} played a Wild Draw Four on you</h2>
        <p>
          It's only allowed if they had no{" "}
          <b style={{ color: COLOR_HEX[prevColor] }}>{COLOR_NAME[prevColor].toLowerCase()}</b> card. Challenge it: if
          they were bluffing they draw 4 and you play. If not, you draw 6.
        </p>
        <div className="dialog__actions">
          <button className="btn btn--primary" onClick={onAccept} autoFocus>
            Draw 4
          </button>
          <button className="btn btn--danger" onClick={onChallenge}>
            Challenge
          </button>
        </div>
      </motion.div>
    </Scrim>
  );
}

function CountUp({ to }: { to: number }) {
  const v = useMotionValue(0);
  const text = useTransform(v, (x) => `+${Math.round(x)}`);
  useEffect(() => {
    const c = animate(v, to, { duration: 1.1, ease: [0.2, 0.8, 0.2, 1], delay: 0.35 });
    return () => c.stop();
  }, [to, v]);
  return <motion.span className="countup">{text}</motion.span>;
}

export function ResultOverlay({ view, onNext }: { view: GameView; onNext: () => void }) {
  const r = view.roundResult;
  const gameOver = view.phase === "gameOver";
  const name = (id: string) => (id === view.me ? "You" : (view.players.find((p) => p.id === id)?.name ?? "Someone"));
  const host = view.players.find((p) => p.id === view.hostId);
  const isHost = view.hostId === view.me;
  const target = view.targetScore;

  useEffect(() => {
    if (!gameOver) return;
    const colors = Object.values(COLOR_HEX);
    const fire = (x: number) => confetti({ particleCount: 90, spread: 70, startVelocity: 48, origin: { x, y: 0.75 }, colors, disableForReducedMotion: true });
    fire(0.25);
    const t = setTimeout(() => fire(0.75), 250);
    return () => clearTimeout(t);
  }, [gameOver]);

  if (!r) return null;
  const ranked = [...view.players].sort((a, b) => b.score - a.score);
  const title = gameOver
    ? `${name(view.winnerId!)} ${view.winnerId === view.me ? "win" : "wins"} the game`
    : `${name(r.winnerId)} ${r.winnerId === view.me ? "win" : "wins"} the round`;

  return (
    <Scrim>
      <motion.div className="dialog dialog--result" initial={{ scale: 0.85, y: 30 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={POP}>
        <h2>{title}</h2>
        <p className="result__points">
          <CountUp to={r.points} /> points from the cards left in other hands
        </p>

        <div className="result__hands">
          {r.hands.map((h, i) => (
            <motion.div key={h.playerId} className="result__hand" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.08 }}>
              <span className="result__who">{name(h.playerId)}</span>
              <div className="result__cards">
                {h.cards.length === 0 ? (
                  <em>No cards</em>
                ) : (
                  h.cards.map((c, j) => (
                    <motion.div key={c.id} className="result__card" initial={{ y: 20, opacity: 0, rotate: -10 }} animate={{ y: 0, opacity: 1, rotate: (j % 3) - 1 }} transition={{ ...POP, delay: 0.3 + i * 0.08 + j * 0.03 }}>
                      <CardFace card={c} width={36} />
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          ))}
        </div>

        {target > 0 && (
          <div className="scoreboard">
            {ranked.map((p) => (
              <div key={p.id} className="scoreboard__row">
                <Avatar player={p} isTurn={false} size={26} />
                <span className="scoreboard__name">{name(p.id)}</span>
                <div className="scoreboard__bar">
                  <motion.i initial={{ width: 0 }} animate={{ width: `${Math.min(100, (p.score / target) * 100)}%` }} transition={{ duration: 1, delay: 0.5, ease: [0.2, 0.8, 0.2, 1] }} />
                </div>
                <span className="scoreboard__pts">{p.score}</span>
              </div>
            ))}
            <p className="scoreboard__note">First to {target} wins.</p>
          </div>
        )}

        <div className="dialog__actions">
          {isHost ? (
            <button className="btn btn--primary" onClick={onNext} autoFocus>
              {gameOver ? "Play again" : "Deal next round"}
            </button>
          ) : (
            <p className="muted">
              Waiting for {host?.name ?? "the host"} to {gameOver ? "start a new game" : "deal"}
            </p>
          )}
        </div>
      </motion.div>
    </Scrim>
  );
}
