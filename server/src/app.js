import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthHandlers } from './auth.js';
import { BUCKETS, computeScorecard } from './cricket.js';
import { answerMatchQuestion, moderateChatMessage } from './ai.js';
import { formatBallMessage } from './wsHub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ db, wsHub, engine }) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const { signup, login, requireAuth, requireAdmin } = createAuthHandlers(db);

  // Sliding window rate limiter for chat: 5 messages per 10 seconds per user
  const chatTimestamps = new Map();

  function isChatRateLimited(userId) {
    const now = Date.now();
    const windowMs = 10_000;
    const limit = 5;
    const history = (chatTimestamps.get(userId) || []).filter((ts) => now - ts < windowMs);
    chatTimestamps.set(userId, history);
    return history.length >= limit;
  }

  function recordChatMessage(userId) {
    const history = chatTimestamps.get(userId) || [];
    history.push(Date.now());
    chatTimestamps.set(userId, history);
  }

  // In serverless mode (e.g. Vercel), advance the demo match on poll if >= 2.5s elapsed
  async function maybeAdvanceServerlessDemo(matchId) {
    if (!process.env.VERCEL || !engine || matchId !== 'demo') return;
    const m = db.prepare('SELECT updated_at, last_seq FROM matches WHERE id = ?').get('demo');
    if (!m) return;
    const elapsed = Date.now() - new Date(m.updated_at).getTime();
    if (m.last_seq === 0 || elapsed >= 2500) {
      try {
        await engine.simulateBall('demo');
      } catch {
        // ignore concurrent tick errors
      }
    }
  }

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Auth
  app.post('/api/auth/signup', signup);
  app.post('/api/auth/login', login);
  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // Matches
  app.get('/api/matches', async (_req, res) => {
    await maybeAdvanceServerlessDemo('demo');
    const matches = db.prepare('SELECT * FROM matches ORDER BY id ASC').all();
    const enriched = matches.map((m) => {
      const balls = db.prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC').all(m.id);
      const scorecard = computeScorecard(m, balls);
      return { id: m.id, ...scorecard };
    });
    res.json({ matches: enriched });
  });

  app.get('/api/matches/:id', async (req, res) => {
    await maybeAdvanceServerlessDemo(req.params.id);
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const balls = db.prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC').all(match.id);
    const scorecard = computeScorecard(match, balls);
    const summaries = db
      .prepare('SELECT * FROM innings_summaries WHERE match_id = ? ORDER BY innings ASC')
      .all(match.id)
      .map((s) => ({
        innings: s.innings,
        battingTeam: s.batting_team,
        runs: s.runs,
        wickets: s.wickets,
        overs: s.overs,
        summaryText: s.summary_text,
        highlights: JSON.parse(s.highlights_json),
      }));
    return res.json({ match: { id: match.id, ...scorecard, summaries } });
  });

  // Balls with replay since=<seq>
  app.get('/api/matches/:id/balls', async (req, res) => {
    await maybeAdvanceServerlessDemo(req.params.id);
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const since = Math.max(0, Number.parseInt(String(req.query.since ?? '0'), 10) || 0);
    const rows = db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC')
      .all(req.params.id, since);

    return res.json({ balls: rows.map(formatBallMessage) });
  });

  // Predictions
  app.post('/api/matches/:id/predictions', requireAuth, (req, res) => {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'completed') {
      return res.status(409).json({ error: 'Match has already completed' });
    }

    const { innings, over, bucket } = req.body || {};
    const innNum = Number(innings);
    const overNum = Number(over);

    if (!Number.isInteger(innNum) || innNum < 1 || innNum > 2) {
      return res.status(400).json({ error: 'innings must be 1 or 2' });
    }
    if (!Number.isInteger(overNum) || overNum < 1 || overNum > match.max_overs) {
      return res.status(400).json({ error: `over must be between 1 and ${match.max_overs}` });
    }
    if (!BUCKETS.includes(bucket)) {
      return res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+' });
    }

    // Lock check: once an over has started (at least 1 ball bowled in it) or passed, predictions are locked
    if (innNum < match.current_innings) {
      return res.status(409).json({ error: 'Innings already completed; predictions locked' });
    }
    if (innNum === match.current_innings) {
      const started = db
        .prepare('SELECT 1 FROM balls WHERE match_id = ? AND innings = ? AND over_num >= ? LIMIT 1')
        .get(match.id, innNum, overNum);
      if (started) {
        return res.status(409).json({ error: `Over ${overNum} has already started; predictions are locked` });
      }
    }

    const existing = db
      .prepare(
        'SELECT id FROM predictions WHERE match_id = ? AND user_id = ? AND innings = ? AND over_num = ?'
      )
      .get(match.id, req.user.id, innNum, overNum);
    if (existing) {
      return res.status(409).json({ error: 'You already submitted a prediction for this over' });
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO predictions (id, match_id, user_id, innings, over_num, bucket, status, points_awarded, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, ?)`
    ).run(id, match.id, req.user.id, innNum, overNum, bucket, now);

    return res.status(201).json({
      prediction: {
        id,
        matchId: match.id,
        userId: req.user.id,
        innings: innNum,
        over: overNum,
        bucket,
        status: 'pending',
        pointsAwarded: 0,
        createdAt: now,
      },
    });
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, (req, res) => {
    const rows = db
      .prepare(
        'SELECT * FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY innings DESC, over_num DESC'
      )
      .all(req.params.id, req.user.id);
    res.json({
      predictions: rows.map((r) => ({
        id: r.id,
        innings: r.innings,
        over: r.over_num,
        bucket: r.bucket,
        status: r.status,
        actualRuns: r.actual_runs,
        pointsAwarded: r.points_awarded,
        createdAt: r.created_at,
      })),
    });
  });

  // Leaderboard
  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const rows = db
      .prepare(
        `SELECT
          u.id AS userId,
          u.name AS name,
          COALESCE(SUM(p.points_awarded), 0) AS points,
          COUNT(p.id) AS totalPredictions,
          SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END) AS exactHits
         FROM predictions p
         JOIN users u ON u.id = p.user_id
         WHERE p.match_id = ?
         GROUP BY u.id, u.name
         ORDER BY points DESC, exactHits DESC, totalPredictions ASC`
      )
      .all(req.params.id);

    return res.json({ leaderboard: rows });
  });

  // Chat
  app.get('/api/matches/:id/chat', (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const rows = db
      .prepare(
        'SELECT id, match_id, user_id, user_name, text, created_at FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT 50'
      )
      .all(req.params.id)
      .reverse();

    return res.json({
      messages: rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        createdAt: r.created_at,
      })),
    });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 300) {
      return res.status(400).json({ error: 'Chat message must be between 1 and 300 characters' });
    }

    if (isChatRateLimited(req.user.id)) {
      return res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds' });
    }

    const mod = await moderateChatMessage(text);
    if (!mod.allowed) {
      return res.status(422).json({ error: mod.reason || 'Message blocked by moderation' });
    }

    recordChatMessage(req.user.id);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO chat_messages (id, match_id, user_id, user_name, text, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, match.id, req.user.id, req.user.name, text, now);

    const chatEvent = {
      type: 'chat',
      id,
      matchId: match.id,
      userId: req.user.id,
      userName: req.user.name,
      text,
      createdAt: now,
    };

    await wsHub.publishEvent(match.id, chatEvent);
    return res.status(201).json({ message: chatEvent });
  });

  // Ask the match (M6b)
  app.post('/api/matches/:id/ask', async (req, res) => {
    const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const question = String(req.body?.question || '').trim();
    if (!question) {
      return res.status(400).json({ error: 'question is required' });
    }

    const balls = db.prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC').all(match.id);
    const result = await answerMatchQuestion(question, match, balls);
    return res.json(result);
  });

  // Admin-only ball simulation endpoint
  app.post('/api/matches/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const result = await engine.simulateBall(match.id, req.body || {});
    return res.status(201).json(result);
  });

  // Serve built frontend in production if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}
