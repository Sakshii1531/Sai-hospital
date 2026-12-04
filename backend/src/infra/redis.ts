import { Redis, type RedisOptions } from 'ioredis';

import { env } from '../config/env.js';
import { logger } from '../core/logger.js';

type ConnectionKind = 'producer' | 'worker';

const options: Record<ConnectionKind, RedisOptions> = {
  // API side: fail fast instead of hanging requests while Redis is down.
  producer: { enableOfflineQueue: false },
  // Worker side: BullMQ requires unlimited retries for blocking commands.
  worker: { maxRetriesPerRequest: null },
};

const connections = new Map<ConnectionKind, Redis>();

export const isRedisConfigured = () => Boolean(env.REDIS_URL);

/** Lazily created, shared connections: nothing connects until first use. */
export function getRedis(kind: ConnectionKind): Redis {
  if (!env.REDIS_URL) throw new Error('REDIS_URL is not set');
  let connection = connections.get(kind);
  if (!connection) {
    connection = new Redis(env.REDIS_URL, options[kind]);
    connection.on('error', (err) => logger.error({ err, kind }, 'Redis error'));
    connections.set(kind, connection);
  }
  return connection;
}

export async function pingRedis(): Promise<boolean> {
  if (!isRedisConfigured()) return false;
  try {
    return (await getRedis('producer').ping()) === 'PONG';
  } catch {
    return false;
  }
}

export async function closeRedis() {
  await Promise.all([...connections.values()].map((connection) => connection.quit()));
  connections.clear();
}
