import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', testMatch: '**/*.pw.ts', timeout: 45000, workers: 1,
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: { baseURL: 'http://127.0.0.1:5173', viewport: { width: 420, height: 900 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: 'pnpm --filter @faultlab/extension exec vite --host 127.0.0.1 --port 5173 --strictPort', url: 'http://127.0.0.1:5173/sidepanel.html', reuseExistingServer: !process.env.CI },
});
