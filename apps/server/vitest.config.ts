import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    setupFiles: ['./test/setup.ts'],
    env: {
      NODE_ENV: 'test',
      SESSION_SECRET: 'test-secret-test-secret-test-secret-123',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://pokeranch:pokeranch@localhost:5433/pokeranch_test',
      REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1',
      DEV_LOGIN: 'true',
      WORLD_GUIDED_START: 'false',
      SINGLE_SESSION: 'false',
      SINGLE_WINDOW: 'false',
      ADMIN_IDS: 'dev:admintest',
    },
    fileParallelism: false,
    testTimeout: 30000,
  },
});
