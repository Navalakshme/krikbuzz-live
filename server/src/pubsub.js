import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

/**
 * Pub/Sub adapter supporting both single-instance EventEmitter and
 * multi-instance Redis Pub/Sub (G1) when REDIS_URL is configured.
 */
export function createPubSub(redisUrl = process.env.REDIS_URL) {
  if (redisUrl) {
    const pub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
    const sub = new Redis(redisUrl, { maxRetriesPerRequest: 3 });
    const handlers = new Map();

    sub.on('message', (channel, raw) => {
      const set = handlers.get(channel);
      if (!set) return;
      try {
        const msg = JSON.parse(raw);
        for (const fn of set) fn(msg);
      } catch {
        // ignore malformed message
      }
    });

    return {
      mode: 'redis',
      async publish(channel, payload) {
        await pub.publish(channel, JSON.stringify(payload));
      },
      async subscribe(channel, handler) {
        if (!handlers.has(channel)) {
          handlers.set(channel, new Set());
          await sub.subscribe(channel);
        }
        handlers.get(channel).add(handler);
        return () => {
          const set = handlers.get(channel);
          if (set) {
            set.delete(handler);
            if (set.size === 0) {
              handlers.delete(channel);
              sub.unsubscribe(channel).catch(() => {});
            }
          }
        };
      },
      async close() {
        await pub.quit();
        await sub.quit();
      },
    };
  }

  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  return {
    mode: 'memory',
    async publish(channel, payload) {
      emitter.emit(channel, payload);
    },
    async subscribe(channel, handler) {
      emitter.on(channel, handler);
      return () => emitter.off(channel, handler);
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}
