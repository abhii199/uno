import type { Card } from "@last-card/game-core";
import { motion } from "motion/react";
import { useState } from "react";
import { CardFace } from "../components/CardFace";
import { getName, newRoomCode, normalizeCode, requestBots, saveName } from "../lib/identity";

const HERO: Card[] = [
  { id: "h1", color: "blue", value: "2" },
  { id: "h2", color: "yellow", value: "skip" },
  { id: "h3", color: "red", value: "7" },
  { id: "h4", color: "green", value: "reverse" },
  { id: "h5", color: null, value: "wild4" },
];

export function Home({ initialCode, onEnter }: { initialCode?: string; onEnter: (code: string) => void }) {
  const [name, setName] = useState(getName());
  const [code, setCode] = useState(initialCode ?? "");
  const [joining, setJoining] = useState(!!initialCode);
  const [problem, setProblem] = useState<string | null>(null);
  const cw = Math.min(118, Math.max(78, window.innerWidth / 6));

  const go = (roomCode: string, bots = 0) => {
    if (!name.trim()) {
      setProblem("Add your name so friends know who you are.");
      return;
    }
    if (roomCode.length !== 4) {
      setProblem("Room codes have 4 letters.");
      return;
    }
    saveName(name);
    if (bots) requestBots(roomCode, bots);
    onEnter(roomCode);
  };

  return (
    <div className="home">
      <div className="hero" style={{ height: cw * 1.42 + 40 }}>
        {HERO.map((c, i) => {
          const rel = i - 2;
          return (
            <motion.div
              key={c.id}
              className="hero__card"
              style={{ width: cw, height: cw * 1.42, marginLeft: -cw / 2 }}
              initial={{ y: 60, rotate: 0, x: 0, opacity: 0 }}
              animate={{ y: Math.abs(rel) * 10, rotate: rel * 11, x: rel * cw * 0.52, opacity: 1 }}
              transition={{ type: "spring", stiffness: 170, damping: 17, delay: 0.15 + Math.abs(rel) * 0.07 }}
              whileHover={{ y: Math.abs(rel) * 10 - 18, transition: { type: "spring", stiffness: 400, damping: 20 } }}
            >
              <CardFace card={c} width={cw} />
            </motion.div>
          );
        })}
      </div>

      <motion.h1 className="wordmark" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>
        Last Card
      </motion.h1>
      <p className="tagline">Make a room, share the code, play with friends. No one around? Play against the computer.</p>

      <form
        className="home__form"
        onSubmit={(e) => {
          e.preventDefault();
          if (joining) go(normalizeCode(code));
          else go(newRoomCode());
        }}
      >
        <label className="field">
          <span>Your name</span>
          <input
            value={name}
            maxLength={16}
            autoComplete="nickname"
            placeholder="e.g. Priya"
            autoFocus={!name}
            onChange={(e) => {
              setName(e.target.value);
              setProblem(null);
            }}
          />
        </label>

        {joining ? (
          <>
            <label className="field">
              <span>Room code</span>
              <input
                className="code-input"
                value={code}
                placeholder="ABCD"
                inputMode="text"
                autoCapitalize="characters"
                onChange={(e) => {
                  setCode(normalizeCode(e.target.value));
                  setProblem(null);
                }}
              />
            </label>
            <button className="btn btn--primary btn--big" type="submit">
              Join room
            </button>
            {!initialCode && (
              <button type="button" className="btn btn--ghost" onClick={() => setJoining(false)}>
                Make a new room instead
              </button>
            )}
          </>
        ) : (
          <>
            <button className="btn btn--primary btn--big" type="submit">
              Create a room
            </button>
            <button type="button" className="btn" onClick={() => go(newRoomCode(), 3)}>
              Play against the computer
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setJoining(true)}>
              Join with a code
            </button>
          </>
        )}
        {problem && <p className="error">{problem}</p>}
      </form>
    </div>
  );
}
