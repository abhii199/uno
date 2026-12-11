import type { Action, Card, Color, GameView } from "@last-card/game-core";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CardBack } from "../components/CardFace";
import { ChallengeDialog, ColorPicker, ResultOverlay } from "../components/Dialogs";
import { FxLayer, LIFETIME } from "../components/FxLayer";
import { Avatar, Seat } from "../components/Seat";
import { CardSprite, GhostCard } from "../components/Sprite";
import { TopBar } from "../components/TopBar";
import { choreograph, type Choreo, type Fx, type Ghost } from "../lib/choreo";
import { cardLabel, COLOR_HEX, computeGeo, discardPlace, handLayout, sortHand } from "../lib/geometry";
import type { Snapshot, Status } from "../lib/net";
import { sfx } from "../lib/sfx";

function useViewport() {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

function statusLine(view: GameView): string {
  if (view.phase !== "playing") return "";
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "Someone";
  const p = view.pending;
  if (p?.kind === "chooseColor") return p.playerId === view.me ? "Pick the starting colour" : `${name(p.playerId)} is picking the colour`;
  if (p?.kind === "challenge") return p.victimId === view.me ? "Challenge or draw 4?" : `${name(p.victimId)} is deciding whether to challenge`;
  if (p?.kind === "drawnPlayable") return p.playerId === view.me ? "You can play the card you drew, or keep it" : `${name(p.playerId)} drew a card`;
  if (view.turnPlayerId === view.me) return view.playable.length ? "Your turn" : "No match. Draw a card";
  return `${name(view.turnPlayerId!)}'s turn`;
}

interface Props {
  snap: Snapshot;
  status: Status;
  error: { message: string; seq: number } | null;
  send: (a: Action) => void;
  room: string;
  onLeave: () => void;
}

export function Table({ snap, status, error, send, room, onLeave }: Props) {
  const { view } = snap;
  const me = view.me;
  const size = useViewport();
  const playerKey = view.players.map((p) => p.id).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => computeGeo(size.w, size.h, view.players, me), [size.w, size.h, playerKey, me]);

  // Work out each snapshot's choreography during render, so new cards mount at their starting point.
  const choreoRef = useRef<{ seq: number; c: Choreo } | null>(null);
  if (choreoRef.current?.seq !== snap.seq) choreoRef.current = { seq: snap.seq, c: choreograph(snap.events, view, geo) };
  const choreo = choreoRef.current.c;

  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [fx, setFx] = useState<Fx[]>([]);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [pending, setPending] = useState<{ cardId: string; at: number } | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [stage, animateStage] = useAnimate();
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = useCallback((sec: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, sec * 1000);
    timers.current.add(t);
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Play this snapshot's sounds and effects once.
  const processed = useRef(-1);
  useLayoutEffect(() => {
    if (processed.current === snap.seq) return;
    processed.current = snap.seq;
    if (choreo.ghosts.length) setGhosts((g) => [...g, ...choreo.ghosts]);
    for (const q of choreo.cues) later(q.delay, () => sfx[q.sound]());
    for (const f of choreo.fx) {
      later(f.delay, () => {
        if (f.kind === "shake") {
          if (stage.current) void animateStage(stage.current, { x: [0, -12, 10, -7, 4, 0] }, { duration: 0.45 });
          return;
        }
        setFx((list) => [...list, f]);
        later(LIFETIME[f.kind] / 1000, () => setFx((list) => list.filter((x) => x.id !== f.id)));
      });
    }
  }, [snap.seq, choreo, later, animateStage, stage]);

  // A turn chime when it comes round to you.
  const myTurn = view.phase === "playing" && view.turnPlayerId === me;
  useEffect(() => {
    if (myTurn) later(Math.max(0.2, choreo.settle - 0.3), () => sfx.turn());
  }, [myTurn, snap.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Results wait until the last card has landed.
  const over = view.phase === "roundOver" || view.phase === "gameOver";
  useEffect(() => {
    if (!over) return setShowResult(false);
    const t = setTimeout(() => setShowResult(true), Math.max(600, choreo.settle * 1000 + 300));
    return () => clearTimeout(t);
  }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  // Optimistic play: the card leaves your hand at once; if the server says no, it springs back.
  useEffect(() => {
    if (pending && !view.hand.some((c) => c.id === pending.cardId)) setPending(null);
  }, [snap.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  const errorAtMount = useRef(error?.seq);
  useEffect(() => {
    if (!error || error.seq === errorAtMount.current) return; // only errors that arrive while at the table
    setPending(null);
    setToast({ text: error.message, id: error.seq });
    sfx.nope();
  }, [error?.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), 5000);
    return () => clearTimeout(t);
  }, [pending]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const self = view.players.find((p) => p.id === me)!;
  const isHost = view.hostId === me;
  const hand = useMemo(() => sortHand(view.hand).filter((c) => c.id !== pending?.cardId), [view.hand, pending]);
  const hoverIdx = hand.findIndex((c) => c.id === (picking ?? hoverId));
  const places = handLayout(geo, hand.length, hoverIdx >= 0 ? hoverIdx : null);
  const playable = new Set(view.playable);
  const canAct = myTurn && !view.pending;

  let pile = view.discardTop;
  const pendingCard = pending ? view.hand.find((c) => c.id === pending.cardId) : undefined;
  if (pendingCard) pile = [...pile, pendingCard];
  pile = pile.slice(-8);

  const play = useCallback(
    (card: Card, color?: Color) => {
      setPicking(null);
      setHoverId(null);
      setPending({ cardId: card.id, at: Date.now() });
      sfx.flick();
      send({ type: "play", cardId: card.id, color });
    },
    [send],
  );

  const tryPlay = (card: Card) => {
    if (!playable.has(card.id)) {
      sfx.nope();
      setToast({
        text: !myTurn ? "Wait for your turn" : view.pending ? "Finish the current step first" : "That card doesn't match",
        id: Date.now(),
      });
      return;
    }
    if (card.color === null) {
      setPicking(card.id);
      return;
    }
    play(card);
  };

  const onTapCard = (card: Card, pointerType: string) => {
    // On touch screens the first tap lifts a card and the second plays it.
    if (pointerType === "touch" && hoverId !== card.id) {
      setHoverId(card.id);
      return;
    }
    tryPlay(card);
  };

  const draw = () => {
    if (!canAct) return;
    send({ type: "draw" });
  };

  const drawnId = view.pending?.kind === "drawnPlayable" && view.pending.playerId === me ? view.pending.cardId : undefined;
  const showCall = view.phase === "playing" && self.saidLastCard === false && view.hand.length <= 2 && view.hand.length > 0;
  const urgentCall = view.vulnerableId === me || (myTurn && view.hand.length === 2);
  const tableColor = view.currentColor;
  const status_ = statusLine(view);
  const pickingCard = picking ? view.hand.find((c) => c.id === picking) : undefined;

  return (
    <motion.div className={`table${geo.compact ? " is-compact" : ""}`} ref={stage}>
      {/* Table light takes on the colour in play. */}
      <div className="table__glow">
        {(["red", "yellow", "green", "blue"] as const).map((c) => (
          <motion.div
            key={c}
            className="table__glow-layer"
            style={{ background: `radial-gradient(ellipse 60% 52% at 50% ${(geo.center.y / geo.h) * 100}%, ${COLOR_HEX[c]}55, transparent 70%)` }}
            animate={{ opacity: tableColor === c ? 1 : 0 }}
            transition={{ duration: 0.9, ease: "easeInOut" }}
          />
        ))}
      </div>

      <TopBar room={room} status={status} onLeave={onLeave} inGame />

      {/* Direction of play */}
      <motion.div
        key={view.direction}
        className={`direction direction--${view.direction === 1 ? "cw" : "ccw"}`}
        style={{ left: geo.center.x, top: geo.center.y, width: geo.cw * 3.4, height: geo.cw * 3.4, x: "-50%", y: "-50%" }}
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 18 }}
        aria-label={view.direction === 1 ? "Play goes clockwise" : "Play goes counter-clockwise"}
      >
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" />
          {[0, 120, 240].map((a) => (
            <path key={a} d="M50 1.5 l5 3.5 -5 3.5" transform={`rotate(${a} 50 50)`} />
          ))}
        </svg>
      </motion.div>

      {/* Draw pile */}
      <button
        className={`deck${canAct ? " is-ready" : ""}${canAct && view.playable.length === 0 ? " is-hint" : ""}`}
        style={{ left: geo.draw.x - geo.cw / 2, top: geo.draw.y - geo.ch / 2, width: geo.cw, height: geo.ch }}
        onClick={draw}
        disabled={!canAct}
        aria-label={`Draw a card (${view.drawCount} left)`}
      >
        {[2, 1, 0].map((i) => (
          <div key={i} className="deck__card" style={{ transform: `translate(${-i * 1.5}px, ${-i * 2}px)`, opacity: view.drawCount > i ? 1 : 0.25 }}>
            <CardBack width={geo.cw} />
          </div>
        ))}
      </button>

      {/* Every card on the table */}
      <div className="cards">
        <AnimatePresence>
          {pile.map((c, i) => (
            <CardSprite key={c.id} card={c} place={discardPlace(geo, c.id, i)} faceUp cw={geo.cw} ch={geo.ch} origin={choreo.origins.get(c.id)} />
          ))}
          {hand.map((c, i) => {
            const place = { ...places[i]! };
            const ok = playable.has(c.id);
            if (canAct && ok && hoverIdx !== i) place.y -= geo.ch * 0.08;
            if (drawnId === c.id) place.y -= geo.ch * 0.22;
            return (
              <CardSprite
                key={c.id}
                card={c}
                place={place}
                faceUp
                cw={geo.cw}
                ch={geo.ch}
                origin={choreo.origins.get(c.id)}
                state={picking === c.id ? "selected" : myTurn ? (ok ? "playable" : "dim") : null}
                label={cardLabel(c)}
                onTap={(pt) => onTapCard(c, pt)}
                onHover={(on) => setHoverId((h) => (on ? c.id : h === c.id ? null : h))}
                onDragPlay={() => tryPlay(c)}
              />
            );
          })}
        </AnimatePresence>
        {ghosts.map((g) => (
          <GhostCard
            key={g.key}
            from={g.from}
            to={g.to}
            delay={g.delay}
            cw={geo.cw}
            ch={geo.ch}
            onDone={() => setGhosts((list) => list.filter((x) => x.key !== g.key))}
          />
        ))}
      </div>

      {/* Opponents */}
      {view.players
        .filter((p) => p.id !== me)
        .map((p) => (
          <Seat
            key={p.id}
            player={p}
            at={geo.seats.get(p.id) ?? geo.center}
            isTurn={view.turnPlayerId === p.id}
            showScore={view.targetScore > 0}
            catchable={view.vulnerableId === p.id}
            canRemove={isHost}
            onCatch={() => send({ type: "catch", targetId: p.id })}
            onRemove={() => confirm(`Remove ${p.name} from the game? Their cards go back in the deck.`) && send({ type: "kick", targetId: p.id })}
          />
        ))}

      {/* You */}
      <div className="plate" style={{ left: geo.mePlate.x, top: geo.mePlate.y }}>
        <Avatar player={self} isTurn={myTurn} size={geo.compact ? 34 : 44} />
        <div>
          <div className="plate__name">You</div>
          {view.targetScore > 0 && <div className="plate__score">{self.score} pts</div>}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={status_}
          className={`status${myTurn ? " is-mine" : ""}`}
          style={{ left: geo.center.x, top: geo.center.y + geo.ch * 0.5 + 30 }}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
        >
          {status_}
        </motion.div>
      </AnimatePresence>

      {/* Actions above your hand */}
      <div className="actions" style={{ bottom: geo.h - geo.handY + geo.ch * 0.5 + (geo.compact ? 12 : 30) }}>
        <AnimatePresence>
          {drawnId && (
            <motion.div key="drawn" className="actions__group" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}>
              <button
                className="btn btn--primary"
                onClick={() => {
                  const c = view.hand.find((x) => x.id === drawnId);
                  if (c) tryPlay(c);
                }}
              >
                Play it
              </button>
              <button className="btn" onClick={() => send({ type: "keep" })}>
                Keep it
              </button>
            </motion.div>
          )}
          {showCall && (
            <motion.button
              key="call"
              className={`btn btn--call${urgentCall ? " is-urgent" : ""}`}
              initial={{ scale: 0, rotate: -10 }}
              animate={{ scale: 1, rotate: -3 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 17 }}
              whileTap={{ scale: 0.9 }}
              onClick={() => send({ type: "callLast" })}
            >
              Last card!
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <FxLayer items={fx} bannerY={Math.max(56, geo.center.y - geo.ch * 0.5 - 70)} />

      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} className="toast" role="status" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}>
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pickingCard && (
          <ColorPicker key="pick" title="Choose the next colour" onPick={(c) => play(pickingCard, c)} onCancel={() => setPicking(null)} />
        )}
        {view.pending?.kind === "chooseColor" && view.pending.playerId === me && (
          <ColorPicker key="start-pick" title="The first card is wild. Choose the starting colour" onPick={(c) => send({ type: "chooseColor", color: c })} />
        )}
        {view.pending?.kind === "challenge" && view.pending.victimId === me && (
          <ChallengeDialog
            key="challenge"
            offender={view.players.find((p) => p.id === (view.pending as { offenderId: string }).offenderId)?.name ?? "Someone"}
            prevColor={view.pending.prevColor}
            onAccept={() => send({ type: "accept" })}
            onChallenge={() => send({ type: "challenge" })}
          />
        )}
        {over && showResult && <ResultOverlay key="result" view={view} onNext={() => send({ type: view.phase === "gameOver" ? "start" : "nextRound" })} />}
      </AnimatePresence>
    </motion.div>
  );
}
