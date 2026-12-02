import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { GameClient, loadIdentity, type ClientState } from "../net/client.ts";
import { festiveName, loadProfile, roomInfo, saveProfile, type RoomInfo } from "../net/api.ts";
import { Avatar, Icon, Logo, Modal, MuteButton, QR, Snow, copy, toast } from "../ui/kit.tsx";
import { sfx, unlockAudio, vibrate } from "../fx/sound.ts";
import { PLAYER_AVATARS } from "../shared/content.ts";
import { LIMITS } from "../shared/rules.ts";
import type { PublicPlayer, PublicRoom } from "../shared/types.ts";
import { Lobby } from "./Lobby.tsx";
import { Wrapping } from "./Wrapping.tsx";
import { Table } from "./Table.tsx";
import { Reveal } from "./Reveal.tsx";
import { FxLayer } from "./FxLayer.tsx";
import { Showdown } from "./Showdown.tsx";
import { LiveCanvas } from "./LiveCanvas.tsx";
import { Reactions } from "./Reactions.tsx";
import { InspectorDrawer } from "./InspectorDrawer.tsx";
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

export default function Room({ code, forceStage = false }: { code: string; forceStage?: boolean }) {
  const params = new URLSearchParams(location.search);
  const quick = params.get("quick") === "1";
  const tv = forceStage || params.get("tv") === "1";
  const guest = params.get("guest") === "1";

  const [joinAs, setJoinAs] = useState<{ name: string; avatar: string } | null>(() => {
    if (tv) return { name: "", avatar: "" };
    if (loadIdentity(code, guest)) return { name: "", avatar: "" };
    // Zero-friction solo play: skip the extra join screen and jump straight into wrapping!
    if (quick) {
      const saved = loadProfile();
      const name = saved.name || festiveName();
      const avatar = saved.avatar || PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)];
      saveProfile({ name, avatar });
      return { name, avatar };
    }
    return null;
  });

  useEffect(() => {
    document.title = `YOINK! · Party ${code}`;
  }, [code]);

  if (!joinAs) return <JoinForm code={code} guest={guest} onJoin={setJoinAs} />;
  return <Connected code={code} name={joinAs.name} avatar={joinAs.avatar} tv={tv} quick={quick} guest={guest} />;
}

function Connected(props: { code: string; name: string; avatar: string; tv: boolean; quick: boolean; guest: boolean }) {
  const { code, name, avatar, tv, guest } = props;
  const [client, setClient] = useState<GameClient | null>(null);
  useEffect(() => {
    const c = new GameClient(code, {
      name: name || undefined,
      avatar: avatar || undefined,
      spectate: tv,
      guest,
    });
    setClient(c);
    return () => c.close();
  }, [code, name, avatar, tv, guest]);
  if (!client) return <Shell code={code}>{null}</Shell>;
  return <ConnectedInner {...props} client={client} />;
}

function ConnectedInner({
  code,
  tv,
  quick,
  client,
}: {
  code: string;
  name: string;
  avatar: string;
  tv: boolean;
  quick: boolean;
  guest: boolean;
  client: GameClient;
}) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [inspector, setInspector] = useState(false);
  const startedQuick = useRef(false);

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

  // Solo quick-play: start immediately once joined!
  useEffect(() => {
    if (!quick || startedQuick.current || !room || !isHost || room.phase !== "lobby") return;
    if (room.players.length >= 3) {
      startedQuick.current = true;
      setTimeout(() => client.send({ t: "start" }), 350);
      history.replaceState(null, "", `/p/${code}`);
    }
  }, [quick, room, isHost, client, code]);

  // New phase: always reset scroll to the top so mobile never opens scrolled past the banner
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [room?.phase]);

  // Reconnect confirmation toast
  const lastStatus = useRef(state.status);
  useEffect(() => {
    if (lastStatus.current === "reconnecting" && state.status === "open") {
      toast(
        /deployed/i.test(state.lastCloseReason)
          ? "A new version just shipped. You're back in your seat."
          : "Reconnected! The server kept your seat & timer.",
      );
    }
    lastStatus.current = state.status;
  }, [state.status, state.lastCloseReason]);

  const myTurn = room?.phase === "playing" && room.turn?.playerId === me?.id && !state.duel;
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
          <img
            src="/icons/wrapped-gift.webp"
            width={80}
            height={80}
            alt=""
            style={{ animation: "bob 1.2s ease-in-out infinite" }}
          />
          <p className="muted" style={{ marginTop: 12 }}>
            {state.status === "reconnecting" ? "Waking up the elves…" : "Setting the table…"}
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
      <Shell
        code={code}
        tv={tv}
        crowd={room.crowdCount}
        chip={<ServerChip state={state} onClick={() => setInspector(true)} />}
      >
        {state.you.spectator && !tv && room.phase !== "lobby" && (
          <div className="crowd-banner card">
            <Icon slug="party-popper" size={26} />
            <span className="grow">
              <strong>You're in the live crowd!</strong> Cheer tug-of-war duels, lob snowballs ❄️, and vote Crowd
              Favorite at the reveal.
            </span>
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={room.phase}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22 }}
          >
            {room.phase === "lobby" && <Lobby />}
            {room.phase === "wrapping" && <Wrapping />}
            {room.phase === "playing" && <Table />}
            {room.phase === "reveal" && <Reveal />}
          </motion.div>
        </AnimatePresence>
        <LiveCanvas />
        <Showdown />
        <FxLayer />
        <Reactions />
        <InspectorDrawer open={inspector} onClose={() => setInspector(false)} />
        {tv && room.phase !== "lobby" && <StageQr code={code} crowd={room.crowdCount} />}
        <Announcer />
      </Shell>
      <ConnBanner status={state.status} />
    </Ctx.Provider>
  );
}

