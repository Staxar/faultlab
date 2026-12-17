import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.beforeEach(async ({ page }) => {
  await page.goto('/sidepanel.html');
  await expect(page.getByRole('heading', { name: 'FaultLab', exact: true })).toBeVisible();
  await expect(page.getByText('Fault injection disabled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button',{name:'Explorer',exact:true})).toHaveAttribute('aria-current','page');
  await page.getByRole('button',{name:'Scenarios',exact:true}).click();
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
  await page.getByRole('button', { name: 'Explorer' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await expect(page.getByRole('button', { name: 'Start recording' })).toBeVisible();
});
test('monitoring and investigation notes', async ({ page }) => {
  await page.getByRole('button', { name: 'Diagnostics' }).click();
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
  await page.getByRole('button', { name: 'Explorer' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  await page.getByRole('button', { name: 'Start monitoring' }).click();
  await expect(page.getByRole('button', { name: 'Stop monitoring' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('sidepanel.png'), fullPage: true });
  await page.getByRole('button', { name: 'Overrides' }).click();
  await page.getByRole('button', { name: 'Configure Bad Data' }).click();
  await expect(page.getByRole('heading', { name: 'Bad Data', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('bad-data-editor.png'), fullPage: true });
});
test('creates an override from the recorder and previews JSON before saving', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Explorer' }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await page.getByRole('button', { name: 'Stop recording' }).click();
  await page.locator('.recorded-request').filter({ hasText: /fetch|xhr/ }).first().getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create data override from selected API requests' }).click();
  await expect(page.getByLabel('Scenario name')).toHaveValue('Recorded data override');
  await expect(page.getByLabel('URL match')).toHaveValue('exact');
  await expect(page.getByLabel('Request endpoint')).toHaveValue('https://demo.local/api/cart');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter valid replacement JSON');
  await page.getByLabel('JSON Pointer 1', { exact: true }).fill('/availability');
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
  await page.getByRole('button', { name: 'Overrides' }).click();
  await expect(page.getByRole('heading', { name: 'Data Overrides' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Overrides' })).toHaveAttribute('aria-current', 'page');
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
    await page.getByRole('button', { name: 'Overrides' }).click();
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
  await page.getByRole('button', { name: 'Overrides' }).click();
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
  await page.getByRole('button', { name: 'Overrides' }).click();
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

test("[FL-005-02] workspace keyboard navigation, focus and responsive layouts", async ({page},info)=>{
  const nav=page.getByRole("navigation",{name:"FaultLab tools"});
  for(const width of [320,480,960]){
    await page.setViewportSize({width,height:800});
    await nav.getByRole("button",{name:"Explorer",exact:true}).focus();
    await expect(nav.getByRole("button",{name:"Explorer",exact:true})).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading",{name:"API Explorer",exact:true})).toBeVisible();
    await expect(nav.getByRole("button",{name:"Explorer",exact:true})).toHaveAttribute("aria-current","page");
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({path:info.outputPath("workspace-explorer-"+width+".png"),fullPage:true});
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("button",{name:"Overrides",exact:true})).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.getByRole("heading",{name:"Data Overrides",exact:true})).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({path:info.outputPath("workspace-overrides-"+width+".png"),fullPage:true});
    await page.getByRole("button",{name:"+ New override",exact:true}).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button",{name:"+ New override",exact:true})).toBeFocused();
    await nav.getByRole("button",{name:"Scenarios",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Scenarios",exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({path:info.outputPath("workspace-scenarios-"+width+".png"),fullPage:true});
    await nav.getByRole("button",{name:"Diagnostics",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Error Observatory",exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({path:info.outputPath("workspace-diagnostics-"+width+".png"),fullPage:true});
  }
});
test("[FL-005-03] workspace preserves legacy scenario, recording and investigation controls",async({page})=>{
  const nav=page.getByRole("navigation",{name:"FaultLab tools"});
  await page.getByRole("button",{name:/^Backend Down/}).click();
  await expect(page.getByRole("status")).toContainText("Active · Backend Down");
  await nav.getByRole("button",{name:"Explorer",exact:true}).click();
  await page.getByRole("button",{name:"Start recording",exact:true}).click();
  await expect(page.getByLabel("Capture on",{exact:true})).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Active · Backend Down");
  await nav.getByRole("button",{name:"Diagnostics",exact:true}).click();
  await page.getByRole("button",{name:"Start monitoring",exact:true}).click();
  await expect(page.getByLabel("Monitoring on",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Capture on",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Stop scenario",exact:true}).click();
  await expect(page.getByRole("status")).toContainText("Fault injection disabled");
  await expect(page.getByLabel("Capture on",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Monitoring on",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Stop monitoring",exact:true}).click();
  await expect(page.getByLabel("Monitoring off",{exact:true})).toBeVisible();
  await nav.getByRole("button",{name:"Explorer",exact:true}).click();
  await page.getByRole("button",{name:"Stop recording",exact:true}).click();
  await expect(page.getByLabel("Capture off",{exact:true})).toBeVisible();
  await expect(page.locator(".recorded-request").first()).toBeVisible();
});

test("[FL-006-03] explorer defaults to discovery and filters groups, instances and selected metadata",async({page},info)=>{
  await page.goto("/sidepanel.html");
  await expect(page.getByRole("button",{name:"Explorer",exact:true})).toHaveAttribute("aria-current","page");
  await expect(page.getByRole("heading",{name:"API Explorer"})).toBeVisible();
  await page.getByRole("button",{name:"Start recording"}).click();
  await expect(page.locator(".explorer-instance")).toHaveCount(3);
  const search=page.getByLabel("Search requests");
  await search.fill("CheckoutPayment");
  await expect(page.locator(".explorer-instance")).toHaveCount(1);
  await page.getByRole("button",{name:"Inspect request 1 CheckoutPayment"}).click();
  const details=page.getByRole("region",{name:"Request details"});
  await expect(details).toContainText("503");
  await expect(details).toContainText("180 ms");
  await expect(details).toContainText("dev-request-payment");
  await page.getByLabel("Status",{exact:true}).selectOption("2xx");
  await expect(page.getByText("No requests match these filters.")).toBeVisible();
  await page.getByRole("button",{name:"Reset filters"}).click();
  await page.getByLabel("Method",{exact:true}).selectOption("GET");
  await expect(page.locator(".explorer-instance")).toHaveCount(2);
  await page.getByRole("button",{name:"Reset filters"}).click();
  await page.setViewportSize({width:320,height:800});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  await page.screenshot({path:info.outputPath("explorer-populated-320.png"),fullPage:true});
  await page.setViewportSize({width:480,height:800});
  await page.screenshot({path:info.outputPath("explorer-populated-480.png"),fullPage:true});
  await page.getByRole("button",{name:"Stop recording"}).click();
  await page.getByRole("button",{name:"Clear",exact:true}).click();
  await expect(page.locator(".explorer-instance")).toHaveCount(0);
  await expect(details).toHaveCount(0);
});

test("[FL-010-02] release workspace flows, explicit observed choices and manual fallback across widths",async({page},info)=>{
  test.setTimeout(90000);
  const nav=page.getByRole("navigation",{name:"FaultLab tools"});
  const widthCheck=async(width:number)=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  await expect(page.getByLabel("Build version")).toHaveText("v0.3.0");
  for(const width of [320,480,960]){
    await page.setViewportSize({width,height:900});
    await nav.getByRole("button",{name:"Scenarios",exact:true}).click();
    await page.getByRole("button",{name:"+ New scenario",exact:true}).click();
    await page.getByLabel("Scenario name").fill("Release scenario "+width);
    await page.getByRole("button",{name:"Save changes",exact:true}).click();
    await expect(page.getByRole("button",{name:"Configure Release scenario "+width})).toBeVisible();
    await nav.getByRole("button",{name:"Explorer",exact:true}).click();
    await page.getByRole("button",{name:"Start recording",exact:true}).click();
    await expect(page.locator(".explorer-instance")).toHaveCount(3);
    await widthCheck(width);
    await page.screenshot({path:info.outputPath("release-explorer-"+width+".png"),fullPage:true});
    await page.getByRole("button",{name:"Stop recording",exact:true}).click();
    await nav.getByRole("button",{name:"Overrides",exact:true}).click();
    const recipes=page.locator("details.recipe-library");
    if(await recipes.getAttribute("open")===null)await recipes.locator("summary").click();
    await page.getByRole("button",{name:"Use recipe: Empty product list"}).click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.getByLabel("Choose observed endpoint",{exact:true}).selectOption("https://demo.local/api/products");
    await expect(page.getByLabel("Request endpoint",{exact:true})).toHaveValue("https://demo.local/api/products");
    await expect(page.getByLabel("URL match",{exact:true})).toHaveValue("exact");
    await page.getByLabel("Choose observed operation",{exact:true}).selectOption("CheckoutPayment");
    await expect(page.getByLabel("GraphQL operation",{exact:true})).toHaveValue("CheckoutPayment");
    await page.getByLabel("GraphQL operation",{exact:true}).fill("ManualOperation");
    await page.getByLabel("Choose observed JSON Pointer 1",{exact:true}).selectOption("/items");
    await expect(page.getByLabel("JSON Pointer 1",{exact:true})).toHaveValue("/items");
    await page.getByLabel("JSON Pointer 1",{exact:true}).fill("/stock");
    await page.getByLabel("Scenario name").fill("Release recipe "+width);
    await page.getByLabel("Replacement JSON").fill("{");
    await page.getByRole("button",{name:"Save changes",exact:true}).click();
    await expect(dialog.getByRole("alert")).toBeFocused();
    await page.getByLabel("Replacement JSON").fill("0");
    await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await widthCheck(width);
    await page.screenshot({path:info.outputPath("release-editor-"+width+".png")});
    await page.getByRole("button",{name:"Save changes",exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button",{name:"Configure Release recipe "+width}).click();
    await expect(page.getByLabel("GraphQL operation",{exact:true})).toHaveValue("ManualOperation");
    await expect(page.getByLabel("JSON Pointer 1",{exact:true})).toHaveValue("/stock");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button",{name:"Configure Release recipe "+width})).toBeFocused();
    await nav.getByRole("button",{name:"Diagnostics",exact:true}).click();
    await page.getByRole("button",{name:"Start monitoring",exact:true}).click();
    await page.getByLabel("Investigation note").fill("Release check "+width);
    await page.getByRole("button",{name:"Save note",exact:true}).click();
    await expect(page.getByText("Release check "+width,{exact:true})).toBeVisible();
    await widthCheck(width);
    await page.screenshot({path:info.outputPath("release-diagnostics-"+width+".png"),fullPage:true});
    await page.getByRole("button",{name:"Delete note",exact:true}).click();
    await page.getByRole("button",{name:"Stop monitoring",exact:true}).click();
  }
});
