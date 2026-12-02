import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GameClient, loadIdentity, type ClientState } from "../net/client.ts";
import { festiveName, loadProfile, roomInfo, saveProfile, type RoomInfo } from "../net/api.ts";
import { Avatar, Icon, Logo, Modal, MuteButton, Snow, toast, copy } from "../ui/kit.tsx";
import { sfx, unlockAudio, vibrate } from "../fx/sound.ts";
import { PLAYER_AVATARS } from "../shared/content.ts";
import { LIMITS } from "../shared/rules.ts";
import type { PublicPlayer, PublicRoom } from "../shared/types.ts";
import { Lobby } from "./Lobby.tsx";
import { Wrapping } from "./Wrapping.tsx";
import { Table } from "./Table.tsx";
import { Reveal } from "./Reveal.tsx";
import { FxLayer } from "./FxLayer.tsx";
import { Reactions } from "./Reactions.tsx";
import { navigate } from "../App.tsx";

export interface RoomCtxValue {
  client: GameClient;
  state: ClientState;
  room: PublicRoom;
  me: PublicPlayer | null;
  isHost: boolean;
  tv: boolean;
  player: (id?: string | null) => PublicPlayer | undefined;
}
const Ctx = createContext<RoomCtxValue | null>(null);
export const useRoom = () => useContext(Ctx)!;

export default function Room({ code }: { code: string }) {
  const params = new URLSearchParams(location.search);
  const quick = params.get("quick") === "1";
  const tv = params.get("tv") === "1";
  const [joinAs, setJoinAs] = useState<{ name: string; avatar: string } | null>(() => {
    if (tv) return { name: "", avatar: "" };
    return loadIdentity(code) ? { name: "", avatar: "" } : null;
  });

  useEffect(() => {
    document.title = `YOINK! · Party ${code}`;
  }, [code]);

  if (!joinAs) return <JoinForm code={code} quick={quick} onJoin={setJoinAs} />;
  return <Connected code={code} name={joinAs.name} avatar={joinAs.avatar} tv={tv} quick={quick} />;
}

function Connected(props: { code: string; name: string; avatar: string; tv: boolean; quick: boolean }) {
  const { code, name, avatar, tv } = props;
  const [client, setClient] = useState<GameClient | null>(null);
  useEffect(() => {
    // Created in an effect (not useMemo) so StrictMode's mount/unmount/mount doesn't leave a closed socket.
    const c = new GameClient(code, { name: name || undefined, avatar: avatar || undefined, spectate: tv });
    setClient(c);
    return () => c.close();
  }, [code, name, avatar, tv]);
  if (!client) return <Shell code={code}>{null}</Shell>;
  return <ConnectedInner {...props} client={client} />;
}

