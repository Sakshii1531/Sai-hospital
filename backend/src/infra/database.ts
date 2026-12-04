import mongoose from 'mongoose';

import { logger } from '../core/logger.js';

// Drop filter keys that aren't in the schema. Operator injection is prevented by
// validating every request input with Zod before it reaches a repository.
mongoose.set('strictQuery', true);

export async function connectDatabase(uri: string) {
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

export const isDatabaseReady = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;
