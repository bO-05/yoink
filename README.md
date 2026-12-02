# YOINK! — the White Elephant gift swap, live

A real-time holiday party game for 3–16 players. Everyone wraps a mystery gift. On your turn you unwrap one from under the tree, or **yoink** (steal) a gift someone already opened. Robbed players go again, gifts freeze after a few steals, and the first player gets one last swap. Then the big reveal shows who brought what.

No sign-up and nothing to install. Players join from their phones with a 4-letter code or a QR code. Short on people? Add bots: twelve characters with their own personalities who steal (or politely don't).

Built for **Netlify Unwrapped 2026, week 1 (Gifting or Games)**. Featured primitive: **Netlify Server**.

## How it uses Netlify Server

A party game is stateful and live, so YOINK! runs on one long-lived Netlify Server process (`netlify/server/index.ts`):

| Need | How |
| --- | --- |
| Everyone sees the same moment | One WebSocket per player through `upgradeWebSocket()` on `/api/ws`. The server broadcasts state, unwrap/yoink effects, reactions and "who's eyeing which gift". |
| A turn clock that never stalls | Each turn's deadline is a real timer in the server process. When it fires, the server plays a fair move for that player, even if nobody is connected. |
| Bots that think on their own | Bot brains run in the server. They glance at gifts (players see them looking), wait a human-ish moment, then decide using taste, greed and how hotly a gift is contested. |
| Surviving deploys and scale-to-zero | Rooms are snapshotted to **Netlify Blobs** after changes. When a new deploy goes live, the superseded instance notices (it polls which deploy is published), flushes every room and closes sockets with code `1012`; `onShutdown` does the same on scale-down. Clients reconnect at once (about 300 ms in testing), and the new instance restores the room from Blobs and re-arms its timers. |
| Observability | `onHealthCheck` reports rooms, sockets and players as named metrics. `/api/stats` powers the live panels on the landing and `/how` pages. |
| A fair referee | Every move is validated on the server. Wrapped gift contents and gift givers are never sent to browsers before the reveal. Messages are size-capped and rate-limited. |

Extras: **Netlify AI Gateway** (no API keys) gives Pip the elf a witty appraisal for each custom gift and writes the end-of-game recap. Every AI call has a hard timeout and a written fallback, so the game never waits on a model.

## Project layout

```
netlify/server/index.ts   Netlify Server entry: routes, WebSocket upgrade, lifecycle hooks
netlify/server/hub.ts     Rooms in memory: sockets, timers, bots, broadcasts, persistence
netlify/server/game.ts    Pure rules engine (no I/O), fully unit-tested
netlify/server/bots.ts    Bot decision-making and personalities
netlify/server/ai.ts      AI Gateway calls with timeouts and fallbacks
netlify/server/store.ts   Netlify Blobs persistence
src/                      React client (Vite), screens, synthesized sound, SVG gift wrap
tests/game.test.ts        Rules tests, including 1,500 random full games
scripts/smoke.mjs         End-to-end WebSocket game against a running server
```

## Run it locally

Requires Node 24+ and Netlify CLI 27.17+.

```bash
npm install
netlify dev            # starts Vite + Netlify Server
# open http://localhost:5173 (Vite proxies /api and the WebSocket to the server)
npm test               # rules engine tests
node scripts/smoke.mjs http://localhost:8888 2   # full game over WebSockets
```

## Credits

3D emoji are [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT). Sound effects are synthesized in the browser with Web Audio. Font: Bricolage Grotesque (OFL).