function StageQr({ code, crowd }: { code: string; crowd: number }) {
  const url = `${location.origin}/p/${code}`;
  return (
    <div className="stage-qr card" aria-label="Scan to join the live crowd">
      <QR text={url} size={96} />
      <div>
        <span className="eyebrow">Join the crowd</span>
        <strong className="mono" style={{ display: "block", fontSize: 22, color: "var(--gold)" }}>
          {code}
        </strong>
        <span className="dim small">{crowd > 0 ? `${crowd} cheering live` : "Throw snowballs & vote!"}</span>
      </div>
    </div>
  );
}

function ServerChip({ state, onClick }: { state: ClientState; onClick: () => void }) {
  if (!state.instance) return null;
  return (
    <button
      type="button"
      className="pill server-pill"
      onClick={onClick}
      title="Open Live Netlify Server Inspector (WS frames, ORCA load, reconnect test)"
    >
      <span className="live-dot" /> Netlify Server · {state.instance.id}
      {state.latencyMs != null && <span className="dim mono">{state.latencyMs} ms</span>}
    </button>
  );
}

function Shell({
  code,
  children,
  tv,
  crowd = 0,
  chip,
}: {
  code: string;
  children: React.ReactNode;
  tv?: boolean;
  crowd?: number;
  chip?: React.ReactNode;
}) {
  const [rules, setRules] = useState(false);
  return (
    <>
      <Snow density={0.55} />
      <div className="garland" aria-hidden />
      <main className={`page room-page ${tv ? "tv" : ""}`}>
        <header className="topbar">
          <Logo small />
          <div className="row">
            {chip}
            {crowd > 0 && (
              <span className="pill crowd-pill" title="Live audience watching & cheering">
                👥 {crowd}
              </span>
            )}
            <button
              className="pill code-chip mono"
              onClick={() => copy(`${location.origin}/p/${code}`, "Invite link copied!")}
              title="Copy invite link"
            >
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
            How to play YOINK!
          </h2>
          <ol>
            <li>
              <Icon slug="wrapped-gift" size={36} />
              <span>
                <strong>Everyone wraps a mystery gift.</strong> Nobody knows who brought what until the Big Reveal. You
                can even attach an optional real gift link or IOU!
              </span>
            </li>
            <li>
              <Icon slug="high-voltage" size={36} />
              <span>
                <strong>Unwrap or trigger a YOINK Showdown!</strong> Stealing someone's gift launches a 4.5-second live
                tug-of-war. Mash to yoink it — or defend your gift and block the thief!
              </span>
            </li>
            <li>
              <Icon slug="ninja" size={36} />
              <span>
                <strong>Got yoinked? You go again right away.</strong> No instant take-backs on the gift you just lost.
              </span>
            </li>
            <li>
              <Icon slug="ice" size={36} />
              <span>
                <strong>Gifts freeze after 3 yoinks</strong> (host can adjust). Whoever holds a frozen gift keeps it
                forever.
              </span>
            </li>
            <li>
              <Icon slug="hourglass-done" size={36} />
              <span>
                <strong>Last chance & Big Reveal.</strong> Player #1 gets one final swap, then Pip writes the recap and
                the crowd votes for Crowd Favorite.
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
        <motion.div
          className="conn-banner"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          role="status"
        >
          <span className="spinner" />
          {status === "connecting" ? "Connecting to Netlify Server…" : "Reconnecting — your seat is safe…"}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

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
function JoinForm({
  code,
  guest,
  onJoin,
}: {
  code: string;
  guest: boolean;
  onJoin: (v: { name: string; avatar: string }) => void;
}) {
  const saved = loadProfile();
  const [name, setName] = useState(guest ? festiveName() : saved.name || "");
  const [avatar, setAvatar] = useState(
    guest
      ? PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)]
      : saved.avatar || PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)],
  );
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
    if (!guest) saveProfile({ name: n, avatar });
    onJoin({ name: n, avatar });
  }

  const missing = info && !info.exists;
  const isNew = !!info?.exists && info.players === 0 && info.phase === "lobby";
  const inProgress = !!info?.exists && info.phase && info.phase !== "lobby";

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
          <motion.form
            className="card join-card"
            onSubmit={submit}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <p className="eyebrow">
              {isNew ? "Your party is ready" : inProgress ? "Game in progress · live crowd" : "You're invited"}
            </p>
            <h1 className="display join-title">
              {isNew ? "What should we call you?" : info?.host ? `${info.host}'s party` : `Party ${code}`}
            </h1>
            {isNew && <p className="muted">You're the host. Next you'll get a code and a QR to invite people.</p>}
            {!isNew && info?.exists && (
              <p className="muted">
                {info.players ? `${info.players} ${info.players === 1 ? "player is" : "players are"} seated` : "Be the first one here"}
                {inProgress ? " · join the live crowd to cheer duels, lob snowballs & vote!" : ""}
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
              {isNew ? "Open my party" : inProgress ? "Join the live crowd" : "Join the party"}
            </button>
          </motion.form>
        )}
      </div>
    </Shell>
  );
}

export { Avatar };
