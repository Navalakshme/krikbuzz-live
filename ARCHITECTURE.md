# Krikbuzz Live — Architecture

## 1. System Overview

```
+---------------------------+        HTTPS / WSS         +----------------------------------+
|   Mobile-First React PWA  | <------------------------> |   Express + ws Server (Node 26)  |
|  - Scoreboard & Ball Feed |                            |  - REST API (/api/*)             |
|  - Over Predictions       |   Fallback: 2.8s HTTP Poll |  - WebSocket Hub (/ws)           |
|  - Fan Chat & Ask AI      |   (on serverless Vercel)   |  - Ball Simulator Loop (2.5s)    |
|  - Offline SW + Cache     |                            |  - Grounded AI + Moderation      |
+---------------------------+                            +----------------+-----------------+
                                                                          |
                                                    +---------------------+---------------------+
                                                    |                                           |
                                                    v                                           v
                                       +-------------------------+                 +-------------------------+
                                       |  SQLite (node:sqlite)   |                 | Pub/Sub Adapter         |
                                       |  - users, matches       |                 | - In-memory (default)   |
                                       |  - balls (seq indexed)  |                 | - Redis (REDIS_URL)     |
                                       |  - predictions, chat    |                 +-------------------------+
                                       |  - innings_summaries    |
                                       +-------------------------+
```

## 2. Data Model (`server/src/db.js`)

- **`users`**: `id`, `email` (unique), `password_hash` (bcrypt), `name`, `role` (`'fan' | 'admin'`), `created_at`.
- **`matches`**: `id` (`'demo'`), `title`, `team_a`, `team_b`, `format`, `max_overs`, `status`, `current_innings`, `target_runs`, `last_seq`, `updated_at`.
- **`balls`**: `id`, `match_id`, `seq` (unique per match), `innings`, `over_num`, `ball_in_over`, `batter`, `non_striker`, `bowler`, `runs_off_bat`, `extras`, `extra_type`, `total_runs`, `is_legal`, `is_wicket`, `wicket_type`, `dismissed_batter`, `commentary`, `created_at`. Indexed on `(match_id, seq)`.
- **`predictions`**: `id`, `match_id`, `user_id`, `innings`, `over_num`, `bucket` (`'0-5' | '6-10' | '11+'`), `status`, `actual_runs`, `points_awarded`, `created_at`. Unique constraint on `(match_id, user_id, innings, over_num)`.
- **`chat_messages`**: `id`, `match_id`, `user_id`, `user_name`, `text`, `created_at`.
- **`innings_summaries`**: `id`, `match_id`, `innings`, `batting_team`, `runs`, `wickets`, `overs`, `highlights_json`, `summary_text`, `created_at`.

## 3. Real-Time Delivery & Reconnect Replay (`server/src/wsHub.js`)

1. Live balls are persisted to SQLite with a monotonic `seq` and immediately published to the match channel (never blocked by LLM commentary generation).
2. Reconnecting clients connect to `/ws?matchId=<id>&since=<lastSeq>`.
3. The server sets `state.replaying = true`, streams `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`, buffers any concurrent live events in `state.buffer`, flushes non-duplicate buffered events (`seq > lastSentSeq`), and then switches to live delivery.

## 4. Grounded AI & Guardrails (`server/src/ai.js`)

- **Ball Commentary (M6a)**: Runs asynchronously after ball broadcast; prompt receives only the single delivery's JSON facts.
- **Ask the Match (M6b)**: `buildVerifiedMatchFacts()` computes exact totals, run rates, top scorer, and top bowler from SQLite `balls` first. Unanswerable topics (weather, salaries, future outcomes) are refused immediately; LLM calls receive only the verified JSON with strict refusal instructions and a deterministic stats fallback.
- **Chat Moderation (M5)**: Sliding-window rate limit (5 messages / 10s -> `429`) + regex & LLM abuse filter (`422`).

## 5. Trade-Offs & Scaling to 100,000 Fans

- **Current Choice**: Single-process Node.js + `node:sqlite` + in-memory Pub/Sub for zero-dependency setup, plus a Vercel `/api/index.js` serverless entry point with automatic HTTP polling fallback when `/ws` is unavailable.
- **What Breaks First at 100,000 Fans**:
  1. SQLite write/read contention under heavy concurrent predictions and chat.
  2. Single-node WebSocket socket/memory fan-out limits.
- **Scaling Path**:
  1. Swap `db.js` to Postgres with connection pooling and read replicas.
  2. Enable `REDIS_URL` in `pubsub.js` to fan out across horizontally scaled stateless WebSocket nodes behind a load balancer.
  3. Cache `/api/matches/:id/balls` replay slices and scorecard snapshots in Redis.
