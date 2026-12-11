import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { inviteLink } from "../lib/identity";
import type { Status } from "../lib/net";
import { isMuted, setMuted } from "../lib/sfx";

export async function copyInvite(room: string): Promise<boolean> {
  const link = inviteLink(room);
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: "Last Card", text: `Join my Last Card room ${room}`, url: link });
      return false;
    }
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    return false;
  }
}

export function TopBar({ room, status, onLeave, inGame }: { room: string; status: Status; onLeave: () => void; inGame?: boolean }) {
  const [muted, setMutedState] = useState(isMuted());
  const [copied, setCopied] = useState(false);

  return (
    <header className="topbar">
      <button
        className="chip"
        onClick={async () => {
          if (await copyInvite(room)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          }
        }}
        aria-label={`Room ${room}. Copy invite link`}
      >
        <span className="chip__code">{room}</span>
        <span className="chip__hint">{copied ? "Link copied" : "Invite"}</span>
      </button>

      <AnimatePresence>
        {status !== "open" && (
          <motion.span className="conn" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            Reconnecting…
          </motion.span>
        )}
      </AnimatePresence>

      <div className="topbar__right">
        <button
          className="icon-btn"
          onClick={() => {
            setMuted(!muted);
            setMutedState(!muted);
          }}
          aria-label={muted ? "Turn sound on" : "Turn sound off"}
          title={muted ? "Sound off" : "Sound on"}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
            {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12" />}
          </svg>
        </button>
        <button
          className="btn btn--tiny btn--ghost"
          onClick={() => (!inGame || confirm("Leave this game? Your cards go back into the deck.")) && onLeave()}
        >
          Leave
        </button>
      </div>
    </header>
  );
}
