# YOINK! — The White Elephant Gift Swap, Live

A real-time holiday party game for **3–16 players + an unlimited live audience**, built for **Netlify Unwrapped 2026 (Week 1: Gifting or Games)** on **Netlify Server**.

- **Live YOINK Showdowns (20 Hz server-authoritative tug-of-war):** Trying to steal someone's gift launches a 4.5-second live tug-of-war ribbon duel across every screen — mash to pull it away or defend and block the thief cold, while the live crowd cheers!
- **Real Gift Custody (optional):** Attach a real gift link or secret IOU while wrapping. It stays sealed on the server and is delivered privately ONLY to the authenticated final winner at the Big Reveal.
- **Stage Mode (`/stage/:code`) + Unlimited Crowd:** Put Stage Mode on a TV or livestream; unlimited spectators scan the QR code to lob snowballs, cheer duels, and vote for **Crowd Favorite**.
- **Bespoke AI Collectible Cards + Trash-Talking Bots:** One fast Netlify AI Gateway call per custom gift produces Pip the elf's roast, rarity tier, comedic retail value, matching 3D icon, and 3 gift-specific bot reactions.
- **Shareable Recap + Downloadable Party Poster (PNG):** Every finished party gets a durable CDN-cached recap page and a downloadable PNG poster.

## How it uses Netlify Server

| Primitive / Hook | How YOINK! uses it |
| --- | --- |
| `upgradeWebSocket(req, { idleTimeout: 25 })` | Persistent bidirectional sockets on `/api/ws` for 20 Hz duel physics, live multiplayer cursors, snowballs, turn sync, and crowd voting. |
| `onStart()` | Pre-warms the Netlify Blobs store and records warm-boot latency before accepting traffic. |
| `onHealthCheck()` | Reports real **ORCA `utilization`** (`websocket_pool`, `active_rooms`, `live_duels`) plus `namedMetrics` for load-aware routing and observability. |
| `onShutdown({ drained })` + `context.waitUntil()` | Awaits in-flight AI/Blob background tasks, snapshots all rooms to Netlify Blobs, and closes sockets with code `1012` for ~300 ms zero-loss reconnects. |
| `config = { path: "/api/*", scale: { max: 1 } }` | Single authoritative physics hub for in-memory rooms; Blobs + `1012` handoff provide durability across deploys and scale-to-zero. |
| `Netlify-CDN-Cache-Control: durable` | Completed `/api/recap/:code` responses are cached durably on Netlify's CDN so viral recap links cost zero server compute. |
| **Live Server Inspector** | Click the green `Netlify Server` pill in any game (or visit `/how`) to watch live WebSocket frames, ORCA utilization, and run an interactive disconnect/reconnect recovery test. |

## Run locally

Requires Node 24+ and Netlify CLI 27.17+.

```bash
npm install
netlify dev                                       # starts Vite + Netlify Server
# browse http://localhost:5173 (proxies /api + /api/ws to :8888)
npm test                                          # 10 test suites including 1,500 simulated full games with duels
node scripts/smoke.mjs http://localhost:8888 2    # full WebSocket multiplayer + duel smoke test
```

## Credits

3D emoji: [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT). Sound effects: synthesized in-browser with the Web Audio API. Typeface: Bricolage Grotesque (OFL).
