import { AnimatePresence, motion } from "motion/react";
import type { Fx } from "../lib/choreo";

/** How long each effect stays on screen, in ms. */
export const LIFETIME: Record<Fx["kind"], number> = { stamp: 900, badge: 1300, banner: 1700, ripple: 900, shake: 0 };

function Item({ fx, bannerY }: { fx: Fx; bannerY: number }) {
  switch (fx.kind) {
    case "ripple":
      return (
        <motion.div
          className="fx-ripple"
          style={{ left: fx.at.x, top: fx.at.y, borderColor: fx.color }}
          initial={{ scale: 0.4, opacity: 0.9 }}
          animate={{ scale: 3.2, opacity: 0 }}
          transition={{ duration: 0.8, ease: [0.2, 0.7, 0.3, 1] }}
        />
      );
    case "stamp":
      return (
        <motion.div
          className="fx-stamp"
          style={{ left: fx.at.x, top: fx.at.y }}
          initial={{ scale: 2.2, opacity: 0, rotate: -25 }}
          animate={{ scale: 1, opacity: 1, rotate: -8 }}
          exit={{ scale: 0.6, opacity: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 22 }}
        >
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" strokeWidth="12" />
            <line x1="25" y1="75" x2="75" y2="25" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
          </svg>
        </motion.div>
      );
    case "badge":
      return (
        <motion.div
          className={`fx-badge fx-badge--${fx.tone}`}
          style={{ left: fx.at.x, top: fx.at.y }}
          initial={{ y: 0, scale: 0.3, opacity: 0 }}
          animate={{ y: -56, scale: 1, opacity: 1 }}
          exit={{ y: -80, opacity: 0, transition: { duration: 0.3 } }}
          transition={{ type: "spring", stiffness: 380, damping: 16 }}
        >
          <span>{fx.text}</span>
        </motion.div>
      );
    case "banner":
      return (
        <motion.div
          className="fx-banner"
          style={{ top: bannerY }}
          initial={{ y: 16, scale: 0.85, opacity: 0, rotate: -2 }}
          animate={{ y: 0, scale: 1, opacity: 1, rotate: -1.5 }}
          exit={{ y: -12, opacity: 0, transition: { duration: 0.25 } }}
          transition={{ type: "spring", stiffness: 420, damping: 24 }}
        >
          <div className="fx-banner__card">
            <strong>{fx.text}</strong>
            {fx.sub && <span>{fx.sub}</span>}
          </div>
        </motion.div>
      );
    default:
      return null;
  }
}

export function FxLayer({ items, bannerY }: { items: Fx[]; bannerY: number }) {
  // Only the newest banner shows; older ones give way.
  const lastBanner = [...items].reverse().find((f) => f.kind === "banner");
  const visible = items.filter((f) => f.kind !== "banner" || f === lastBanner);
  return (
    <div className="fx-layer" aria-live="polite">
      <AnimatePresence>
        {visible.map((f) => (
          <Item key={f.id} fx={f} bannerY={bannerY} />
        ))}
      </AnimatePresence>
    </div>
  );
}
