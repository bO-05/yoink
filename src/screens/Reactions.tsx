import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { REACTIONS } from "../shared/content.ts";
import { sfx } from "../fx/sound.ts";

interface Floater {
  id: number;
  emoji: string;
  x: number;
  name: string;
}

export function Reactions() {
  const { client, player, me, room } = useRoom();
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const idRef = useRef(0);
  const lastSent = useRef(0);

  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t !== "reaction") return;
        const p = player(m.playerId);
        add(m.emoji, p?.name ?? "Spectator");
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, room.players.length],
  );

  function add(emoji: string, name: string) {
    const id = ++idRef.current;
    setFloaters((f) => [...f.slice(-24), { id, emoji, x: 6 + Math.random() * 30, name }]);
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 2600);
  }

  function react(e: string) {
    const now = Date.now();
    if (now - lastSent.current < 180) return;
    lastSent.current = now;
    sfx.pop();
    client.send({ t: "react", emoji: e });
    add(e, me?.name ?? "You");
  }

  if (room.phase === "lobby" || room.phase === "wrapping") return null;
  return (
    <>
      <div className="floaters" aria-hidden>
        <AnimatePresence>
          {floaters.map((f) => (
            <motion.div
              key={f.id}
              className="floater"
              style={{ left: `${f.x}%` }}
              initial={{ y: 0, opacity: 0, scale: 0.4 }}
              animate={{ y: -320, opacity: [0, 1, 1, 0], scale: [0.4, 1.3, 1, 1], x: [0, 14, -10, 6] }}
              transition={{ duration: 2.4, ease: "easeOut" }}
            >
              <span className="floater-emoji">{f.emoji}</span>
              <span className="floater-name">{f.name}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="react-bar card" role="toolbar" aria-label="Send a reaction">
        {REACTIONS.map((e) => (
          <button key={e} onClick={() => react(e)} aria-label={`React ${e}`}>
            {e}
          </button>
        ))}
      </div>
    </>
  );
}
