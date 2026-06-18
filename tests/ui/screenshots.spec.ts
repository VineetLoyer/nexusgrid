import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
test('operator walkthrough: inspect, configure, verify, filter, and review intelligence', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('pageerror', (e) => failures.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fleet overview', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /ng-compute-01/ })).toBeVisible();
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  mkdirSync('docs/screenshots', { recursive: true });
  await page.screenshot({ path: 'docs/screenshots/overview.png', fullPage: true });
  await page
    .getByRole('button', { name: /ng-worker-07/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'ng-worker-07' })).toBeVisible();
  await expect(dialog.getByText('15-minute capacity outlook')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/node-inspector.png', fullPage: false });
  await dialog.getByRole('button', { name: 'Configuration', exact: true }).click();
  await dialog.getByLabel('Utilization alert threshold').fill('90');
  await dialog.getByRole('button', { name: 'Apply configuration', exact: true }).click();
  await expect(dialog.getByText('Configuration verified')).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/configuration.png', fullPage: false });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Operations', exact: true }).click();
  await expect(page.getByText('SUCCEEDED', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/operations.png', fullPage: true });
  await page.getByRole('button', { name: /^Fleet\s*20$/ }).click();
  await page.getByRole('textbox', { name: 'Search nodes' }).fill('node07');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Search nodes' }).fill('not-a-node');
  await expect(page.getByText('No nodes match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByRole('button', { name: 'Intelligence ML', exact: true }).click();
  await expect(page.getByText('rolling-baseline-v1', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/intelligence.png', fullPage: true });
  await page.getByRole('button', { name: 'Telemetry', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Collection topology' })).toBeVisible();
  await page.screenshot({ path: 'docs/screenshots/telemetry.png', fullPage: true });
  expect(failures).toEqual([]);
});
test('mobile dashboard stays within the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible();
  await expect(page.getByRole('button', { name: /ng-compute-01/ })).toBeVisible();
  const sizes = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: innerWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.width);
  await page.screenshot({ path: 'docs/screenshots/mobile.png', fullPage: true });
});
