// End-to-end smoke test against a running server: humans + bots play a full game WITH
// live 20Hz tug-of-war duels, secret gift custody, snowballs, and Crowd Favorite voting!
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
    const me = { id: null, ws, fx: 0, duelFrames: 0, errors: [], wonSecret: null };
    let wrapped = false;
    let lastTurn = -1;
    let voted = false;
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", room: code, name, avatar: "fox" }));
    ws.onerror = (e) => reject(new Error("ws error " + e.message));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === "welcome") {
        me.id = m.you.playerId;
        isHost = m.room.hostId === me.id;
        log(name, "welcome; host?", isHost);
      }
      if (m.t === "error") {
        me.errors.push(m.message);
        log(name, "ERROR", m.message);
      }
      if (m.t === "fx") me.fx++;
      if (m.t === "duel") {
        me.duelFrames++;
        const d = m.duel;
        if (d.thiefId === me.id || d.defenderId === me.id) {
          ws.send(JSON.stringify({ t: "tug" }));
        } else {
          ws.send(JSON.stringify({ t: "tug", side: "thief" }));
        }
      }
      if (m.t === "state" && "myGiftId" in m) me.myGiftId = m.myGiftId;
      if (m.t === "state" && m.wonSecret) me.wonSecret = m.wonSecret;
      if (m.t !== "state" && m.t !== "welcome") return;
      const r = m.room;
      isHost = r.hostId === me.id;
      if (isHost && r.phase === "lobby" && r.players.length >= 3 + humans && !me.started) {
        me.started = true;
        ws.send(JSON.stringify({ t: "settings", settings: { turnSeconds: 20, duels: true } }));
        ws.send(JSON.stringify({ t: "start" }));
        log("host started");
      }
      if (r.phase === "wrapping" && !wrapped) {
        wrapped = true;
        ws.send(
          JSON.stringify({
            t: "wrap",
            title: `${name}'s mystery mug`,
            icon: "auto",
            hint: "clinks",
            secret: `IOU: Coffee from ${name}`,
            wrap: { pattern: "dots", paper: 1, ribbon: 2 },
          }),
        );
      }
      if (r.phase === "playing" && !r.duel && r.turn && r.turn.playerId === me.id && r.turn.n !== lastTurn) {
        lastTurn = r.turn.n;
        const blocked = new Set(r.turn.blockedGifts ?? []);
        const stealable = r.gifts.filter(
          (g) => g.opened && !g.frozen && g.holderId !== me.id && g.id !== r.turn.noStealBack && !blocked.has(g.id),
        );
        const all = r.gifts.filter((g) => !g.opened);
        const pile = all.filter((g) => g.id !== me.myGiftId).length ? all.filter((g) => g.id !== me.myGiftId) : all;
        setTimeout(() => {
          if (r.turn.kind === "final") ws.send(JSON.stringify({ t: "keep" }));
          else if (stealable.length && Math.random() < 0.65)
            ws.send(JSON.stringify({ t: "steal", giftId: stealable[0].id }));
          else ws.send(JSON.stringify({ t: "open", giftId: pile[0].id }));
        }, 250);
      }
      if (r.phase === "reveal" && !voted && r.gifts.length) {
        voted = true;
        ws.send(JSON.stringify({ t: "vote", giftId: r.gifts[0].id }));
      }
      if (r.phase === "reveal" && r.recap?.story && !me.done) {
        me.done = true;
        log(
          name,
          "REVEAL. steals:",
          r.recap.totalSteals,
          "blocks:",
          r.recap.totalBlocks,
          "duelFrames:",
          me.duelFrames,
          "awards:",
          r.recap.awards.map((a) => a.title).join(", "),
        );
        log("story:", r.recap.story);
        resolve(me);
      }
    };
  });
}

const timeout = setTimeout(() => {
  log("TIMEOUT");
  process.exit(1);
}, 240_000);
const ps = [player("Hosty")];
for (let i = 1; i < humans; i++) ps.push(player(`Guest${i}`));
const done = await Promise.all(ps);
clearTimeout(timeout);
log("fx seen:", done.map((d) => d.fx).join(","), "duelFrames:", done.map((d) => d.duelFrames).join(","), "errors:", done.flatMap((d) => d.errors).length);
const recapRes = await fetch(`${base}/api/recap/${code}`);
const recap = await recapRes.json();
log("recap api ok:", !!recap.story, "cdn-cache:", recapRes.headers.get("netlify-cdn-cache-control") || recapRes.headers.get("cache-control"));
done.forEach((d) => d.ws.close());
process.exit(0);
