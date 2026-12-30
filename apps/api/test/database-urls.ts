// The Postgres from compose.yaml. The host is hard-coded, so no environment can point
// a test at Neon. Only the database name can change, which lets two worktrees run the
// integration tests side by side: TEST_DATABASE=repairflow_x pnpm test:integration
const DATABASE = process.env.TEST_DATABASE || 'repairflow';

export const APP_TENANT_URL = `postgres://app_tenant@127.0.0.1:5432/${DATABASE}`;
export const APP_PLATFORM_URL = `postgres://app_platform@127.0.0.1:5432/${DATABASE}`;
export const ADMIN_URL = `postgres://postgres@127.0.0.1:5432/${DATABASE}`;
