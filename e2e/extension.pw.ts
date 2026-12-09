import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
test('built extension loads its real service worker and panel', async () => {
  const extension = path.resolve('apps/extension/dist');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    await page.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
    await expect(page.getByRole('heading', { name: 'FaultLab', exact: true })).toBeVisible();
    await expect(page.getByText('Fault injection disabled', { exact: true })).toBeVisible();
    await expect(page.getByText('Chrome APIs mocked', { exact: false })).toHaveCount(0);
  } finally { await context.close(); }
});
