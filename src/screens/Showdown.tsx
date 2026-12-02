import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { Avatar, Icon, useNow } from "../ui/kit.tsx";
import { sfx, vibrate } from "../fx/sound.ts";

/**
 * Live YOINK Showdown: a 20Hz server-authoritative tug-of-war over a contested gift.
 * Thief pulls left (-1 = YOINK!), Defender pulls right (+1 = BLOCKED!).
 * Everyone else in the room (and unlimited audience spectators) can cheer live!
 */
export function Showdown() {
  const { state, room, me, client, player } = useRoom();
  const duel = state.duel;
  const now = useNow(client, 15);
  const [pulse, setPulse] = useState(0);

  const isThief = !!duel && me?.id === duel.thiefId;
  const isDefender = !!duel && me?.id === duel.defenderId;
  const inDuel = isThief || isDefender;

  useEffect(() => {
    if (!duel) return;
    sfx.duelStart();
    vibrate([50, 30, 50]);
  }, [duel?.id]);

  // Keyboard Space / Enter mashing for players in the duel
  useEffect(() => {
    if (!duel || !inDuel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        pull();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duel?.id, inDuel]);

  function pull(side?: "thief" | "defender") {
    if (!duel) return;
    client.send({ t: "tug", side });
    setPulse((p) => p + 1);
    sfx.tug(Math.min(1, Math.abs(duel.pos)));
    vibrate(14);
  }

  return (
    <AnimatePresence>
      {duel && (
        <motion.div
          key={duel.id}
          className="showdown-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          role="dialog"
          aria-modal="true"
          aria-label="YOINK Showdown Tug of War"
        >
          <ShowdownArena
            duel={duel}
            gift={room.gifts.find((g) => g.id === duel.giftId)}
            thief={player(duel.thiefId)}
            defender={player(duel.defenderId)}
            isThief={isThief}
            isDefender={isDefender}
            now={now}
            pulse={pulse}
            onPull={pull}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ShowdownArena({
  duel,
  gift,
  thief,
  defender,
  isThief,
  isDefender,
  now,
  pulse,
  onPull,
}: {
  duel: NonNullable<ReturnType<typeof useRoom>["state"]["duel"]>;
  gift: ReturnType<typeof useRoom>["room"]["gifts"][number] | undefined;
  thief: ReturnType<typeof useRoom>["room"]["players"][number] | undefined;
  defender: ReturnType<typeof useRoom>["room"]["players"][number] | undefined;
  isThief: boolean;
  isDefender: boolean;
  now: number;
  pulse: number;
  onPull: (side?: "thief" | "defender") => void;
}) {
  const leftMs = Math.max(0, duel.endsAt - now);
  const totalMs = Math.max(1, duel.endsAt - duel.startedAt);
  const pct = Math.max(0, Math.min(100, (leftMs / totalMs) * 100));
  // -1..+1 -> 8%..92%
  const knotPct = 50 + duel.pos * 40;
  const thiefLead = duel.pos <= 0;

  return (
    <motion.div
      className={`showdown-card ${isThief ? "side-thief" : isDefender ? "side-defender" : ""}`}
      initial={{ scale: 0.88, y: 20 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
    >
      <div className="showdown-top">
        <span className="pill showdown-live">
          <span className="live-dot" /> 20 Hz LIVE SHOWDOWN
        </span>
        <span className="mono showdown-clock">{(leftMs / 1000).toFixed(1)}s</span>
      </div>

      <h2 className="display showdown-title">
        {isThief ? "PULL TO YOINK IT!" : isDefender ? "DEFEND YOUR GIFT!" : "YOINK SHOWDOWN!"}
      </h2>
      <p className="showdown-gift-name">
        Fighting over <strong>{gift?.title ?? "the gift"}</strong>
      </p>

      <div className="showdown-timer-track" aria-hidden>
        <div className="showdown-timer-fill" style={{ width: `${pct}%` }} />
      </div>

      {/* The Tug-of-War Ribbon Stage */}
      <div className="tug-arena">
        <div className={`tug-side left ${thiefLead ? "winning" : ""}`}>
          {thief && <Avatar player={thief} size={74} />}
          <strong className="tug-name">{isThief ? "YOU" : thief?.name}</strong>
          <span className="tug-role">YOINKER</span>
          <span className="mono tug-taps">{duel.thiefTaps} pulls</span>
        </div>

        <div className="tug-rope-wrap">
          <div className="tug-zone left-zone">YOINK</div>
          <div className="tug-zone right-zone">BLOCK</div>
          <div className="tug-center-line" />
          {/* Stretched golden-crimson braided ribbon */}
          <svg className="tug-ribbon-svg" viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="ropeGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="0">
                <stop offset="0%" stopColor="#ff4d57" />
                <stop offset="50%" stopColor="#ffd166" />
                <stop offset="100%" stopColor="#3ddc97" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1="20"
              x2="300"
              y2="20"
              stroke="url(#ropeGrad)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <line
              x1="0"
              y1="20"
              x2="300"
              y2="20"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="3.5"
              strokeDasharray="10 10"
            />
          </svg>
          <div className="tug-knot" style={{ left: `${knotPct}%` }}>
            <motion.div
              animate={{ rotate: duel.pos * 18, scale: [1, 1.08, 1] }}
              transition={{ duration: 0.12 }}
            >
              <Icon slug={gift?.icon} size={74} alt={gift?.title ?? ""} />
            </motion.div>
          </div>
        </div>

        <div className={`tug-side right ${!thiefLead ? "winning" : ""}`}>
          {defender && <Avatar player={defender} size={74} />}
          <strong className="tug-name">{isDefender ? "YOU" : defender?.name}</strong>
          <span className="tug-role">DEFENDER</span>
          <span className="mono tug-taps">{duel.defenderTaps} pulls</span>
        </div>
      </div>

      {/* Controls: big mash button for fighters, live crowd cheer buttons for everyone else */}
      {isThief || isDefender ? (
        <div className="showdown-cta">
          <motion.button
            key={pulse}
            className={`btn btn-lg mash-btn ${isThief ? "btn-yoink" : "btn-defend"}`}
            onPointerDown={(e) => {
              e.preventDefault();
              onPull();
            }}
            onClick={() => onPull()}
            whileTap={{ scale: 0.94 }}
          >
            {isThief ? "🔥 TAP / SPACE TO YOINK!" : "🛡️ TAP / SPACE TO HOLD ON!"}
          </motion.button>
          <p className="dim small">Mash rapidly — server physics synced live to every player</p>
        </div>
      ) : (
        <div className="crowd-cheer">
          <p className="eyebrow">Crowd boost — cheer a side!</p>
          <div className="row wrap-gap" style={{ justifyContent: "center" }}>
            <button className="btn btn-yoink" onClick={() => onPull("thief")}>
              🔥 Cheer {thief?.name} ({duel.crowdThief})
            </button>
            <button className="btn btn-defend" onClick={() => onPull("defender")}>
              🛡️ Cheer {defender?.name} ({duel.crowdDefender})
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
