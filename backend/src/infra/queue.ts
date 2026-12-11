import { Queue, Worker, type JobsOptions, type Processor } from 'bullmq';

import { logger } from '../core/logger.js';
import { getRedis, isRedisConfigured } from './redis.js';

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

const openQueues: Queue[] = [];

/**
 * Declares a typed queue. The underlying BullMQ queue (and Redis connection)
 * is only created on the first `add`, so importing a module never opens sockets.
 */
export function defineQueue<TData>(name: string) {
  let queue: Queue | undefined;

  const getQueue = () => {
    if (!queue) {
      queue = new Queue(name, { connection: getRedis('producer'), defaultJobOptions });
      openQueues.push(queue);
    }
    return queue;
  };

  return {
    name,
    async add(jobName: string, data: TData, options?: JobsOptions) {
      if (!isRedisConfigured()) {
        logger.warn({ queue: name, jobName }, 'REDIS_URL not set: background job skipped');
        return null;
      }
      return getQueue().add(jobName, data, options);
    },
    /** Runs `jobName` every `everyMs` (one schedule per id, so calling it again just updates it). */
    async schedule(schedulerId: string, everyMs: number, jobName: string, data: TData) {
      if (!isRedisConfigured()) {
        logger.warn({ queue: name, schedulerId }, 'REDIS_URL not set: scheduled job skipped');
        return null;
      }
      return getQueue().upsertJobScheduler(schedulerId, { every: everyMs }, { name: jobName, data });
    },
  };
}

export type QueueDefinition<TData> = ReturnType<typeof defineQueue<TData>>;

/** Starts a worker for a queue. Only called from the worker process. */
export function startWorker<TData>(
  queue: QueueDefinition<TData>,
  processor: Processor<TData>,
  concurrency = 5,
) {
  const worker = new Worker<TData>(queue.name, processor, { connection: getRedis('worker'), concurrency });

  worker.on('completed', (job) => logger.debug({ queue: queue.name, jobId: job.id }, 'Job completed'));
  worker.on('failed', (job, err) =>
    logger.error({ queue: queue.name, jobId: job?.id, attempt: job?.attemptsMade, err }, 'Job failed'),
  );

  return worker;
}

export async function closeQueues() {
  await Promise.all(openQueues.map((queue) => queue.close()));
  openQueues.length = 0;
}
