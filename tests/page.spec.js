// Tests for the 7S audit dashboard. Run with: npm test
const { test, expect, open, reload, saved, download, fileMenu, openAll, commonTests } = require('./helpers');

const AUDITS = 'sevenS_audits_v1';
const ACTIONS = 'sevenS_actions_v1';
const tab = (page, name) => page.locator('nav.tabs').getByRole('button', { name, exact: true }).click();

commonTests({ tabs: ['Dashboard', 'New Audit', 'Audit History', 'Action Plan', 'Settings'], tab, key: AUDITS });

// Answers all 35 questions: No to the first `no` of them and Yes to the rest.
async function audit(page, { area, no = 0 }) {
  await tab(page, 'New Audit');
  await page.fill('#auditDate', '2026-03-04');
  await page.fill('#auditorName', 'Test Auditor');
  await page.fill('#areaName', area);
  await expect(page.locator('#audit button.y')).toHaveCount(35);
  for (let i = 0; i < 35; i++) await page.locator(`#audit button.${i < no ? 'n' : 'y'}`).nth(i).click();
  await expect(page.locator('#answered')).toHaveText(/35 of 35/);
}

test('the example is shown first and is never saved', async ({ page }) => {
  await open(page);
  await expect(page.locator('#exampleBar')).toBeVisible();
  expect(await saved(page, AUDITS)).toBeNull();
  // Working on an example action must not store it as a real one.
  await tab(page, 'Action Plan');
  await openAll(page);
  await page.locator('section.view.active input[type=checkbox]:visible').first().click();
  await expect.poll(async () => (await saved(page, ACTIONS)) || []).toEqual([]);
  expect((await saved(page, AUDITS)) || []).toEqual([]);
  // The example is still there for the next visit.
  await reload(page);
  await expect(page.locator('#exampleBar')).toBeVisible();
  await tab(page, 'Audit History');
  await expect(page.locator('#history').getByRole('button', { name: /^Delete the audit/ })).toHaveCount(3);
});

test('a cleared example stays cleared', async ({ page }) => {
  await open(page);
  await Promise.all([page.waitForEvent('load'), page.click('#clearExampleBtn')]);
  await expect(page.locator('#exampleBar')).toBeHidden();
  await reload(page);
  await expect(page.locator('#exampleBar')).toBeHidden();
  expect(await saved(page, AUDITS)).toEqual([]);
});

test('a full audit scores 100%, is saved and is still there after a reload', async ({ page }) => {
  await open(page);
  await audit(page, { area: 'Test Line' });
  await expect(page.locator('#liveScore')).toHaveText('100%');
  await page.click('#saveAuditBtn');
  await reload(page);
  await expect(page.locator('#exampleBar')).toBeHidden();
  const list = await saved(page, AUDITS);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ date: '2026-03-04', auditor: 'Test Auditor', area: 'Test Line' });
  await tab(page, 'Audit History');
  await expect(page.locator('#history')).toContainText('Test Line');
});

test('No answers lower the score and the ones you pick become actions', async ({ page }) => {
  await open(page);
  await audit(page, { area: 'Test Line', no: 7 });
  // 28 of 35 is 80%.
  await expect(page.locator('#liveScore')).toHaveText('80%');
  await page.click('#saveAuditBtn');
  await expect(page.locator('#pickList input')).toHaveCount(7);
  await page.click('#pickNone');
  await page.locator('#pickList input').first().check();
  await page.click('#pickSave');
  await reload(page);
  const actions = await saved(page, ACTIONS);
  expect(actions).toHaveLength(1);
  await tab(page, 'Action Plan');
  await openAll(page);
  await expect(page.getByText(actions[0].title.replace(/^\[\w+\] /, '')).filter({ visible: true }).first()).toBeVisible();
});

test('a backup can be cleared and loaded back', async ({ page }) => {
  await open(page);
  await audit(page, { area: 'Backup Line' });
  await page.click('#saveAuditBtn');
  const before = await saved(page, AUDITS);
  expect(before).toHaveLength(1);
  const file = await download(page, () => fileMenu(page, '#fmBackup'));
  await page.evaluate(() => localStorage.clear());
  await reload(page);
  expect(await saved(page, AUDITS)).toBeNull();
  await page.setInputFiles('#fmFile', { name: file.name, mimeType: 'application/json', buffer: Buffer.from(file.text) });
  await expect.poll(() => saved(page, AUDITS)).toEqual(before);
});

test('a saved audit is written to the change log', async ({ page }) => {
  await open(page);
  await audit(page, { area: 'Log Line' });
  await page.click('#saveAuditBtn');
  await expect(page.locator('#rmLogBox summary')).not.toHaveText(/\(0 entries\)/);
});
