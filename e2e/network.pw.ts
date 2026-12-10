import { test, expect, chromium } from '@playwright/test';
import { createServer } from 'node:http';
import path from 'node:path';

test('real extension changes HTTP status and JSON then restores original responses', async () => {
  let delayedRequests = 0;
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const { pathname } = url;
    if (pathname === '/api/delayed') delayedRequests += 1;
    if (['/api/product', '/api/delayed'].includes(pathname)) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ id: 42, name: 'Test product', price: 129 }));
    } else if (pathname === '/api/sequence') {
      res.statusCode = 202;
      const isText = url.searchParams.has('text');
      res.setHeader('Content-Type', isText ? 'text/plain' : 'application/json');
      const respond = () => res.end(isText ? 'upstream text' : '{"step":"original"}');
      if (url.searchParams.has('slow')) setTimeout(respond, 150);
      else respond();
    } else if (['/graphql', '/graphql-alt'].includes(pathname) && req.method === 'POST') {
      req.resume();
      req.on('end', () => {
        res.statusCode = 201;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('ETag', '"original"');
        res.end('{"data":{"stock":8}}');
      });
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
      const scenario = {
        id: 'precise-data',
        name: 'Precise data',
        description: '',
        builtIn: false,
        rules: [{
          id: 'graphql-override',
          name: 'Override product data',
          enabled: true,
          maxApplications: 1,
          matcher: {
            urlEndpoint: `http://127.0.0.1:${address.port}/graphql`,
            methods: ['POST'],
            resourceTypes: ['fetch', 'xhr'],
            graphqlOperationName: 'Product',
          },
          action: {
            type: 'mutate',
            probability: 1,
            mutations: [
              { op: 'set', path: '', json: '{"data":{"stock":0}}' },
              { op: 'set', path: '/data/available', json: 'false' },
            ],
          },
        }],
      };
      const invalid = structuredClone(scenario);
      invalid.id = 'invalid-override';
      invalid.rules[0].action.mutations[0].json = '{';
      const rejected = await panel.evaluate(value => chrome.runtime.sendMessage({
        type: 'CREATE_SCENARIO', scenario: value,
      }), invalid);
      expect(rejected.ok).toBe(false);

      const save = await panel.evaluate(value => chrome.runtime.sendMessage({
        type: 'CREATE_SCENARIO', scenario: value,
      }), scenario);
      expect(save.ok, save.error).toBe(true);
      const graphql = (operation: string, viaXhr = false, endpoint = '/graphql') => target.evaluate(async ({ operation, viaXhr, endpoint }) => {
        const body = JSON.stringify({ operationName: operation, query: `query ${operation} { stock }` });
        if (viaXhr) {
          return new Promise<{ status: number; body: unknown; etag: string | null }>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', endpoint);
            xhr.responseType = 'json';
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.onload = () => resolve({
              status: xhr.status,
              body: xhr.response,
              etag: xhr.getResponseHeader('etag'),
            });
            xhr.onerror = reject;
            xhr.send(body);
          });
        }
        const response = await fetch(endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        });
        return { status: response.status, body: await response.json(), etag: response.headers.get('etag') };
      }, { operation, viaXhr, endpoint });
      const unchanged = { status: 201, body: { data: { stock: 8 } }, etag: '"original"' };
      const overridden = { status: 201, body: { data: { stock: 0, available: false } }, etag: null };
      await activate(scenario.id);
      expect(await graphql('Other')).toEqual(unchanged);
      expect(await graphql('Product', false, '/graphql-alt')).toEqual(unchanged);
      const parallel = await Promise.all([graphql('Product'), graphql('Product', true), graphql('Product')]);
      expect(parallel.filter(response => response.etag === null)).toEqual([overridden]);
      expect(parallel.filter(response => response.etag !== null)).toEqual([unchanged, unchanged]);
      await deactivate();
      expect(await graphql('Product', true)).toEqual(unchanged);
      await activate(scenario.id);
      expect(await graphql('Product', true)).toEqual(overridden);
      expect(await graphql('Product')).toEqual(unchanged);
      await deactivate();
      expect(await graphql('Product')).toEqual(unchanged);
      const updateLimit = async (maxApplications?: number) => {
        const updated = {
          ...scenario,
          rules: scenario.rules.map(rule => ({ ...rule, maxApplications })),
        };
        const result = await panel.evaluate(value => chrome.runtime.sendMessage({
          type: 'UPDATE_SCENARIO', scenario: value,
        }), updated);
        expect(result.ok, result.error).toBe(true);
        await activate(scenario.id);
      };
      await updateLimit(2);
      expect(await graphql('Product', false, '/graphql?region=AU')).toEqual(overridden);
      expect(await graphql('Product')).toEqual(overridden);
      expect(await graphql('Product')).toEqual(unchanged);
      await deactivate();
      await updateLimit();
      for (let index = 0; index < 3; index += 1) {
        expect(await graphql('Product')).toEqual(overridden);
      }
      await deactivate();
      expect(await graphql('Product')).toEqual(unchanged);
      const monitor = async (active: boolean) => {
        const result = await panel.evaluate(enabled => chrome.runtime.sendMessage({
          type: enabled ? 'START_ERROR_MONITORING' : 'STOP_ERROR_MONITORING',
        }), active);
        expect(result.ok, result.error).toBe(true);
      };
      await monitor(true);
      const timeoutScenario = {
        id: 'timeout-while-monitoring',
        name: 'Pending timeout',
        description: '',
        builtIn: false,
        rules: [{
          id: 'timeout-delayed-response',
          name: 'Hold fixture request',
          enabled: true,
          matcher: { urlIncludes: '/api/delayed', resourceTypes: ['fetch', 'xhr'] },
          action: { type: 'timeout', timeoutMs: 5000, probability: 1 },
        }],
      };
      const savedTimeout = await panel.evaluate(value => chrome.runtime.sendMessage({
        type: 'CREATE_SCENARIO', scenario: value,
      }), timeoutScenario);
      expect(savedTimeout.ok, savedTimeout.error).toBe(true);
      await activate(timeoutScenario.id);
      const waiting = target.evaluate(async () => {
        try {
          const response = await fetch('/api/delayed');
          return { status: response.status, text: await response.text() };
        } catch (error) {
          return { error: String(error) };
        }
      });
      const endpoint = `http://127.0.0.1:${address.port}/api/delayed`;
      await expect.poll(async () => {
        const result = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'GET_DISCOVERED_DATA' }));
        return result.discovered.urls;
      }).toContain(endpoint);
      expect(delayedRequests).toBe(0);
      await deactivate();
      expect(await waiting).toEqual(original);
      expect(delayedRequests).toBe(1);

      await updateLimit(1);
      expect(await graphql('Product')).toEqual(overridden);
      await monitor(false);
      expect(await graphql('Product')).toEqual(unchanged);
      await monitor(true);
      expect(await graphql('Product')).toEqual(unchanged);
      await deactivate();
      await monitor(false);
      const sequenceScenario = {
        id: 'response-sequence',
        name: 'Response sequence',
        description: '',
        builtIn: false,
        rules: [{
          id: 'sequence-rule',
          name: 'Change product state',
          enabled: true,
          matcher: { urlEndpoint: `http://127.0.0.1:${address.port}/api/sequence` },
          action: {
            type: 'sequence',
            probability: 1,
            bodies: ['{"step":"original"}', '{"step":"ready"}'],
          },
        }],
      };
      const saveSequence = await panel.evaluate(value => chrome.runtime.sendMessage({
        type: 'CREATE_SCENARIO', scenario: value,
      }), sequenceScenario);
      expect(saveSequence.ok, saveSequence.error).toBe(true);
      const sequenceRequest = (query = '') => target.evaluate(async search => {
        const response = await fetch('/api/sequence' + search);
        return { status: response.status, text: await response.text() };
      }, query);
      const originalSequence = { status: 202, text: '{"step":"original"}' };
      const readySequence = { status: 202, text: '{"step":"ready"}' };
      await activate(sequenceScenario.id);
      expect(await sequenceRequest('?text')).toEqual({ status: 202, text: 'upstream text' });
      const [slow, fast] = await Promise.all([sequenceRequest('?slow'), sequenceRequest()]);
      expect(fast).toEqual(originalSequence);
      expect(slow).toEqual(readySequence);
      expect(await sequenceRequest()).toEqual(originalSequence);
      await deactivate();
      await activate(sequenceScenario.id);
      expect(await sequenceRequest()).toEqual(originalSequence);
      expect(await sequenceRequest()).toEqual(readySequence);
      await deactivate();
      expect(await sequenceRequest()).toEqual(originalSequence);
    } finally { await context.close(); }
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