function ConnectedInner({ code, tv, quick, client }: { code: string; name: string; avatar: string; tv: boolean; quick: boolean; client: GameClient }) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const startedQuick = useRef(false);

  // errors from the server become toasts
  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t === "error") {
          toast(m.message, "err");
          sfx.error();
        }
      }),
    [client],
  );

  const room = state.room;
  const me = room?.players.find((p) => p.id === state.you.playerId) ?? null;
  const isHost = !!me && room?.hostId === me.id;

  // Solo quick-play: once we're the host of a room with bots, kick it off.
  useEffect(() => {
    if (!quick || startedQuick.current || !room || !isHost || room.phase !== "lobby") return;
    if (room.players.length >= 3) {
      startedQuick.current = true;
      setTimeout(() => client.send({ t: "start" }), 900);
      history.replaceState(null, "", `/p/${code}`);
    }
  }, [quick, room, isHost, client, code]);

  // new phase: start at the top (phones keep the old scroll position otherwise)
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [room?.phase]);

  // after a reconnect, reassure people the server kept their seat
  const lastStatus = useRef(state.status);
  useEffect(() => {
    if (lastStatus.current === "reconnecting" && state.status === "open")
      toast(/deployed/i.test(state.lastCloseReason) ? "A new version just shipped. You're back in your seat." : "Reconnected. The server kept your seat.");
    lastStatus.current = state.status;
  }, [state.status]);

  // your-turn nudge
  const myTurn = room?.phase === "playing" && room.turn?.playerId === me?.id;
  useEffect(() => {
    if (myTurn) {
      sfx.yourTurn();
      vibrate([60, 40, 60]);
    }
  }, [myTurn, room?.turn?.n]);

  if (state.status === "gone") {
    return (
      <Shell code={code}>
        <div className="center-card card">
          <Icon slug="ghost" size={88} />
          <h1 className="display" style={{ fontSize: 44, margin: "10px 0" }}>
            This party has ended
          </h1>
          <p className="muted">The party code {code} isn't active anymore. Start a new one. It takes two seconds.</p>
          <div className="row" style={{ justifyContent: "center", marginTop: 16 }}>
            <button className="btn btn-primary" onClick={() => navigate("/")}>
              Start a new party
            </button>
            <button className="btn" onClick={() => navigate(`/recap/${code}`)}>
              See the recap
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  if (!room) {
    return (
      <Shell code={code}>
        <div className="center-card">
          <img src="/icons/wrapped-gift.webp" width={80} height={80} alt="" style={{ animation: "bob 1.2s ease-in-out infinite" }} />
          <p className="muted" style={{ marginTop: 12 }}>
            {state.status === "reconnecting" ? "Waking up the elves…" : "Finding the party…"}
          </p>
        </div>
      </Shell>
    );
  }

  const value: RoomCtxValue = {
    client,
    state,
    room,
    me,
    isHost,
    tv,
    player: (id) => room.players.find((p) => p.id === id),
  };

  return (
    <Ctx.Provider value={value}>
      <Shell code={code} tv={tv} chip={<ServerChip state={state} />}>
        <AnimatePresence mode="wait">
          <motion.div
            key={room.phase}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25 }}
          >
            {room.phase === "lobby" && <Lobby />}
            {room.phase === "wrapping" && <Wrapping />}
            {room.phase === "playing" && <Table />}
            {room.phase === "reveal" && <Reveal />}
          </motion.div>
        </AnimatePresence>
        <FxLayer />
        <Reactions />
        <Announcer />
      </Shell>
      <ConnBanner status={state.status} />
    </Ctx.Provider>
  );
}

function ServerChip({ state }: { state: ClientState }) {
  if (!state.instance) return null;
  return (
    <a className="pill server-pill" href="/how" target="_blank" rel="noreferrer" title="This party runs on one long-lived Netlify Server instance. Click to see how.">
      <span className="live-dot" /> Netlify Server · {state.instance.id}
      {state.latencyMs != null && <span className="dim mono">{state.latencyMs} ms</span>}
    </a>
  );
}

