import { test, expect } from '@playwright/test';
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
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
});
test('monitoring and investigation notes', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Start monitoring' }).click();
  await expect(page.getByRole('button', { name: 'Stop monitoring' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('sidepanel.png'), fullPage: true });
  await page.getByRole('button', { name: 'Configure Bad Data' }).click();
  await expect(page.getByRole('heading', { name: 'Bad Data', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('bad-data-editor.png'), fullPage: true });
});
