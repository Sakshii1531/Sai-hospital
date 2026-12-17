import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Every response a test gets must match the documented API (status code and body schema).
    setupFiles: ['tests/setup/api-contract.ts'],
    // Integration tests share one in-memory MongoDB per file; run files sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      APP_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/unused-in-tests',
      REDIS_URL: 'redis://127.0.0.1:6379',
      JWT_ACCESS_SECRET: 'test-access-secret-that-is-at-least-32-chars',
      JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-at-least-32-chars',
      BCRYPT_ROUNDS: '4',
      RAZORPAY_KEY_ID: 'rzp_test_dummykey',
      RAZORPAY_KEY_SECRET: 'test-razorpay-secret',
      RAZORPAY_WEBHOOK_SECRET: 'test-webhook-secret',
      UPLOAD_DIR: 'tests/.uploads',
    },
  },
});
