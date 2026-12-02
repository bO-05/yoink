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
  const { client, player, me, room, state } = useRoom();
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const idRef = useRef(0);
  const lastSent = useRef(0);
  const lastSnow = useRef(0);
  const [open, setOpen] = useState(false);

  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t !== "reaction") return;
        const p = player(m.playerId);
        add(m.emoji, p?.name ?? "Crowd");
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, room.players.length],
  );

  function add(emoji: string, name: string) {
    const id = ++idRef.current;
    setFloaters((f) => [...f.slice(-24), { id, emoji, x: 6 + Math.random() * 26, name }]);
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 2400);
  }

  function react(e: string) {
    const now = Date.now();
    if (now - lastSent.current < 180) return;
    lastSent.current = now;
    sfx.pop();
    client.send({ t: "react", emoji: e });
    add(e, me?.name ?? "You");
  }

  function throwSnowball() {
    const now = Date.now();
    if (now - lastSnow.current < 480) return;
    lastSnow.current = now;
    client.send({
      t: "snowball",
      x: 0.14 + Math.random() * 0.72,
      y: 0.18 + Math.random() * 0.58,
    });
  }

  if (room.phase === "lobby" || room.phase === "wrapping") return null;
  const hideBar = room.phase === "reveal" || !!state.duel || (room.turn?.playerId === me?.id && !!me);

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
              animate={{ y: -300, opacity: [0, 1, 1, 0], scale: [0.4, 1.3, 1, 1], x: [0, 14, -10, 6] }}
              transition={{ duration: 2.3, ease: "easeOut" }}
            >
              <span className="floater-emoji">{f.emoji}</span>
              <span className="floater-name">{f.name}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {!hideBar && (
        <div className={`react-dock ${open ? "open" : ""}`}>
          <AnimatePresence>
            {open && (
              <motion.div
                className="react-bar card"
                role="toolbar"
                aria-label="Send a reaction"
                initial={{ opacity: 0, x: -10, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -10, scale: 0.9 }}
              >
                {REACTIONS.map((e) => (
                  <button key={e} onClick={() => react(e)} aria-label={`React ${e}`}>
                    {e}
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
          <button
            className="react-fab snow-fab"
            onClick={throwSnowball}
            aria-label="Throw a live snowball onto the table"
            title="Throw a live snowball!"
          >
            ❄️
          </button>
          <button
            className="react-fab"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? "Close reactions" : "Send a reaction"}
            title="Send a reaction"
          >
            {open ? "×" : "😂"}
          </button>
        </div>
      )}
    </>
  );
}
