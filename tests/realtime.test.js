import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/src/index.js';

let srv;
let baseUrl;
let wsBase;
let adminToken;

test.before(async () => {
  srv = await startServer({
    port: 0,
    dbPath: ':memory:',
    enableSimulator: false,
  });
  baseUrl = `http://localhost:${srv.port}`;
  wsBase = `ws://localhost:${srv.port}`;

  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.ADMIN_EMAIL || 'admin@krikbuzz.live',
      password: process.env.ADMIN_PASSWORD || 'admin123',
    }),
  });
  const data = await res.json();
  adminToken = data.token;
});

test.after(async () => {
  await srv.stop();
});

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (raw) => {
      try {
        messages.push(JSON.parse(raw.toString()));
      } catch {
        // ignore
      }
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

test('50 concurrent WebSocket clients receive every ball within 1 second', async () => {
  const clients = await Promise.all(
    Array.from({ length: 50 }, () => connectWs(`${wsBase}/ws?matchId=demo`))
  );

  const start = Date.now();
  const simRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ runsOffBat: 6, extras: 0, isLegal: true, isWicket: false }),
  });
  assert.equal(simRes.status, 201);
  const { ball } = await simRes.json();

  // Wait until all 50 clients have received ball seq
  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error('Timeout waiting for 50 clients')), 1000);
    const check = setInterval(() => {
      const allReceived = clients.every((c) =>
        c.messages.some((m) => m.type === 'ball' && m.seq === ball.seq)
      );
      if (allReceived) {
        clearInterval(check);
        clearTimeout(deadline);
        resolve();
      }
    }, 10);
  });

  const elapsed = Date.now() - start;
  assert.ok(elapsed < 1000, `Expected < 1000ms fan-out, took ${elapsed}ms`);

  for (const c of clients) c.ws.close();
});

test('Reconnecting client with since=<seq> receives missed balls in order before live ones', async () => {
  // Simulate 3 more balls (seq 2, 3, 4)
  for (let i = 0; i < 3; i++) {
    await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ runsOffBat: 1, extras: 0, isLegal: true, isWicket: false }),
    });
  }

  // Reconnect with since=1 -> should receive seq 2, 3, 4 in order
  const client = await connectWs(`${wsBase}/ws?matchId=demo&since=1`);

  // Also simulate live ball 5 immediately
  await fetch(`${baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ runsOffBat: 4, extras: 0, isLegal: true, isWicket: false }),
  });

  await new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error('Timeout waiting for replay + live')), 1500);
    const check = setInterval(() => {
      const ballSeqs = client.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
      if (ballSeqs.includes(5)) {
        clearInterval(check);
        clearTimeout(deadline);
        resolve();
      }
    }, 15);
  });

  const ballSeqs = client.messages.filter((m) => m.type === 'ball').map((m) => m.seq);
  assert.deepEqual(ballSeqs, [2, 3, 4, 5]);
  client.ws.close();
});
