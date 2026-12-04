import { promisify } from 'node:util';

import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './core/logger.js';
import { handleShutdown } from './core/shutdown.js';
import { connectDatabase, disconnectDatabase } from './infra/database.js';
import { closeQueues } from './infra/queue.js';
import { closeRedis } from './infra/redis.js';

await connectDatabase(env.MONGODB_URI);

const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT} (${env.APP_ENV})`);
});

handleShutdown([promisify(server.close.bind(server)), closeQueues, closeRedis, disconnectDatabase]);
