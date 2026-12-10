import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.beforeEach(async ({ page }) => {
  await page.goto('/sidepanel.html');
  await expect(page.getByRole('heading', { name: 'FaultLab', exact: true })).toBeVisible();
  await expect(page.getByText('Fault injection disabled', { exact: true })).toBeVisible();
});
test('scenario creation, editing and deletion', async ({ page }) => {
  await page.getByRole('button', { name: '+ New scenario', exact: true }).click();
  await page.getByLabel('Scenario name').fill('E2E custom scenario');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('button', { name: 'Configure E2E custom scenario' }).click();
  await page.getByLabel('Scenario name').fill('E2E renamed scenario');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Configure E2E renamed scenario' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete E2E renamed scenario' }).click();
  await expect(page.getByRole('button', { name: 'Configure E2E renamed scenario' })).toHaveCount(0);
});
test('recorder starts and stops', async ({ page }) => {
  await page.getByRole('button', { name: 'Network Recorder' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
});
test('monitoring and investigation notes', async ({ page }) => {
  await page.getByRole('button', { name: 'Error Observatory' }).click();
  await page.getByRole('button', { name: 'Start monitoring' }).click();
  await expect(page.getByRole('button', { name: 'Stop monitoring' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop monitoring' }).click();
  await page.getByLabel('Investigation note').fill('E2E investigation evidence');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByText('E2E investigation evidence', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete note' }).click();
  await expect(page.getByText('E2E investigation evidence', { exact: true })).toHaveCount(0);
});
test('capture development UI for review', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Network Recorder' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Error Observatory' }).click();
  await page.getByRole('button', { name: 'Start monitoring' }).click();
  await expect(page.getByRole('button', { name: 'Stop monitoring' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('sidepanel.png'), fullPage: true });
  await page.getByRole('button', { name: 'Data Overrides' }).click();
  await page.getByRole('button', { name: 'Configure Bad Data' }).click();
  await expect(page.getByRole('heading', { name: 'Bad Data', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('bad-data-editor.png'), fullPage: true });
});
test('creates an override from the recorder and previews JSON before saving', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Network Recorder' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.locator('.recorded-request').filter({ hasText: /fetch|xhr/ }).first().getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create data override from selected API requests' }).click();
  await expect(page.getByLabel('Scenario name')).toHaveValue('Recorded data override');
  await expect(page.getByLabel('URL match')).toHaveValue('exact');
  await expect(page.getByLabel('Request endpoint')).toHaveValue('https://demo.local/api/cart');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter valid replacement JSON');
  await page.getByLabel('JSON Pointer 1').fill('/availability');
  await page.getByLabel('Replacement JSON').fill('false');
  await page.getByText('Preview before and after').click();
  await page.getByLabel('Sample response (before)').fill('{"id":42}');
  await page.getByRole('button', { name: 'Run preview' }).click();
  await expect(page.getByLabel('Result (after)')).toHaveValue('{"id":42,"availability":false}');
  await expect(page.getByText('Operation 1: 1 matched')).toBeVisible();
  await page.getByLabel('Result (after)').scrollIntoViewIfNeeded();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('data-override-preview.png') });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('button', { name: 'Configure Recorded data override' }).click();
  await expect(page.getByLabel('Replacement JSON')).toHaveValue('false');
  await expect(page.getByLabel('Sample response (before)')).toBeHidden();
  await page.getByText('Preview before and after').click();
  await expect(page.getByLabel('Sample response (before)')).toHaveValue('');
});
test('keeps the active scenario visible across views at a narrow width', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole('button', { name: /Backend Down/ }).first().click();
  await expect(page.getByRole('status')).toContainText('Active · Backend Down');
  await page.getByRole('button', { name: 'Data Overrides' }).click();
  await expect(page.getByRole('heading', { name: 'Data Overrides' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Data Overrides' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('status')).toContainText('Active · Backend Down');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({ path: info.outputPath('narrow-data-overrides.png') });
  await page.getByRole('button', { name: '+ New override' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '+ New override' })).toBeFocused();
  await page.getByRole('button', { name: 'Stop scenario' }).click();
  await expect(page.getByRole('status')).toContainText('Fault injection disabled');
});
for (const version of [1, 2]) {
  test(`exports and imports scenario file version ${version} as an editable copy`, async ({ page }) => {
    await page.getByRole('button', { name: 'Data Overrides' }).click();
    await page.getByRole('button', { name: 'Configure Bad Data' }).click();
    await page.getByLabel('Operation 1', { exact: true }).selectOption('set');
    await page.getByLabel('Replacement JSON').fill('false');
    if (version === 2) {
      await page.getByLabel('URL match').selectOption('exact');
      await page.getByLabel('Request endpoint').fill('https://example.test/api/items');
    }
    page.once('dialog', dialog => dialog.accept());
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('faultlab-scenario.json');
    const file = await download.path();
    const exported = JSON.parse(await readFile(file, 'utf8'));
    expect(exported.version).toBe(version);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    const picker = page.locator('input[aria-label="Scenario JSON file"]');
    await picker.setInputFiles({
      name: 'future.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'faultlab-scenario', version: 99 })),
    });
    await expect(page.getByRole('alert')).toHaveText('Choose a supported FaultLab scenario file');
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import JSON' }).click();
    await (await chooserPromise).setFiles(file);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByLabel('Replacement JSON')).toHaveValue('false');
    await expect(page.getByLabel('URL match')).toHaveValue(version === 2 ? 'exact' : 'substring');
    await expect(page.getByRole('button', { name: 'Reset defaults' })).toHaveCount(0);
    await page.getByLabel('Scenario name').fill('Shared Bad Data');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Configure Shared Bad Data' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Fault injection disabled');
    await page.getByRole('button', { name: 'Configure Bad Data', exact: true }).click();
    await expect(page.getByLabel('Operation 1', { exact: true })).toHaveValue('remove');
  });
}

