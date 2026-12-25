import 'dotenv/config';
import http from 'node:http';
import { createDatabase } from './db.js';
import { createPubSub } from './pubsub.js';
import { createWsHub } from './wsHub.js';
import { createMatchEngine } from './simulator.js';
import { createApp } from './app.js';

export function startServer({
  port = Number(process.env.PORT || 3000),
  dbPath = process.env.DB_PATH || './data/krikbuzz.db',
  enableSimulator = process.env.DISABLE_SIMULATOR !== 'true',
  simulatorIntervalMs = Number(process.env.SIMULATOR_INTERVAL_MS || 2500),
} = {}) {
  const db = createDatabase(dbPath);
  const pubsub = createPubSub(process.env.REDIS_URL);
  const server = http.createServer();
  const wsHub = createWsHub({ server, db, pubsub });
  const engine = createMatchEngine({ db, wsHub });
  const app = createApp({ db, wsHub, engine });

  server.on('request', app);

  return new Promise((resolve) => {
    server.listen(port, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      if (enableSimulator) {
        engine.startDemoLoop(simulatorIntervalMs);
      }
      console.log(
        `Krikbuzz Live server listening on http://localhost:${actualPort} (pubsub: ${pubsub.mode}, simulator: ${enableSimulator ? `${simulatorIntervalMs}ms` : 'off'})`
      );
      resolve({
        server,
        port: actualPort,
        db,
        wsHub,
        engine,
        pubsub,
        async stop() {
          engine.stopDemoLoop();
          wsHub.close();
          await pubsub.close();
          await new Promise((r) => server.close(r));
          db.close();
        },
      });
    });
  });
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  startServer();
}
