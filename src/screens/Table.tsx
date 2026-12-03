import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { hasWebGL } from "../scene3d/materials.ts";
const TableStage3D = lazy(() => import("../scene3d/TableStage3D.tsx"));
import { AnimatePresence, motion } from "motion/react";
import { useRoom } from "./Room.tsx";
import { GiftBox } from "../ui/GiftBox.tsx";
import { Avatar, Icon, TimerRing, playerColor, useNow } from "../ui/kit.tsx";
import { sfx, vibrate } from "../fx/sound.ts";
import type { PublicGift, PublicPlayer } from "../shared/types.ts";
import { TURN_GRACE_MS } from "../shared/timing.ts";
import { Feed } from "./Feed.tsx";

export function Table() {
  const { room, me, client, player, tv, state } = useRoom();
  const myGiftId = state.you.myGiftId;
  const now = useNow(client);
  const turn = room.turn;
  const current = player(turn?.playerId);
  const myTurn = !!me && turn?.playerId === me.id && !state.duel;
  const [selected, setSelected] = useState<string | null>(null);
  const [eyes, setEyes] = useState<Record<string, string | null>>({});
  const [shaking, setShaking] = useState<Record<string, number>>({});
  const [hintBubble, setHintBubble] = useState<{ giftId: string; text: string } | null>(null);
  // Default 3D table ON for desktop & Stage Mode; on narrow phones start in fast thumb-first mode with 1-tap "3D Table" toggle!
  const [show3D, setShow3D] = useState(() => hasWebGL() && (tv || window.innerWidth > 640));
  const subscribeFx = useCallback((fn: Parameters<typeof client.onFx>[0]) => client.onFx(fn), [client]);

  useEffect(() => setSelected(null), [turn?.n]);
  useEffect(() => {
    if (myTurn && window.scrollY > 160) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [myTurn, turn?.n]);

  useEffect(
    () =>
      client.onFx((m) => {
        if (m.t === "eye") setEyes((e) => ({ ...e, [m.playerId]: m.giftId }));
        if (m.t === "shake") setShaking((s) => ({ ...s, [m.giftId]: Date.now() }));
        if (m.t === "fx") setEyes({});
      }),
    [client],
  );

  useEffect(() => {
    if (myTurn) client.send({ t: "eye", giftId: selected });
  }, [selected, myTurn, client]);

  const pile = room.gifts.filter((g) => !g.opened);
  const gift = (id?: string | null): PublicGift | undefined => room.gifts.find((g) => g.id === id);
  const sel = gift(selected);

  const stealReason = (g: PublicGift): string | null => {
    if (!myTurn || !me) return "turn";
    if (!g.opened) return "wrapped";
    if (g.frozen) return "Frozen";
    if (g.holderId === me.id) return "Yours";
    if (turn?.noStealBack === g.id) return "No take-backs";
    if (turn?.blockedGifts?.includes(g.id)) return "Blocked this turn";
    return null;
  };

  function tapPile(g: PublicGift) {
    if (myTurn && turn?.kind !== "final" && g.id === myGiftId && pile.length > 1) {
      sfx.error();
      setHintBubble({ giftId: g.id, text: "That's the one you brought! Pick another." });
      setTimeout(() => setHintBubble((h) => (h?.giftId === g.id ? null : h)), 2200);
      return;
    }
    if (myTurn && turn?.kind !== "final") {
      sfx.tap();
      setSelected(g.id === selected ? null : g.id);
      return;
    }
    sfx.shake();
    vibrate(20);
    setShaking((s) => ({ ...s, [g.id]: Date.now() }));
    client.send({ t: "shake", giftId: g.id });
    setHintBubble({ giftId: g.id, text: g.hint || "It doesn't make a sound. Suspicious." });
    setTimeout(() => setHintBubble((h) => (h?.giftId === g.id ? null : h)), 2600);
  }

  function tapOpened(g: PublicGift) {
    if (stealReason(g) === null) {
      sfx.tap();
      setSelected(g.id === selected ? null : g.id);
    }
  }

  function act() {
    if (!sel) return;
    if (!sel.opened) client.send({ t: "open", giftId: sel.id });
    else client.send({ t: "steal", giftId: sel.id });
    setSelected(null);
  }

  const eyedBy = useMemo(() => {
    const m: Record<string, PublicPlayer[]> = {};
    for (const [pid, gid] of Object.entries(eyes)) {
      if (!gid) continue;
      const p = player(pid);
      if (p) (m[gid] ??= []).push(p);
    }
    if (myTurn && selected && me) (m[selected] ??= []).push(me);
    return m;
  }, [eyes, player, myTurn, selected, me]);

  const total = room.settings.turnSeconds * 1000 + TURN_GRACE_MS;
  const victimName = turn?.kind === "stolen" ? (current?.name ?? null) : null;

  return (
    <div className={`table-layout ${tv ? "tv" : ""}`}>
      <div className="table-main">
        <TurnBanner
          current={current}
          myTurn={myTurn}
          kind={turn?.kind ?? "normal"}
          victimName={victimName}
          eyeing={current ? gift(eyes[current.id] ?? null) : undefined}
          eyeingHolder={current ? player(gift(eyes[current.id] ?? null)?.holderId) : undefined}
          timer={<TimerRing deadline={turn?.deadline ?? null} total={total} now={now} size={56} />}
          remaining={pile.length}
          duels={room.settings.duels}
        />

        {show3D && (
          <div className="table-3d-container">
            <Suspense fallback={null}>
              <TableStage3D
                room={room}
                duel={state.duel}
                selectedId={selected}
                myGiftId={myGiftId}
                eyes={eyes}
                stageMode={tv}
                subscribeFx={subscribeFx}
                onSelectGift={(g) => (g.opened ? tapOpened(g) : tapPile(g))}
              />
            </Suspense>
            {!tv && (
              <button
                type="button"
                className="pill stage-3d-toggle"
                onClick={() => setShow3D(false)}
                title="Hide 3D tabletop"
              >
                Hide 3D
              </button>
            )}
          </div>
        )}

        <section className="pile card" aria-label="Wrapped gifts">
          <div className="section-head">
            <h2>
              Under the tree <span className="dim">· {pile.length} wrapped</span>
            </h2>
            {!show3D && hasWebGL() && (
              <button type="button" className="pill" onClick={() => setShow3D(true)} style={{ cursor: "pointer" }}>
                ✨ Show 3D Table
              </button>
            )}
            {!myTurn && pile.length > 0 && <span className="dim small">Tap any box to shake it</span>}
            {myTurn && turn?.kind !== "final" && <span className="hint-glow small">Pick a box or yoink a gift below</span>}
          </div>
          <div className="pile-grid">
            <AnimatePresence>
              {pile.map((g, i) => {
                const eyers = eyedBy[g.id] ?? [];
                const isSel = selected === g.id;
                return (
                  <motion.button
                    key={g.id}
                    layout
                    className={`pile-gift ${isSel ? "selected" : ""} ${myTurn && turn?.kind !== "final" && g.id !== myGiftId ? "pickable" : ""} ${g.id === myGiftId ? "is-mine" : ""}`}
                    style={{ ["--ec" as string]: eyers[0] ? playerColor(eyers[0]) : "transparent" }}
                    onClick={() => tapPile(g)}
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.4, y: -30, transition: { duration: 0.35 } }}
                    transition={{ delay: Math.min(i * 0.03, 0.4) }}
                    aria-label={`Wrapped gift ${g.slot + 1}${g.id === myGiftId ? " (the one you brought)" : ""}${g.hint ? `. Hint: ${g.hint}` : ""}`}
                    aria-pressed={isSel}
                  >
                    <div key={shaking[g.id] ?? 0} className={shaking[g.id] ? "shaking" : ""}>
                      <GiftBox wrap={g.wrap} size={tv ? 116 : 86} />
                    </div>
                    {g.id === myGiftId && <span className="mine-tag">yours</span>}
                    {eyers.length > 0 && (
                      <span className="eyers">
                        {eyers.slice(0, 3).map((p) => (
                          <Avatar key={p.id} player={p} size={24} />
                        ))}
                      </span>
                    )}
                    <AnimatePresence>
                      {hintBubble?.giftId === g.id && (
                        <motion.span
                          className="hint-bubble"
                          initial={{ opacity: 0, y: 6, scale: 0.9 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0 }}
                        >
                          {hintBubble.text}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                );
              })}
            </AnimatePresence>
            {pile.length === 0 && <p className="dim">The pile is empty. Last chance to swap!</p>}
          </div>
        </section>

        <section className="seats" aria-label="Players and their gifts">
          {room.players.map((p) => {
            const g = gift(p.giftId);
            const isTurn = turn?.playerId === p.id;
            const reason = g ? stealReason(g) : "none";
            const can = !!g && reason === null;
            const isSel = !!g && selected === g.id;
            const eyers = g ? (eyedBy[g.id] ?? []) : [];
            const inDanger = !!g && p.id === me?.id && eyers.some((e) => e.id !== me.id) && !g.frozen;
            const heatClass = !g
              ? ""
              : g.frozen
                ? "frozen"
                : g.steals >= room.settings.maxSteals - 1
                  ? "heat-hot"
                  : g.steals >= 1
                    ? "heat-1"
                    : "";
            return (
              <motion.div
                key={p.id}
                layout
                className={`seat card ${isTurn ? "turn" : ""} ${can ? "stealable" : ""} ${isSel ? "selected" : ""} ${p.id === me?.id ? "me" : ""} ${heatClass} ${inDanger ? "in-danger" : ""}`}
                style={{
                  ["--pc" as string]: playerColor(p),
                  ["--ec" as string]: eyers[0] ? playerColor(eyers[0]) : "transparent",
                }}
              >
                <div className="seat-head">
                  <Avatar player={p} size={34} />
                  <span className="seat-name">
                    {p.name}
                    {p.id === me?.id && <span className="you-tag">you</span>}
                  </span>
                  <span className="seat-order mono dim">#{p.order + 1}</span>
                </div>
                {g ? (
                  <button
                    className="seat-gift"
                    disabled={!can}
                    onClick={() => tapOpened(g)}
                    aria-label={`${g.title}${can ? ", tap to yoink" : ""}`}
                  >
                    <div className="seat-gift-main">
                      <motion.div
                        key={g.id}
                        className="seat-gift-ico"
                        initial={{ scale: 0.3, rotate: -20 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: "spring", stiffness: 300, damping: 14 }}
                      >
                        <Icon slug={g.icon} size={tv ? 68 : 54} alt="" />
                      </motion.div>
                      <div className="seat-gift-text">
                        <div className="seat-gift-badges">
                          {g.rarity && <span className={`rarity-pill r-${g.rarity.toLowerCase()}`}>{g.rarity}</span>}
                          {g.hasSecret && (
                            <span className="secret-dot" title="Contains a sealed real gift link or IOU">
                              💌
                            </span>
                          )}
                        </div>
                        <strong>{g.title}</strong>
                      </div>
                    </div>
                    <div className="seat-gift-foot">
                      <span className="pips" aria-label={`Yoinked ${g.steals} of ${room.settings.maxSteals}`}>
                        {Array.from({ length: room.settings.maxSteals }).map((_, i) => (
                          <i key={i} className={i < g.steals ? "on" : ""} />
                        ))}
                        {g.frozen && (
                          <span className="frozen-tag">
                            <Icon slug="ice" size={15} /> frozen
                          </span>
                        )}
                        {!g.frozen && g.steals >= room.settings.maxSteals - 1 && (
                          <span className="hot-tag">🔥 1 to freeze</span>
                        )}
                        {!g.frozen && reason === "No take-backs" && <span className="dim small">no take-backs</span>}
                        {!g.frozen && reason === "Blocked this turn" && <span className="dim small">🛡️ blocked</span>}
                      </span>
                      {can && <span className="yoink-pill">{room.settings.duels && turn?.kind !== "final" ? "⚡ Yoink" : "Yoink"}</span>}
                    </div>
                    {inDanger && <span className="danger-banner">👀 Eyeing your gift!</span>}
                    {eyers.length > 0 && !isSel && !inDanger && (
                      <span className="eyeing-badge">
                        <Icon slug="eyes" size={18} />
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="seat-empty dim">
                    {isTurn
                      ? turn?.kind === "stolen"
                        ? "Robbed! Picking again…"
                        : "Deciding…"
                      : p.order > (room.players.find((x) => x.id === turn?.playerId)?.order ?? 0)
                        ? "Waiting for a turn"
                        : "Empty-handed"}
                  </div>
                )}
              </motion.div>
            );
          })}
        </section>
      </div>

      <aside className="table-side">
        <Feed />
      </aside>

      <ActionBar
        myTurn={myTurn}
        sel={sel}
        holder={player(sel?.holderId)}
        final={turn?.kind === "final"}
        duels={room.settings.duels}
        onAct={act}
        onKeep={() => client.send({ t: "keep" })}
        onCancel={() => setSelected(null)}
      />
    </div>
  );
}

function TurnBanner({
  current,
  myTurn,
  kind,
  victimName,
  eyeing,
  eyeingHolder,
  timer,
  remaining,
  duels,
}: {
  current?: PublicPlayer;
  myTurn: boolean;
  kind: "normal" | "stolen" | "final";
  victimName: string | null;
  eyeing?: PublicGift;
  eyeingHolder?: PublicPlayer;
  timer: React.ReactNode;
  remaining: number;
  duels: boolean;
}) {
  if (!current) return null;
  let title: string;
  let sub: string;
  if (myTurn) {
    title = kind === "final" ? "Last chance, it's you!" : kind === "stolen" ? "You got yoinked! Strike back." : "Your turn!";
    sub =
      kind === "final"
        ? "Swap your gift with anyone's (except frozen ones), or keep what you've got."
        : remaining > 0
          ? `Unwrap a box from under the tree, or tap a gift to ${duels ? "launch a YOINK Showdown!" : "yoink it."}`
          : "Yoink something!";
  } else {
    title = kind === "final" ? `Last chance for ${current.name}` : kind === "stolen" ? `${victimName} got robbed!` : `${current.name}'s turn`;
    sub =
      kind === "final"
        ? "They can swap with anyone, or keep their gift."
        : kind === "stolen"
          ? `${current.name} gets to unwrap or challenge someone right back.`
          : "Guard your gift — if they yoink yours, get ready to mash!";
  }
  return (
    <motion.section
      key={`${current.id}-${kind}`}
      className={`turn-banner card ${myTurn ? "mine" : ""}`}
      initial={{ y: -10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      aria-live="polite"
    >
      <Avatar player={current} size={52} />
      <div className="grow" style={{ minWidth: 0 }}>
        <h1 className="turn-title display">{title}</h1>
        <p className="muted turn-sub">
          {eyeing ? (
            <>
              <Icon slug="eyes" size={18} style={{ display: "inline", verticalAlign: "-3px" }} />{" "}
              {myTurn ? "You're" : `${current.name} is`} eyeing{" "}
              <strong>{eyeing.opened ? `${eyeingHolder?.name ?? "someone"}'s ${eyeing.title}` : `wrapped gift #${eyeing.slot + 1}`}</strong>
            </>
          ) : (
            sub
          )}
        </p>
      </div>
      {timer}
    </motion.section>
  );
}

function ActionBar({
  myTurn,
  sel,
  holder,
  final,
  duels,
  onAct,
  onKeep,
  onCancel,
}: {
  myTurn: boolean;
  sel?: PublicGift;
  holder?: PublicPlayer;
  final: boolean;
  duels: boolean;
  onAct: () => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const show = myTurn && (!!sel || final);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="action-bar"
          initial={{ y: 120 }}
          animate={{ y: 0 }}
          exit={{ y: 140 }}
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        >
          <div className="action-inner card">
            {sel ? (
              <>
                <div className="action-what">
                  {sel.opened ? <Icon slug={sel.icon} size={44} /> : <GiftBox wrap={sel.wrap} size={48} />}
                  <div style={{ minWidth: 0 }}>
                    <strong className="ellipsis">
                      {sel.opened
                        ? final
                          ? `Swap for ${sel.title}?`
                          : `${duels ? "Challenge" : "Yoink"} ${sel.title}?`
                        : "Unwrap this one?"}
                    </strong>
                    <span className="dim small ellipsis">
                      {sel.opened
                        ? `from ${holder?.name}${duels && !final ? " · 4.5s live tug-of-war" : ""}`
                        : sel.hint
                          ? `"${sel.hint}"`
                          : "Mystery awaits"}
                    </span>
                  </div>
                </div>
                <div className="row">
                  <button className="btn btn-ghost btn-sm" onClick={onCancel}>
                    Cancel
                  </button>
                  {sel.opened ? (
                    <button className="btn btn-yoink btn-lg" onClick={onAct} autoFocus>
                      {final ? "Swap!" : duels ? "⚡ YOINK DUEL!" : "YOINK!"}
                    </button>
                  ) : (
                    <button className="btn btn-primary btn-lg" onClick={onAct} autoFocus>
                      Unwrap!
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="action-what">
                  <Icon slug="hourglass-done" size={40} />
                  <span>Tap someone's gift to swap, or…</span>
                </div>
                <button className="btn btn-gold btn-lg" onClick={onKeep}>
                  Keep mine
                </button>
              </>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
