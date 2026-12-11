import { MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { getName, getPlayerId, normalizeCode } from "./lib/identity";
import { useRoom } from "./lib/net";
import { unlockAudio } from "./lib/sfx";
import { Home } from "./screens/Home";
import { Lobby } from "./screens/Lobby";
import { Table } from "./screens/Table";

function readRoom(): string {
  const code = normalizeCode(location.hash.slice(1));
  return code.length === 4 ? code : "";
}

export function App() {
  const [room, setRoom] = useState(readRoom);
  const [name, setName] = useState(getName);
  const [needsName, setNeedsName] = useState(() => !getName());

  useEffect(() => {
    const on = () => setRoom(readRoom());
    window.addEventListener("hashchange", on);
    window.addEventListener("pointerdown", unlockAudio, { once: true });
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const enter = (code: string) => {
    setName(getName());
    setNeedsName(false);
    location.hash = code;
    setRoom(code);
  };
  const leaveRoom = () => {
    history.replaceState(null, "", location.pathname);
    setRoom("");
  };

  return (
    <MotionConfig reducedMotion="user">
      {room && !needsName ? (
        <Room key={room} room={room} name={name} onLeave={leaveRoom} />
      ) : (
        <Home initialCode={room || undefined} onEnter={enter} />
      )}
    </MotionConfig>
  );
}

function Room({ room, name, onLeave }: { room: string; name: string; onLeave: () => void }) {
  const playerId = getPlayerId();
  const { snap, status, error, send } = useRoom(room, playerId, name);

  const leave = () => {
    send({ type: "leave" });
    setTimeout(onLeave, 80);
  };

  if (!snap) {
    return (
      <div className="center-screen">
        {error ? (
          <>
            <h2>Couldn't join room {room}</h2>
            <p className="muted">{error.message}</p>
            <button className="btn btn--primary" onClick={onLeave}>
              Back
            </button>
          </>
        ) : (
          <>
            <div className="spinner" aria-hidden />
            <p className="muted">{status === "closed" ? "Can't reach the game server. Retrying…" : `Joining room ${room}…`}</p>
          </>
        )}
      </div>
    );
  }

  const inRoom = snap.view.players.some((p) => p.id === playerId);
  if (!inRoom) {
    return (
      <div className="center-screen">
        <h2>You're no longer in this room</h2>
        <p className="muted">The host removed you, or you left from another tab.</p>
        <button className="btn btn--primary" onClick={onLeave}>
          Back to start
        </button>
      </div>
    );
  }

  if (snap.view.phase === "lobby")
    return <Lobby view={snap.view} room={room} status={status} send={send} onLeave={leave} error={error?.message ?? null} />;
  return <Table snap={snap} status={status} error={error} send={send} room={room} onLeave={leave} />;
}
