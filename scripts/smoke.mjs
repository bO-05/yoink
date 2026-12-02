// End-to-end smoke test against a running server: one human + bots play a full game over WebSockets.
// Usage: node scripts/smoke.mjs [baseUrl] [humans]
const base = process.argv[2] || "http://localhost:8888";
const humans = Number(process.argv[3] || 2);
const wsBase = base.replace(/^http/, "ws");
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

const res = await fetch(`${base}/api/rooms`, { method: "POST", body: JSON.stringify({ bots: 3 }) });
const { code } = await res.json();
log("room", code);

function player(name) {
  let isHost = false;
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/api/ws`);
    const me = { id: null, ws, fx: 0, errors: [] };
    let wrapped = false;
    let lastTurn = -1;
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", room: code, name, avatar: "fox" }));
    ws.onerror = (e) => reject(new Error("ws error " + e.message));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === "welcome") {
        me.id = m.you.playerId;
        isHost = m.room.hostId === me.id;
        log(name, "welcome; host?", m.room.hostId === me.id);
      }
      if (m.t === "error") {
        me.errors.push(m.message);
        log(name, "ERROR", m.message);
      }
      if (m.t === "fx") me.fx++;
      if (m.t === "state" && m.myGiftId) me.myGiftId = m.myGiftId;
      if (m.t !== "state" && m.t !== "welcome") return;
      const r = m.room;
      isHost = r.hostId === me.id;
      if (isHost && r.phase === "lobby" && r.players.length >= 3 + humans && !me.started) {
        me.started = true;
        ws.send(JSON.stringify({ t: "settings", settings: { turnSeconds: 20 } }));
        ws.send(JSON.stringify({ t: "start" }));
        log("host started");
      }
      if (r.phase === "wrapping" && !wrapped) {
        wrapped = true;
        ws.send(JSON.stringify({ t: "wrap", title: `${name}'s mystery mug`, icon: "auto", hint: "clinks", wrap: { pattern: "dots", paper: 1, ribbon: 2 } }));
      }
      if (r.phase === "playing" && r.turn && r.turn.playerId === me.id && r.turn.n !== lastTurn) {
        lastTurn = r.turn.n;
        const stealable = r.gifts.filter((g) => g.opened && !g.frozen && g.holderId !== me.id && g.id !== r.turn.noStealBack);
        const all = r.gifts.filter((g) => !g.opened);
        const pile = all.filter((g) => g.id !== me.myGiftId).length ? all.filter((g) => g.id !== me.myGiftId) : all;
        setTimeout(() => {
          if (r.turn.kind === "final") ws.send(JSON.stringify({ t: "keep" }));
          else if (stealable.length && Math.random() < 0.5) ws.send(JSON.stringify({ t: "steal", giftId: stealable[0].id }));
          else ws.send(JSON.stringify({ t: "open", giftId: pile[0].id }));
        }, 300);
      }
      if (r.phase === "reveal" && r.recap?.story && !me.done) {
        me.done = true;
        log(name, "REVEAL. steals:", r.recap.totalSteals, "awards:", r.recap.awards.map((a) => a.title).join(", "));
        log("story:", r.recap.story);
        log("final:", r.gifts.map((g) => `${g.title} -> ${r.players.find((p) => p.id === g.holderId)?.name}`).join(" | "));
        resolve(me);
      }
    };
  });
}

const timeout = setTimeout(() => {
  log("TIMEOUT");
  process.exit(1);
}, 240_000);
const ps = [player("Hosty", true)];
for (let i = 1; i < humans; i++) ps.push(player(`Guest${i}`, false));
const done = await Promise.all(ps);
clearTimeout(timeout);
log("fx seen:", done.map((d) => d.fx).join(","), "errors:", done.flatMap((d) => d.errors).length);
const recap = await (await fetch(`${base}/api/recap/${code}`)).json();
log("recap api ok:", !!recap.story);
done.forEach((d) => d.ws.close());
process.exit(0);
