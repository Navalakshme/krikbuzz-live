# Krikbuzz Live

A real-time, mobile-first cricket match centre built with **Node.js (Express + `ws` + `node:sqlite`)** and **React + Vite + Tailwind CSS**.

## Features Implemented
- **M1 Auth & Roles**: JWT Bearer authentication (`/api/auth/signup`, `/api/auth/login`) with `fan` and `admin` roles enforced server-side. Public signup always creates `fan`; `POST /api/matches/:id/simulate` is `admin`-only.
- **M2 Live Feed & Scorecard**: Every delivery is persisted with a monotonic `seq` number per match. Scorecard calculates runs, wickets, overs (legal balls only), and run rate accurately to the ball.
- **M3 Realtime WebSocket Hub & Replay**: `/ws?matchId=<id>&since=<seq>` fans out every ball in `< 1s`. Reconnecting clients pass `since=<lastSeq>` and receive all missed balls in ascending `seq` order before live deliveries (buffered during replay so zero balls are lost or duplicated).
- **M4 Over Predictions & Leaderboard**: Fans predict the next over's runs bucket (`0-5`, `6-10`, `11+`). Locked as soon as the over starts, 1 prediction per fan per over, scored automatically at over end (`10` pts exact, `3` pts adjacent), with a live leaderboard.
- **M5 Fan Chat**: Realtime match chat with a sliding-window rate limit (5 messages / 10s → HTTP `429`) and AI + rule-based moderation (HTTP `422`).
- **M6 Grounded AI**:
  - **Ball Commentary**: Non-blocking 1-line commentary generated from ball data only, never delaying the live feed.
  - **Ask the Match**: Answers questions strictly from stored ball/scorecard aggregates, never inventing stats, and refuses unanswerable questions (e.g., weather, salaries, future predictions).
- **G1 Redis Pub/Sub Scaling**: Set `REDIS_URL` to fan out WebSocket events across multiple server instances via Redis Pub/Sub.
- **G2 Innings Summary**: Automatically generates an innings summary with 3 highlights when an innings concludes.
- **Bonus**:
  - **Wicket Push Notifications** via Browser Notification API.
  - **Offline Scorecard PWA** (`manifest.json` + `sw.js` + `localStorage` scorecard cache).
  - **Voice "Ask the Match"** via Web Speech API.

## Quick Start

```bash
# 1. Install server & client dependencies
npm install
npm --prefix client install

# 2. Build the React PWA client
npm run build:client

# 3. Start the server (serves API, WebSocket hub, demo ball simulator, and built client)
npm start
```

Open `http://localhost:3000` in your browser.
Default seeded admin account: `admin@krikbuzz.live` / `admin123` (configurable via `.env`).

## Running Tests

```bash
npm test
```

Runs:
- `tests/unit.test.js` — Scorecard math, prediction scoring, moderation, AI grounding/refusal.
- `tests/contract.test.js` — All required HTTP API contracts, auth roles, prediction locking, chat rate limits & moderation.
- `tests/realtime.test.js` — 50 concurrent WebSocket clients receiving live balls within 1 second, plus reconnect replay ordering.

## Walkthrough Notes
- **How a reconnecting fan gets missed balls**: The client tracks `lastSeqRef` and reconnects to `/ws?matchId=demo&since=<lastSeq>`. The server sets `replaying = true` on that socket, streams `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`, buffers any concurrent live events in `state.buffer`, flushes non-duplicate buffered events, and then switches to live streaming.
- **How we stop AI from inventing stats**: Before calling any LLM, `buildVerifiedMatchFacts()` computes exact aggregates from SQLite `balls`. Out-of-scope topics are refused immediately, and the LLM prompt strictly forbids any number or fact outside the provided JSON (with a deterministic verified-stats engine as fallback).
- **What breaks first at 100,000 fans**: Single-process SQLite write/read contention and single-node WebSocket file-descriptor/memory fan-out. Solution: move to Postgres with read replicas + Redis Pub/Sub (`REDIS_URL`) across horizontally scaled stateless WS edge nodes, and cache `GET /api/matches/:id/balls` / scorecard snapshots in Redis/CDN.