test('edits and shares an ordered response sequence in the narrow panel', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole('button', { name: 'Data Overrides' }).click();
  await page.getByRole('button', { name: '+ New override' }).click();
  await page.getByLabel('Scenario name').fill('Stock progression');
  await page.getByLabel('Rule action').selectOption('sequence');
  await page.getByLabel('Request endpoint').fill('/api/stock');
  await page.getByLabel('Response 1 JSON').fill('{"stock":0}');
  await page.getByLabel('Response 2 JSON').fill('{');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Response 2 · Enter valid replacement JSON');
  await page.getByLabel('Response 2 JSON').fill('{"stock":12}');
  await page.getByRole('button', { name: 'Add response' }).click();
  await page.getByLabel('Response 3 JSON').fill('{"stock":5}');
  await page.getByRole('button', { name: 'Move response 3 up' }).click();
  await expect(page.getByLabel('Response 2 JSON')).toHaveValue('{"stock":5}');
  await page.getByRole('button', { name: 'Remove response 3' }).click();
  await expect(page.getByLabel('Response 3 JSON')).toHaveCount(0);
  await page.getByLabel('Response 2 JSON').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('response-sequence.png') });

  page.once('dialog', dialog => dialog.accept());
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const file = await (await downloadPromise).path();
  expect(JSON.parse(await readFile(file, 'utf8')).version).toBe(3);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('input[aria-label="Scenario JSON file"]').setInputFiles(file);
  await expect(page.getByLabel('Response 2 JSON')).toHaveValue('{"stock":5}');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('button', { name: 'Configure Stock progression' }).click();
  await expect(page.getByLabel('Response 1 JSON')).toHaveValue('{"stock":0}');
  await expect(page.getByLabel('Response 2 JSON')).toHaveValue('{"stock":5}');
});

test('opens recipes as independent drafts without changing the active scenario', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByText('Scenario recipes', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use recipe: First checkout attempt fails' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use recipe: Polling transition' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Backend Down/ }).click();
  await page.getByRole('button', { name: 'Data Overrides' }).click();
  await expect(page.getByRole('button', { name: 'Use recipe: First checkout attempt fails' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Use recipe: Polling transition' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('qa-recipes.png') });

  await page.getByRole('button', { name: 'Use recipe: Polling transition' }).click();
  await expect(page.getByLabel('Request endpoint')).toHaveValue('https://example.test/api/jobs/42');
  await expect(page.getByLabel('URL match')).toHaveValue('exact');
  await expect(page.getByLabel('Response 1 JSON')).toHaveValue('{"state":"pending"}');
  await page.getByLabel('Request endpoint').fill('https://app.example.test/jobs');
  await page.getByLabel('Scenario name').fill('My job polling');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Active · Backend Down');
  await expect(page.getByRole('button', { name: 'Configure My job polling' })).toBeVisible();

  await page.getByRole('button', { name: 'Use recipe: Polling transition' }).click();
  await expect(page.getByLabel('Scenario name')).toHaveValue('Polling transition');
  await expect(page.getByLabel('Request endpoint')).toHaveValue('https://example.test/api/jobs/42');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Configure Polling transition' })).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Active · Backend Down');
});
