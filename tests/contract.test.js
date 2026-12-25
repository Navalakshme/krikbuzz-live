import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/src/index.js';

let srv;
let baseUrl;

test.before(async () => {
  srv = await startServer({
    port: 0,
    dbPath: ':memory:',
    enableSimulator: false,
  });
  baseUrl = `http://localhost:${srv.port}`;
});

test.after(async () => {
  await srv.stop();
});

async function jsonReq(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('GET /api/health returns ok', async () => {
  const { status, data } = await jsonReq('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(data, { status: 'ok' });
});

test('Auth signup, login, and role enforcement on /simulate', async () => {
  const signup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: { email: 'fan1@test.com', password: 'password123', name: 'Fan One' },
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');

  const fanLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: { email: 'fan1@test.com', password: 'password123' },
  });
  assert.equal(fanLogin.status, 200);
  const fanToken = fanLogin.data.token;

  // Unauthenticated simulate -> 401
  const noAuthSim = await jsonReq('/api/matches/demo/simulate', { method: 'POST', body: {} });
  assert.equal(noAuthSim.status, 401);

  // Fan simulate -> 403
  const fanSim = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    token: fanToken,
    body: {},
  });
  assert.equal(fanSim.status, 403);

  // Admin simulate -> 201
  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: { email: process.env.ADMIN_EMAIL || 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD || 'admin123' },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, 'admin');
  const adminToken = adminLogin.data.token;

  const sim1 = await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runsOffBat: 4, extras: 0, isLegal: true, isWicket: false, batter: 'R. Sharma', bowler: 'M. Starc' },
  });
  assert.equal(sim1.status, 201);
  assert.equal(sim1.data.ball.seq, 1);

  // Replay endpoint returns balls after since
  const replay = await jsonReq('/api/matches/demo/balls?since=0');
  assert.equal(replay.status, 200);
  assert.equal(replay.data.balls.length, 1);
  assert.equal(replay.data.balls[0].seq, 1);
});

test('Predictions: locking, no duplicates, scoring, and leaderboard', async () => {
  const adminLogin = await jsonReq('/api/auth/login', {
    method: 'POST',
    body: { email: process.env.ADMIN_EMAIL || 'admin@krikbuzz.live', password: process.env.ADMIN_PASSWORD || 'admin123' },
  });
  const adminToken = adminLogin.data.token;

  const fanSignup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: { email: 'predictor@test.com', password: 'password123', name: 'Predictor' },
  });
  const fanToken = fanSignup.data.token;

  // Over 1 already started in previous test -> should be locked (409)
  const lockedPred = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 1, bucket: '0-5' },
  });
  assert.equal(lockedPred.status, 409);

  // Over 2 has not started -> allowed (201)
  const pred2 = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 2, bucket: '6-10' },
  });
  assert.equal(pred2.status, 201);

  // Duplicate prediction for same over -> 409
  const dupPred = await jsonReq('/api/matches/demo/predictions', {
    method: 'POST',
    token: fanToken,
    body: { innings: 1, over: 2, bucket: '0-5' },
  });
  assert.equal(dupPred.status, 409);

  // Finish over 1 (5 more legal balls)
  for (let i = 0; i < 5; i++) {
    await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runsOffBat: 1, extras: 0, isLegal: true, isWicket: false },
    });
  }

  // Bowl over 2: 6 balls x 1 run + 1 ball x 2 = 7 runs (in 6-10 bucket -> +10 pts)
  for (let i = 0; i < 5; i++) {
    await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runsOffBat: 1, extras: 0, isLegal: true, isWicket: false },
    });
  }
  await jsonReq('/api/matches/demo/simulate', {
    method: 'POST',
    token: adminToken,
    body: { runsOffBat: 2, extras: 0, isLegal: true, isWicket: false },
  });

  const lb = await jsonReq('/api/matches/demo/leaderboard');
  assert.equal(lb.status, 200);
  const entry = lb.data.leaderboard.find((r) => r.name === 'Predictor');
  assert.ok(entry);
  assert.equal(entry.points, 10);
});

test('Chat moderation (422) and rate limit (429) and Ask the Match', async () => {
  const signup = await jsonReq('/api/auth/signup', {
    method: 'POST',
    body: { email: 'chatter@test.com', password: 'password123', name: 'Chatter' },
  });
  const token = signup.data.token;

  // Abusive message -> 422
  const abuse = await jsonReq('/api/matches/demo/chat', {
    method: 'POST',
    token,
    body: { text: 'You are a fucking idiot' },
  });
  assert.equal(abuse.status, 422);

  // 5 valid messages -> 201, 6th within 10s -> 429
  for (let i = 1; i <= 5; i++) {
    const ok = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      token,
      body: { text: `Great shot #${i}!` },
    });
    assert.equal(ok.status, 201);
  }
  const sixth = await jsonReq('/api/matches/demo/chat', {
    method: 'POST',
    token,
    body: { text: 'Message 6 too fast' },
  });
  assert.equal(sixth.status, 429);

  // Ask the match
  const ask = await jsonReq('/api/matches/demo/ask', {
    method: 'POST',
    body: { question: 'Who is the top scorer?' },
  });
  assert.equal(ask.status, 200);
  assert.ok(typeof ask.data.answer === 'string' && ask.data.answer.length > 0);
});
