import type { Card } from "@last-card/game-core";
import { motion, useMotionTemplate, useMotionValue, useSpring, type PanInfo } from "motion/react";
import { memo, useRef } from "react";
import type { Origin } from "../lib/choreo";
import type { Place } from "../lib/geometry";
import { CardBack, CardFace } from "./CardFace";

export const SPRING = { type: "spring", stiffness: 320, damping: 30, mass: 0.85 } as const;
const FLIP = { type: "spring", stiffness: 190, damping: 21 } as const;

interface Props {
  card: Card | null;
  place: Place;
  faceUp: boolean;
  cw: number;
  ch: number;
  origin?: Origin;
  state?: "playable" | "dim" | "selected" | null;
  label?: string;
  onTap?: (pointerType: string) => void;
  onHover?: (on: boolean) => void;
  onDragPlay?: () => void;
}

/**
 * One physical card. It keeps the same React key (its card id) wherever it is on the table,
 * so moving from the draw pile to a hand to the discard pile is a single continuous spring.
 */
export const CardSprite = memo(function CardSprite(p: Props) {
  const delay = useRef(p.origin?.delay ?? 0);
  const start = p.origin;
  const interactive = !!p.onTap;
  const pointerType = useRef("mouse");

  // Tilt toward the pointer, with a glare highlight that follows it.
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const gx = useMotionValue(50);
  const gy = useMotionValue(30);
  const srx = useSpring(rx, { stiffness: 260, damping: 20 });
  const sry = useSpring(ry, { stiffness: 260, damping: 20 });
  const glare = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,0.38), rgba(255,255,255,0) 55%)`;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 18);
    rx.set((0.5 - py) * 14);
    gx.set(px * 100);
    gy.set(py * 100);
  };
  const reset = () => {
    rx.set(0);
    ry.set(0);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y < -p.ch * 0.55 || info.velocity.y < -700) p.onDragPlay?.();
  };

  return (
    <motion.div
      className="sprite"
      style={{ width: p.cw, height: p.ch, left: -p.cw / 2, top: -p.ch / 2, zIndex: p.place.z }}
      initial={start ? { x: start.x, y: start.y, rotate: start.rotate, scale: start.scale } : false}
      animate={{ x: p.place.x, y: p.place.y, rotate: p.place.rotate, scale: p.place.scale }}
      transition={{ ...SPRING, delay: delay.current }}
      exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.25 } }}
      onAnimationComplete={() => (delay.current = 0)}
    >
      <motion.div
        className={`hit${interactive ? " is-interactive" : ""}${p.state ? ` is-${p.state}` : ""}`}
        style={{ rotateX: srx, rotateY: sry }}
        role={interactive ? "button" : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-label={p.label}
        drag={interactive && p.onDragPlay ? true : false}
        dragSnapToOrigin
        dragElastic={0.5}
        dragMomentum={false}
        whileDrag={{ scale: 1.08 }}
        onDragEnd={onDragEnd}
        onPointerDown={(e) => (pointerType.current = e.pointerType)}
        onPointerMove={interactive ? onMove : undefined}
        onHoverStart={() => p.onHover?.(true)}
        onHoverEnd={() => {
          reset();
          p.onHover?.(false);
        }}
        onFocus={() => p.onHover?.(true)}
        onBlur={() => p.onHover?.(false)}
        onTap={() => p.onTap?.(pointerType.current)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            p.onTap?.("keyboard");
          }
        }}
      >
        <motion.div
          className="flip"
          initial={{ rotateY: start?.faceDown ? 180 : p.faceUp ? 0 : 180 }}
          animate={{ rotateY: p.faceUp ? 0 : 180 }}
          transition={{ ...FLIP, delay: delay.current + 0.06 }}
        >
          <div className="flip__front">{p.card && <CardFace card={p.card} width={p.cw} />}</div>
          <div className="flip__back">
            <CardBack width={p.cw} />
          </div>
        </motion.div>
        {interactive && <motion.div className="glare" style={{ background: glare }} />}
      </motion.div>
    </motion.div>
  );
});

/** A face-down card that flies to another player and fades into their seat. */
export function GhostCard({ from, to, delay, cw, ch, onDone }: {
  from: Place;
  to: Place;
  delay: number;
  cw: number;
  ch: number;
  onDone: () => void;
}) {
  return (
    <motion.div
      className="sprite ghost"
      style={{ width: cw, height: ch, left: -cw / 2, top: -ch / 2, zIndex: 900 }}
      initial={{ x: from.x, y: from.y, rotate: from.rotate, scale: from.scale, opacity: 1 }}
      animate={{ x: to.x, y: to.y, rotate: to.rotate, scale: to.scale, opacity: [1, 1, 0] }}
      transition={{
        default: { type: "spring", stiffness: 210, damping: 26, delay },
        opacity: { duration: 0.55, times: [0, 0.75, 1], delay: delay + 0.05 },
      }}
      onAnimationComplete={onDone}
    >
      <CardBack width={cw} />
    </motion.div>
  );
}
