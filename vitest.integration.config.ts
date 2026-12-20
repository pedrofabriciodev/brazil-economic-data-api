import { defineConfig } from 'vitest/config';
import { localTestDatabaseUrl } from './tests/support/postgres.js';

export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    env: {
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL || localTestDatabaseUrl,
    },
  },
});
