import express from 'express';
import { rateLimit } from 'express-rate-limit';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A Redis that does just what the store needs: load its two scripts, run them, DECR and DEL. */
const counts = new Map<string, number>();
let down = false;
const call = vi.fn(async (command: string, ...args: string[]) => {
  if (down) throw new Error('Connection is closed.');
  if (command === 'SCRIPT') return args[1]!.includes('INCR') ? 'sha-increment' : 'sha-get';
  const key = args[2]!;
  if (command === 'EVALSHA' && args[0] === 'sha-increment') {
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return [counts.get(key)!, 60_000];
  }
  if (command === 'EVALSHA') return [counts.get(key) ?? false, 60_000];
  if (command === 'DECR') counts.set(args[0]!, (counts.get(args[0]!) ?? 0) - 1);
  if (command === 'DEL') counts.delete(args[0]!);
  return 1;
});

vi.mock('../../src/infra/redis.js', () => ({
  isRedisConfigured: () => true,
  getRedis: () => ({ call }),
}));

const { rateLimitStore, REDIS_RETRY_MS } = await import('../../src/infra/rate-limit-store.js');

/** One API instance: its own limiter, sharing Redis with the others. */
function instance() {
  const app = express();
  app.use(
    rateLimit({ ...rateLimitStore('test'), windowMs: 60_000, limit: 3, keyGenerator: () => 'visitor' }),
    (_req, res) => void res.sendStatus(200),
  );
  return app;
}

describe('rate limits kept in Redis', () => {
  beforeEach(() => {
    counts.clear();
    down = false;
    call.mockClear();
  });

  it('connects on the first request, not when the limiter is made', () => {
    instance();
    expect(call).not.toHaveBeenCalled();
  });

  it('shares one limit between API instances', async () => {
    const [a, b] = [instance(), instance()];
    await request(a).get('/').expect(200);
    await request(b).get('/').expect(200);
    await request(a).get('/').expect(200);
    await request(b).get('/').expect(429); // the 4th request over both instances
    expect(counts.get('rl:test:visitor')).toBe(4);
  });

  it('lets requests through while Redis is down, and recovers when it is back', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const app = instance();
      down = true;
      await request(app).get('/').expect(200);
      const tried = call.mock.calls.length;
      for (let i = 0; i < 4; i++) await request(app).get('/').expect(200);
      // Redis is tried once, then left alone for a while instead of on every request.
      expect(call).toHaveBeenCalledTimes(tried);
      down = false;
      await request(app).get('/').expect(200);
      expect(counts.has('rl:test:visitor')).toBe(false);
      vi.advanceTimersByTime(REDIS_RETRY_MS);
      await request(app).get('/').expect(200);
      expect(counts.get('rl:test:visitor')).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
