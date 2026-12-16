import type { Response } from 'express';
import { Redis } from 'ioredis';

import { env } from '../config/env.js';
import { logger } from '../core/logger.js';
import { getRedis, isRedisConfigured } from './redis.js';

/**
 * Live updates: tells a signed-in user's open apps that some of their data changed, so they
 * refetch it at once instead of at their next poll. Only "what changed" travels (query keys,
 * e.g. ["home-visits"]), never the data itself: the app reads it through the normal, permission-
 * checked endpoints.
 *
 * Each API process keeps its own open streams. With Redis, changes go through a pub/sub channel,
 * so a change made by any process (the worker too) reaches a stream held by any other. Without
 * Redis, only streams in the same process are told; the apps' polling covers the rest.
 */
export type LiveKey = readonly string[];
interface LiveMessage {
  userIds: string[];
  keys: LiveKey[];
}

const CHANNEL = 'live-updates';
/** A comment line now and then keeps proxies from closing an idle stream. */
const HEARTBEAT_MS = 25_000;

const streams = new Map<string, Set<Response>>();
let subscriber: Redis | null = null;

function deliver({ userIds, keys }: LiveMessage) {
  const frame = `event: invalidate\ndata: ${JSON.stringify({ keys })}\n\n`;
  for (const userId of userIds) for (const res of streams.get(userId) ?? []) res.write(frame);
}

/** Subscribes this process to changes made anywhere (once, on the first stream). */
function listenAcrossProcesses() {
  if (subscriber || !isRedisConfigured()) return;
  subscriber = new Redis(env.REDIS_URL!);
  subscriber.on('error', (err) => logger.error({ err }, 'Live updates: Redis error'));
  subscriber
    .subscribe(CHANNEL)
    .catch((err: unknown) => logger.error({ err }, 'Live updates: subscribe failed'));
  subscriber.on('message', (_channel, raw: string) => {
    try {
      deliver(JSON.parse(raw) as LiveMessage);
    } catch (err) {
      logger.warn({ err }, 'Live updates: bad message');
    }
  });
}

export const live = {
  /** Holds `res` open as an event stream for this user until the connection closes. */
  open(userId: string, res: Response) {
    listenAcrossProcesses();
    res.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // nginx and similar proxies: pass events through as they come.
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write('retry: 5000\n\n');
    let mine = streams.get(userId);
    if (!mine) streams.set(userId, (mine = new Set()));
    mine.add(res);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    res.on('close', () => {
      clearInterval(heartbeat);
      mine.delete(res);
      if (!mine.size) streams.delete(userId);
    });
  },

  /** Tells these users' open apps that `keys` changed. Never throws: a missed nudge is only a later refresh. */
  publish(userIds: (string | undefined | null)[], keys: LiveKey[]) {
    const message: LiveMessage = {
      userIds: [...new Set(userIds.filter((id): id is string => Boolean(id)))],
      keys,
    };
    if (!message.userIds.length) return;
    if (!isRedisConfigured()) return deliver(message);
    getRedis('producer')
      .publish(CHANNEL, JSON.stringify(message))
      .catch((err: unknown) => {
        logger.warn({ err }, 'Live updates: publish failed, telling this process only');
        deliver(message);
      });
  },

  /** For tests and shutdown. */
  async close() {
    for (const set of streams.values()) for (const res of set) res.end();
    streams.clear();
    await subscriber?.quit().catch(() => undefined);
    subscriber = null;
  },
};
