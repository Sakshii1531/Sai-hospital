import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';

/** Spins up an isolated in-memory MongoDB for the current test file. */
export function useTestDatabase() {
  let mongo: MongoMemoryServer;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    // One local test server: nothing to fail over to. Under a busy CPU (whole suite, browsers
    // running) the driver's heartbeat could miss its default deadline, mark the server dead and
    // abort queries in flight (PoolClearedOnNetworkError). Check rarely, and wait long.
    await mongoose.connect(mongo.getUri(), {
      heartbeatFrequencyMS: 60_000,
      connectTimeoutMS: 120_000,
      serverSelectionTimeoutMS: 60_000,
    });
    await mongoose.connection.syncIndexes();
  });

  afterEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
}
