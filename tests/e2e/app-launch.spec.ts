import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import path from 'node:path';

let electronApp: ElectronApplication;
let page: Page;
const externalRequests: string[] = [];

test.beforeAll(async () => {
  electronApp = await electron.launch({
    args: [path.join(process.cwd(), '.vite/build/main.js')],
  });
  electronApp.context().on('request', (request) => {
    if (/^https?:/u.test(request.url())) externalRequests.push(request.url());
  });
  page = await electronApp.firstWindow();
});

test.afterAll(async () => {
  await electronApp?.close();
});

test('opens the Ukrainian application shell without privileged renderer APIs', async () => {
  await expect(page.getByRole('heading', { name: 'Облік майна' })).toBeVisible();
  expect(await page.evaluate(() => typeof window.require)).toBe('undefined');
  expect(await page.evaluate(() => typeof window.accountingApi)).toBe('object');
});

test('renders local navigation without external requests and exposes keyboard focus', async () => {
  for (const label of ['Головна', 'Майно', 'Операції', 'Документи', 'Довідники', 'Дані']) {
    await expect(page.getByRole('menuitem', { name: label })).toBeVisible();
  }

  await page.keyboard.press('Tab');
  await expect(page.locator(':focus-visible')).toBeVisible();
  expect(externalRequests).toEqual([]);
  expect(await page.locator('html').getAttribute('lang')).toBe('uk');
});

declare global {
  interface Window {
    require?: unknown;
  }
}
