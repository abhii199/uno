import type { PlayerView } from "@last-card/game-core";
import { AnimatePresence, motion } from "motion/react";
import { hash, type Point } from "../lib/geometry";
import { SPRING } from "./Sprite";

const AVATAR_TONES = ["var(--red)", "var(--yellow)", "var(--green)", "var(--blue)"];

export function avatarTone(id: string) {
  return AVATAR_TONES[hash(id) % 4]!;
}

export function Avatar({ player, isTurn, size = 44 }: { player: PlayerView; isTurn: boolean; size?: number }) {
  return (
    <div className="avatar" style={{ width: size, height: size, background: avatarTone(player.id) }}>
      {player.bot ? (
        <svg className="avatar__bot" viewBox="0 0 24 24" aria-label="Computer player">
          <line x1="12" y1="2.5" x2="12" y2="6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="2.5" r="1.6" fill="currentColor" />
          <rect x="4" y="6" width="16" height="13" rx="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="9" cy="12" r="1.8" fill="currentColor" />
          <circle cx="15" cy="12" r="1.8" fill="currentColor" />
          <path d="M9.5 16h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ) : (
        <span>{player.name.slice(0, 1).toUpperCase()}</span>
      )}
      {isTurn && <motion.div layoutId="turn-ring" className="turn-ring" transition={SPRING} />}
    </div>
  );
}

function MiniFan({ count }: { count: number }) {
  const shown = Math.min(count, 9);
  return (
    <div className="minifan" aria-hidden>
      <AnimatePresence initial={false}>
        {Array.from({ length: shown }, (_, i) => {
          const rel = i - (shown - 1) / 2;
          return (
            <motion.i
              key={i}
              initial={{ opacity: 0, y: -14, scale: 0.6 }}
              animate={{ opacity: 1, y: Math.abs(rel) * 0.8, x: rel * 6, rotate: rel * 7, scale: 1 }}
              exit={{ opacity: 0, y: -18, scale: 0.6 }}
              transition={SPRING}
            />
          );
        })}
      </AnimatePresence>
    </div>
  );
}

interface SeatProps {
  player: PlayerView;
  at: Point;
  isTurn: boolean;
  showScore: boolean;
  catchable: boolean;
  canRemove: boolean;
  onCatch: () => void;
  onRemove: () => void;
}

export function Seat({ player, at, isTurn, showScore, catchable, canRemove, onCatch, onRemove }: SeatProps) {
  const last = player.handCount === 1;
  return (
    <motion.div
      className={`seat${player.connected ? "" : " is-away"}${last ? " is-last" : ""}`}
      style={{ x: "-50%", y: "-50%" }}
      initial={{ opacity: 0, scale: 0.8, left: at.x, top: at.y }}
      animate={{ opacity: 1, scale: 1, left: at.x, top: at.y }}
      transition={SPRING}
    >
      <MiniFan count={player.handCount} />
      <Avatar player={player} isTurn={isTurn} />
      <div className="seat__name">{player.name}</div>
      <div className="seat__meta">
        {player.handCount} {player.handCount === 1 ? "card" : "cards"}
        {showScore && <span className="seat__score">{player.score} pts</span>}
      </div>
      {!player.connected && <div className="seat__away">Away</div>}
      <AnimatePresence>
        {catchable && (
          <motion.button
            className="btn btn--catch"
            initial={{ scale: 0, rotate: -12 }}
            animate={{ scale: 1, rotate: -4 }}
            exit={{ scale: 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 18 }}
            onClick={onCatch}
          >
            Catch!
          </motion.button>
        )}
      </AnimatePresence>
      {canRemove && !player.connected && (
        <button className="btn btn--tiny" onClick={onRemove}>
          Remove
        </button>
      )}
    </motion.div>
  );
}
