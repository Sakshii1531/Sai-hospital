import type { ClientRateLimitInfo, IncrementResponse, Options, Store } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

import { getRedis, isRedisConfigured } from './redis.js';

/**
 * Request counts kept in Redis, so several API instances share one limit (with the default
 * in-memory store, each instance would allow the full limit). Connects on the first request, not on
 * import, like the rest of the Redis use. If Redis can't be reached the call throws; the limiters
 * pass such requests through (`passOnStoreError`) rather than turn patients away.
 */
class LazyRedisStore implements Store {
  private store: Promise<RedisStore> | undefined;
  private options: Options | undefined;
  /** After a failure, Redis is left alone for a while: requests aren't each held up by a timeout. */
  private downUntil = 0;

  constructor(readonly prefix: string) {}

  init(options: Options) {
    this.options = options;
  }

  /** Runs one store operation, or fails at once while Redis was found down recently. */
  private async use<T>(operation: (store: RedisStore) => Promise<T>): Promise<T> {
    if (Date.now() < this.downUntil) throw new Error('Rate limit store: Redis unavailable');
    try {
      return await operation(await this.ready());
    } catch (err) {
      this.downUntil = Date.now() + REDIS_RETRY_MS;
      throw err;
    }
  }

  private ready() {
    this.store ??= (async () => {
      const redis = getRedis('limiter');
      const store = new RedisStore({
        prefix: this.prefix,
        sendCommand: (command: string, ...args: string[]) =>
          redis.call(command, ...args) as Promise<number | string | (number | string)[]>,
      });
      await store.init(this.options!);
      return store;
    })().catch((err: unknown) => {
      this.store = undefined; // try again on the next request
      throw err;
    });
    return this.store;
  }

  get(key: string): Promise<ClientRateLimitInfo | undefined> {
    return this.use((store) => store.get(key));
  }

  increment(key: string): Promise<IncrementResponse> {
    return this.use((store) => store.increment(key));
  }

  decrement(key: string) {
    return this.use((store) => store.decrement(key));
  }

  resetKey(key: string) {
    return this.use((store) => store.resetKey(key));
  }
}

/** How long requests go unlimited, without trying Redis, after it failed. */
export const REDIS_RETRY_MS = 30_000;

/** A Redis store for a limiter when REDIS_URL is set; otherwise none (memory, one instance only). */
export const rateLimitStore = (name: string) =>
  isRedisConfigured() ? { store: new LazyRedisStore(`rl:${name}:`), passOnStoreError: true } : {};
