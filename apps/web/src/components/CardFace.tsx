import type { Card } from "@last-card/game-core";
import type { CSSProperties } from "react";

function SkipGlyph() {
  return (
    <svg viewBox="0 0 100 100" className="glyph">
      <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" strokeWidth="13" />
      <line x1="25" y1="75" x2="75" y2="25" stroke="currentColor" strokeWidth="13" strokeLinecap="round" />
    </svg>
  );
}

function ReverseGlyph() {
  return (
    <svg viewBox="0 0 100 100" className="glyph">
      <path d="M22 42 A30 30 0 0 1 74 30" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
      <path d="M78 58 A30 30 0 0 1 26 70" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
      <path d="M62 14 L84 30 L60 42 Z" fill="currentColor" />
      <path d="M38 86 L16 70 L40 58 Z" fill="currentColor" />
    </svg>
  );
}

/** Four overlapping petals, one per colour: the wild card mark. */
export function Pinwheel({ className = "pinwheel" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className}>
      <path d="M50 50 L50 8 A21 21 0 0 1 50 50 Z" fill="var(--red)" transform="rotate(0 50 50)" />
      <path d="M50 50 L50 8 A21 21 0 0 1 50 50 Z" fill="var(--yellow)" transform="rotate(90 50 50)" />
      <path d="M50 50 L50 8 A21 21 0 0 1 50 50 Z" fill="var(--green)" transform="rotate(180 50 50)" />
      <path d="M50 50 L50 8 A21 21 0 0 1 50 50 Z" fill="var(--blue)" transform="rotate(270 50 50)" />
      <circle cx="50" cy="50" r="6" fill="#FFF6E9" />
    </svg>
  );
}

function symbol(card: Card) {
  switch (card.value) {
    case "skip":
      return { small: <SkipGlyph />, big: <SkipGlyph /> };
    case "reverse":
      return { small: <ReverseGlyph />, big: <ReverseGlyph /> };
    case "draw2":
      return { small: "+2", big: "+2" };
    case "wild":
      return { small: <Pinwheel className="glyph" />, big: null };
    case "wild4":
      return { small: "+4", big: "+4" };
    default:
      return { small: card.value, big: card.value };
  }
}

export function CardFace({ card, width }: { card: Card; width: number }) {
  const { small, big } = symbol(card);
  const tone = card.color ?? "wild";
  const underline = card.value === "6" || card.value === "9";
  const style = { "--cw": `${width}px` } as CSSProperties;
  return (
    <div className={`face face--${tone} face--v-${card.value}`} style={style}>
      <div className="face__ink">
        <span className={`face__index${underline ? " is-under" : ""}`}>{small}</span>
        {card.color === null && <Pinwheel />}
        {big !== null && <span className={`face__big${underline ? " is-under" : ""}`}>{big}</span>}
      </div>
      <div className="face__sheen" />
    </div>
  );
}

export function CardBack({ width }: { width: number }) {
  const style = { "--cw": `${width}px` } as CSSProperties;
  return (
    <div className="back" style={style}>
      <div className="back__ink">
        <div className="back__bands">
          <i style={{ background: "var(--red)" }} />
          <i style={{ background: "var(--yellow)" }} />
          <i style={{ background: "var(--green)" }} />
          <i style={{ background: "var(--blue)" }} />
        </div>
        <span className="back__mark">Last Card</span>
      </div>
    </div>
  );
}
