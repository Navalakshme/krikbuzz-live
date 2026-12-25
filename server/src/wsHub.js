import { WebSocketServer, WebSocket } from 'ws';

export function formatBallMessage(row) {
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.match_id,
    innings: row.innings,
    over: row.over_num,
    ballInOver: row.ball_in_over,
    batter: row.batter,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    runsOffBat: row.runs_off_bat,
    extras: row.extras,
    extraType: row.extra_type,
    totalRuns: row.total_runs,
    isLegal: Boolean(row.is_legal),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type,
    dismissedBatter: row.dismissed_batter,
    commentary: row.commentary,
    createdAt: row.created_at,
  };
}

export function createWsHub({ server, db, pubsub }) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const matchClients = new Map(); // matchId -> Set<clientState>
  const matchUnsubscribers = new Map();

  async function ensureSubscribed(matchId) {
    if (matchUnsubscribers.has(matchId)) return;
    const channel = `krikbuzz:match:${matchId}`;
    const unsub = await pubsub.subscribe(channel, (event) => {
      broadcastToLocalClients(matchId, event);
    });
    matchUnsubscribers.set(matchId, unsub);
  }

  function broadcastToLocalClients(matchId, event) {
    const clients = matchClients.get(matchId);
    if (!clients || clients.size === 0) return;
    const serialized = JSON.stringify(event);

    for (const state of clients) {
      if (state.ws.readyState !== WebSocket.OPEN) continue;
      if (state.replaying) {
        state.buffer.push(event);
        continue;
      }
      if (event.type === 'ball' && event.seq <= state.lastSentSeq) {
        continue;
      }
      if (event.type === 'ball') {
        state.lastSentSeq = event.seq;
      }
      state.ws.send(serialized);
    }
  }

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const hasSince = sinceParam !== null && sinceParam !== '';
    const sinceSeq = hasSince ? Math.max(0, Number.parseInt(sinceParam, 10) || 0) : null;

    const state = {
      ws,
      matchId,
      replaying: hasSince,
      lastSentSeq: sinceSeq ?? 0,
      buffer: [],
    };

    if (!matchClients.has(matchId)) {
      matchClients.set(matchId, new Set());
    }
    matchClients.get(matchId).add(state);
    await ensureSubscribed(matchId);

    ws.on('close', () => {
      const set = matchClients.get(matchId);
      if (set) {
        set.delete(state);
      }
    });

    ws.on('error', () => {
      const set = matchClients.get(matchId);
      if (set) set.delete(state);
    });

    if (hasSince) {
      try {
        const missed = db
          .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC')
          .all(matchId, sinceSeq);

        for (const row of missed) {
          if (ws.readyState !== WebSocket.OPEN) break;
          const msg = formatBallMessage(row);
          state.lastSentSeq = row.seq;
          ws.send(JSON.stringify(msg));
        }

        // Flush any live events buffered during replay
        for (const buffered of state.buffer) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (buffered.type === 'ball') {
            if (buffered.seq <= state.lastSentSeq) continue;
            state.lastSentSeq = buffered.seq;
          }
          ws.send(JSON.stringify(buffered));
        }
      } finally {
        state.buffer = [];
        state.replaying = false;
      }
    }
  });

  async function publishEvent(matchId, event) {
    await pubsub.publish(`krikbuzz:match:${matchId}`, event);
  }

  function getClientCount(matchId) {
    if (matchId) return matchClients.get(matchId)?.size || 0;
    let total = 0;
    for (const set of matchClients.values()) total += set.size;
    return total;
  }

  function close() {
    for (const unsub of matchUnsubscribers.values()) {
      unsub();
    }
    matchUnsubscribers.clear();
    wss.close();
  }

  return { wss, publishEvent, getClientCount, close };
}
