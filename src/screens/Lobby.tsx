import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRoom } from "./Room.tsx";
import { Avatar, Icon, QR, copy, playerColor, share } from "../ui/kit.tsx";
import { sfx } from "../fx/sound.ts";
import { LIMITS, STEAL_OPTIONS, TURN_OPTIONS } from "../shared/rules.ts";

export function Lobby() {
  const { room, me, isHost, client, tv } = useRoom();
  const url = `${location.origin}/p/${room.code}`;
  const count = room.players.length;
  const need = Math.max(0, LIMITS.minPlayers - count);
  const host = room.players.find((p) => p.isHost);
  const prev = useRef(count);
  const [showInvite, setShowInvite] = useState(false);

  useEffect(() => {
    if (count > prev.current) sfx.join();
    prev.current = count;
  }, [count]);

  const compactInvite = !isHost && !tv && !showInvite;

  return (
    <div className={`lobby ${isHost || tv ? "" : "guest-view"}`}>
      {compactInvite ? (
        <section className="card invite invite-compact">
          <p className="eyebrow">Party code</p>
          <div className="invite-code display mono small-code">{room.code}</div>
          <button className="btn btn-sm" onClick={() => setShowInvite(true)}>
            <Icon slug="link" size={18} /> Invite more people
          </button>
        </section>
      ) : (
        <section className="card invite">
          <p className="eyebrow">Invite your people</p>
          <div className="invite-code display mono" aria-label={`Party code ${room.code.split("").join(" ")}`}>
            {room.code.split("").map((c, i) => (
              <motion.span
                key={i}
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: i * 0.06 }}
              >
                {c}
              </motion.span>
            ))}
          </div>
          <QR text={url} size={tv ? 240 : 176} />
          <p className="dim invite-url">{url.replace(/^https?:\/\//, "")}</p>
          <div className="row wrap-gap" style={{ justifyContent: "center" }}>
            <button
              className="btn btn-gold btn-sm"
              onClick={() => share(url, "Join my YOINK! party", `Join my White Elephant party! Code ${room.code}`)}
            >
              <Icon slug="link" size={18} /> Share invite
            </button>
            <button className="btn btn-sm" onClick={() => copy(url)}>
              Copy link
            </button>
            {!tv && (
              <>
                <a
                  className="btn btn-sm"
                  href={`/stage/${room.code}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Open big-screen Stage Mode for a TV or livestream"
                >
                  <Icon slug="television" size={18} /> Stage view
                </a>
                <a
                  className="btn btn-sm"
                  href={`/p/${room.code}?guest=1`}
                  target="_blank"
                  rel="noreferrer"
                  title="Open a 2nd player tab to test live multiplayer right now"
                >
                  <Icon slug="mobile-phone" size={18} /> 2nd player tab
                </a>
              </>
            )}
          </div>
        </section>
      )}

      <section className="card guests">
        <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <div>
            <p className="eyebrow">Guest list</p>
            <h2 className="display" style={{ fontSize: 34, margin: "4px 0 0" }}>
              {count} {count === 1 ? "guest" : "guests"}
            </h2>
          </div>
          {isHost && (
            <button
              className="btn btn-sm"
              onClick={() => {
                sfx.tap();
                client.send({ t: "addBot" });
              }}
              disabled={count >= LIMITS.maxPlayers}
            >
              <Icon slug="robot" size={20} /> Add a bot
            </button>
          )}
        </div>
        <ul className="guest-list">
          <AnimatePresence initial={false}>
            {room.players.map((p) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, scale: 0.6, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ type: "spring", stiffness: 400, damping: 24 }}
                className={`guest ${p.id === me?.id ? "me" : ""}`}
                style={{ ["--pc" as string]: playerColor(p) }}
              >
                <Avatar player={p} size={46} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="guest-name">
                    <span>{p.name}</span>
                    {p.id === me?.id && <span className="you-tag">you</span>}
                  </div>
                  <div className="dim guest-sub">{p.isHost ? "Host" : p.isBot ? "Bot" : p.connected ? "Ready" : "Away"}</div>
                </div>
                {isHost && p.id !== me?.id && (
                  <button
                    className="icon-btn kick"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => client.send({ t: "kick", playerId: p.id })}
                  >
                    ×
                  </button>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>

        {isHost ? (
          <div className="host-controls">
            <div className="settings">
              <div className="setting">
                <span className="dim">Turn timer</span>
                <div className="seg" role="radiogroup" aria-label="Turn timer">
                  {TURN_OPTIONS.map((s) => (
                    <button
                      key={s}
                      role="radio"
                      aria-checked={room.settings.turnSeconds === s}
                      className={room.settings.turnSeconds === s ? "on" : ""}
                      onClick={() => client.send({ t: "settings", settings: { turnSeconds: s } })}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting">
                <span className="dim">Freezes after</span>
                <div className="seg" role="radiogroup" aria-label="Steals before a gift freezes">
                  {STEAL_OPTIONS.map((s) => (
                    <button
                      key={s}
                      role="radio"
                      aria-checked={room.settings.maxSteals === s}
                      className={room.settings.maxSteals === s ? "on" : ""}
                      onClick={() => client.send({ t: "settings", settings: { maxSteals: s } })}
                    >
                      {s} yoinks
                    </button>
                  ))}
                </div>
              </div>
              <div className="setting">
                <span className="dim">Steal Showdowns</span>
                <div className="seg" role="radiogroup" aria-label="Live tug-of-war showdown duels">
                  <button
                    role="radio"
                    aria-checked={room.settings.duels}
                    className={room.settings.duels ? "on" : ""}
                    onClick={() => client.send({ t: "settings", settings: { duels: true } })}
                  >
                    ⚡ Tug-of-War
                  </button>
                  <button
                    role="radio"
                    aria-checked={!room.settings.duels}
                    className={!room.settings.duels ? "on" : ""}
                    onClick={() => client.send({ t: "settings", settings: { duels: false } })}
                  >
                    Instant
                  </button>
                </div>
              </div>
            </div>
            <button
              className="btn btn-primary btn-lg start-btn"
              disabled={need > 0}
              onClick={() => {
                sfx.pop();
                client.send({ t: "start" });
              }}
            >
              {need > 0 ? `Need ${need} more ${need === 1 ? "guest" : "guests"}` : "Start wrapping gifts"}
            </button>
            {need > 0 && (
              <p className="dim center small">
                Nobody else around? Add a bot or two — or open a 2nd player tab to test live multiplayer!
              </p>
            )}
          </div>
        ) : (
          <div className="waiting">
            <span className="spinner" style={{ color: "var(--gold)" }} />
            {tv ? "Scan the code to join on your phone" : `Waiting for ${host?.name ?? "the host"} to start the party…`}
          </div>
        )}
      </section>
    </div>
  );
}
