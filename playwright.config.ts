import { defineConfig } from '@playwright/test';

// One worker, because the tests share the system clipboard.
export default defineConfig({ testDir: 'tests/e2e', workers: 1, timeout: 20_000 });
