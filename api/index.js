import { createDatabase } from '../server/src/db.js';
import { createPubSub } from '../server/src/pubsub.js';
import { createMatchEngine } from '../server/src/simulator.js';
import { createApp } from '../server/src/app.js';

let cachedApp = null;

function getApp() {
  if (cachedApp) return cachedApp;

  const dbPath = process.env.DB_PATH || '/tmp/krikbuzz.db';
  const db = createDatabase(dbPath);
  const pubsub = createPubSub();
  const wsHub = {
    async publishEvent(matchId, event) {
      await pubsub.publish(`krikbuzz:match:${matchId}`, event);
    },
  };
  const engine = createMatchEngine({ db, wsHub });
  cachedApp = createApp({ db, wsHub, engine });
  return cachedApp;
}

export default function handler(req, res) {
  const app = getApp();
  return app(req, res);
}
