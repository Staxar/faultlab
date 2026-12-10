import { test, expect, chromium } from '@playwright/test';
import { createServer } from 'node:http';
import path from 'node:path';

test('real extension changes HTTP status and JSON then restores original responses', async () => {
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/api/product') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 42, name: 'Test product', price: 129 }));
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end('<html><title>FaultLab fixture</title><body>Local fixture</body></html>');
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing fixture port');
    const extension = path.resolve('apps/extension/dist');
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      const panel = await context.newPage();
      await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
      const target = await context.newPage();
      await target.goto(`http://127.0.0.1:${address.port}/`);
      await target.bringToFront();
      const request = () => target.evaluate(async () => {
        const response = await fetch('/api/product', { cache: 'no-store' });
        return { status: response.status, text: await response.text() };
      });
      const activate = async (scenarioId: string) => {
        const result = await panel.evaluate(id => chrome.runtime.sendMessage({ type: 'ACTIVATE_SCENARIO', scenarioId: id }), scenarioId);
        expect(result.ok, result.error).toBe(true);
      };
      const deactivate = async () => {
        const result = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'DEACTIVATE_SCENARIO' }));
        expect(result.ok, result.error).toBe(true);
      };
      const original = await request();
      expect(original.status).toBe(200);
      expect(JSON.parse(original.text)).toEqual({ id: 42, name: 'Test product', price: 129 });
      await activate('backend-down');
      expect((await request()).status).toBe(500);
      await deactivate();
      expect(await request()).toEqual(original);
      await activate('bad-data');
      const changed = await request();
      expect(changed.status).toBe(200);
      expect(JSON.parse(changed.text)).toEqual({ name: 'Test product', price: 129 });
      await deactivate();
      expect(await request()).toEqual(original);
    } finally { await context.close(); }
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