function Shell({ code, children, tv, chip }: { code: string; children: React.ReactNode; tv?: boolean; chip?: React.ReactNode }) {
  const [rules, setRules] = useState(false);
  return (
    <>
      <Snow density={0.6} />
      <main className={`page room-page ${tv ? "tv" : ""}`}>
        <header className="topbar">
          <Logo small />
          <div className="row">
            {chip}
            <button className="pill code-chip mono" onClick={() => copy(`${location.origin}/p/${code}`, "Invite link copied!")} title="Copy invite link">
              <span className="dim">Party</span> <strong>{code}</strong> <Icon slug="link" size={16} />
            </button>
            <button className="icon-btn" onClick={() => setRules(true)} aria-label="How to play" title="How to play">
              ?
            </button>
            <MuteButton />
          </div>
        </header>
        {children}
      </main>
      <Modal open={rules} onClose={() => setRules(false)} label="How to play">
        <div className="rules">
          <h2 className="display" style={{ fontSize: 36, margin: "0 0 12px" }}>
            How to play
          </h2>
          <ol>
            <li>
              <Icon slug="wrapped-gift" size={36} />
              <span>
                <strong>Everyone wraps a mystery gift.</strong> Nobody knows who brought what until the end.
              </span>
            </li>
            <li>
              <Icon slug="eyes" size={36} />
              <span>
                <strong>On your turn, unwrap or yoink.</strong> Open a wrapped gift from under the tree, or steal a gift someone already opened.
              </span>
            </li>
            <li>
              <Icon slug="ninja" size={36} />
              <span>
                <strong>Got yoinked? You go again right away.</strong> You can't instantly steal back the gift that was just taken from you.
              </span>
            </li>
            <li>
              <Icon slug="ice" size={36} />
              <span>
                <strong>Gifts freeze after 3 yoinks</strong> (the host can change this). Whoever holds a frozen gift keeps it.
              </span>
            </li>
            <li>
              <Icon slug="hourglass-done" size={36} />
              <span>
                <strong>Last chance.</strong> When the pile is empty, the first player may swap with anyone once. Then: the big reveal.
              </span>
            </li>
          </ol>
          <button className="btn btn-primary" style={{ width: "100%" }} onClick={() => setRules(false)}>
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
}

function ConnBanner({ status }: { status: ClientState["status"] }) {
  return (
    <AnimatePresence>
      {(status === "reconnecting" || status === "connecting") && (
        <motion.div className="conn-banner" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} role="status">
          <span className="spinner" />
          {status === "connecting" ? "Connecting…" : "Reconnecting to the North Pole…"}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Screen-reader announcements for game events. */
function Announcer() {
  const { room } = useRoom();
  const last = room.feed[room.feed.length - 1];
  return (
    <div className="sr-only" aria-live="polite">
      {last?.text}
    </div>
  );
}

// ---------- join ----------
function JoinForm({ code, quick, onJoin }: { code: string; quick: boolean; onJoin: (v: { name: string; avatar: string }) => void }) {
  const saved = loadProfile();
  const [name, setName] = useState(saved.name || (quick ? festiveName() : ""));
  const [avatar, setAvatar] = useState(saved.avatar || PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)]);
  const [info, setInfo] = useState<RoomInfo | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    roomInfo(code)
      .then(setInfo)
      .catch(() => setErr(true));
  }, [code]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) {
      toast("What should we call you?", "err");
      return;
    }
    unlockAudio();
    sfx.join();
    saveProfile({ name: n, avatar });
    onJoin({ name: n, avatar });
  }

  const missing = info && !info.exists;
  const isNew = !!info?.exists && info.players === 0 && info.phase === "lobby";
  return (
    <Shell code={code}>
      <div className="join-wrap">
        {missing ? (
          <div className="center-card card">
            <Icon slug="ghost" size={88} />
            <h1 className="display" style={{ fontSize: 40, margin: "10px 0" }}>
              No party called {code}
            </h1>
            <p className="muted">Double-check the code with your host, or start your own.</p>
            <button className="btn btn-primary" onClick={() => navigate("/")} style={{ marginTop: 12 }}>
              Start a party
            </button>
          </div>
        ) : (
          <motion.form className="card join-card" onSubmit={submit} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
            <p className="eyebrow">{quick ? "Solo game with bots" : isNew ? "Your party is ready" : "You're invited"}</p>
            <h1 className="display join-title">
              {quick ? "Ready to yoink?" : isNew ? "What should we call you?" : info?.host ? `${info.host}'s party` : `Party ${code}`}
            </h1>
            {isNew && <p className="muted">You're the host. Next you'll get a code and a QR to invite people.</p>}
            {!quick && !isNew && info?.exists && (
              <p className="muted">
                {info.players ? `${info.players} ${info.players === 1 ? "person is" : "people are"} here` : "Be the first one here"}
                {info.phase && info.phase !== "lobby" ? " · game in progress, you'll watch this round" : ""}
              </p>
            )}
            {err && <p className="dim">Couldn't reach the server. We'll keep trying when you join.</p>}
            <label className="field">
              Your name
              <input
                className="input"
                autoFocus
                value={name}
                maxLength={LIMITS.name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aunt Linda"
                autoComplete="nickname"
                enterKeyHint="go"
              />
            </label>
            <div className="field">
              <span>Pick your look</span>
              <div className="avatar-grid" role="radiogroup" aria-label="Avatar">
                {PLAYER_AVATARS.map((a) => (
                  <button
                    type="button"
                    key={a}
                    role="radio"
                    aria-checked={a === avatar}
                    aria-label={a.replace(/-/g, " ")}
                    className={`avatar-opt ${a === avatar ? "on" : ""}`}
                    onClick={() => {
                      setAvatar(a);
                      sfx.tap();
                    }}
                  >
                    <Icon slug={a} size={40} />
                  </button>
                ))}
              </div>
            </div>
            <button className="btn btn-primary btn-lg" type="submit">
              {quick ? "Let's play" : isNew ? "Open my party" : "Join the party"}
            </button>
          </motion.form>
        )}
      </div>
    </Shell>
  );
}

export { Avatar };
