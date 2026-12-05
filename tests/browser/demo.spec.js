import { test, expect } from '@playwright/test';
import { openPage } from './navigation.js';

test('reviews a changed retry policy through the dashboard', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Briefing', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Simulate policy update' }).click();
  await expect(page.getByRole('heading', { name: 'Knowledge CI' })).toBeVisible();
  await expect(page.getByText('Production retry limit is five.', { exact: true })).toBeVisible();
  await expect(page.getByText('Production retry limit is now two.', { exact: true })).toBeVisible();
  await expect(page.locator('summary').filter({ hasText: 'Project C · Rollout recommendation' })).toBeVisible();
  await page.getByRole('button', { name: 'Review Memory PR' }).click();
  for (const name of ['Decision A', 'Runbook B', 'Project C']) {
    const fields = page.getByRole('group', { name: new RegExp(name) });
    await fields.getByLabel('Disposition').selectOption('updated');
    const revised = fields.getByLabel('Revised guidance');
    await revised.fill((await revised.inputValue()).replaceAll('five', 'two'));
  }
  await page.getByLabel('Review rationale').fill('Updated the three affected records to use two retries.');
  await page.getByRole('button', { name: 'Approve and apply' }).click();
  await page.getByRole('button', { name: 'Confirm approval' }).click();
  await expect(page.getByText('Approved guidance is now current.')).toBeVisible({ timeout: 15_000 });
  await openPage(page, 'Ask Nexus');
  await page.getByLabel('Your question').fill('What is the current production retry limit?');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await expect(page.getByText('Production retry limit is now two.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Production retry policy' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('Production retry limit is now two.');
  await page.getByRole('button', { name: 'All versions' }).click();
  await expect(page.getByRole('dialog')).toContainText('Version 1');

  await page.reload();
  await page.getByLabel('Your question').fill('What is the current production retry limit?');
  await page.getByRole('button', { name: 'Search evidence' }).click();
  await expect(page.getByText('Production retry limit is now two.', { exact: true })).toBeVisible();

  const secondContext = await browser.newContext({ baseURL });
  try {
    const visitor = await secondContext.newPage();
    await visitor.goto('/#ask');
    await visitor.getByLabel('Your question').fill('What is the current production retry limit?');
    await visitor.getByRole('button', { name: 'Search evidence' }).click();
    await expect(visitor.getByText('Production retry limit is five.', { exact: true })).toBeVisible();
  } finally {
    await secondContext.close();
  }
});

test('navigates the Radar on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await openPage(page, 'ECHO Radar');
  await expect(page.getByRole('heading', { name: 'ECHO Radar' })).toBeVisible();
  await expect(page.getByText(/serialize token refresh/)).toBeVisible();
  await page.getByRole('button', { name: 'Useful', exact: true }).click();
  await expect(page.getByText('Discovery feedback recorded.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('uploads and reads a PDF source through the Library', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add source' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Official TRIVORA brief');
  await dialog.getByLabel('Source type').selectOption('report');
  await dialog.getByLabel('Upload a document').setInputFiles('PROJECT ECHO.pdf');
  const uploadedResponse = page.waitForResponse((response) => response.url().endsWith('/api/ingest') && response.request().method() === 'POST', { timeout: 20_000 });
  await dialog.getByRole('button', { name: 'Ingest source' }).click();
  const result = await uploadedResponse;
  expect(result.status(), await result.text()).toBe(200);
  const uploaded = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Official TRIVORA brief' }) });
  await expect(uploaded).toBeVisible({ timeout: 10_000 });
  await uploaded.getByRole('button', { name: 'Versions' }).click();
  await dialog.getByRole('button', { name: 'Read' }).click();
  await expect(dialog).toContainText('TRIVORA 2026');
});

test('shows the primary destinations and supports keyboard focus at a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/#library');
  await page.getByRole('heading', { name: 'Knowledge Library' }).waitFor();
  await page.getByRole('link', { name: 'Skip to content' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(/#library$/);

  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  const navigation = page.getByRole('navigation', { name: 'Workspace navigation' });
  // Legacy mode has no departmental sharing, so it shows no Sharing destination.
  // Another test may have opened a Memory PR on the shared demo, so Memory may carry a count.
  const memory = navigation.getByRole('link', { name: /^Memory( \d+ open reviews?)?$/ });
  await expect(navigation.getByRole('link')).toHaveText(['Briefing', /^Memory( \d+ open reviews?)?$/, 'Discover'], { useInnerText: true });
  await expect(memory).toHaveAttribute('aria-current', 'true');
  await expect(memory).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();
  await menu.click();
  // Choosing the destination already shown closes the drawer and keeps the page.
  await memory.click();
  await expect(page).toHaveURL(/#library$/);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
