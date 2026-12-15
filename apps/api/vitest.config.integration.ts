import { defineConfig } from 'vitest/config';
import { APP_TENANT_URL } from './test/database-urls.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    env: {
      // Throwaway values for tests, against the Postgres in compose.yaml.
      DATABASE_URL: APP_TENANT_URL,
      JWT_SECRET: 'test-only-secret-that-signs-nothing-real',
      WEB_ORIGIN: 'http://web.test',
      SIGNUP_LIMIT_PER_IP: '1000000',
      SIGNUP_LIMIT_PER_DAY: '1000000',
    },
    root: './',
    include: ['**/*.integration-spec.ts'],
  },
});
