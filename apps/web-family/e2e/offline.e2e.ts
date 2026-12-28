import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bg } from '@fc/i18n';
import { chromium, type Page } from 'playwright-core';

// Runs against `pnpm --filter @fc/web-family preview --port 4173` with the locally installed Google Chrome.
const URL = process.env.FC_E2E_URL ?? 'http://localhost:4173/';
const DAYS = 7;

const passed = (what: string) => process.stdout.write(`✓ ${what}\n`);

async function completeOnboarding(page: Page) {
  const next = () => page.getByRole('button', { name: bg.common.continue, exact: true }).click();
  const radio = (name: string) => page.getByRole('radio', { name, exact: true });
  await page.getByRole('button', { name: bg.screens.today.startSurvey }).click();
  await page.getByRole('checkbox', { name: bg.onboarding.age.confirm }).click();
  await page.getByRole('textbox', { name: bg.onboarding.age.label }).fill('35');
  await next();
  await radio(bg.goals.general_fitness).click();
  await next();
  await radio(bg.styles.fitness).click();
  await next();
  await radio(bg.experience.beginner).click();
  for (let i = 0; i < 5; i++) await next();
  await page.getByRole('checkbox', { name: bg.equipment.mat, exact: true }).click();
  await page.getByRole('checkbox', { name: bg.equipment.dumbbells, exact: true }).click();
  await next();
  for (let day = 0; day < DAYS; day++) await radio(bg.locations.home).nth(day).click();
  await next();
  await page.getByRole('button', { name: bg.onboarding.finish }).click();
  await page.getByRole('button', { name: bg.onboarding.result.start, exact: true }).click();
}

async function storedPlaintext(page: Page): Promise<{ records: number; extractableKey: boolean; leaks: boolean }> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('fitnesscoach');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('open failed'));
    });
    const all = (store: string) =>
      new Promise<unknown[]>((resolve) => {
        const req = db.transaction(store).objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result);
      });
    const rows = [...(await all('profiles')), ...(await all('plans'))] as Array<{ ciphertext: ArrayBuffer }>;
    const [key] = (await all('keys')) as CryptoKey[];
    const leaks = rows.some((r) => /heightCm|weightKg|"goal"|"days"/.test(new TextDecoder().decode(r.ciphertext) + JSON.stringify(r)));
    db.close();
    return { records: rows.length, extractableKey: key?.extractable ?? true, leaks };
  });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 430, height: 932 }, locale: 'bg-BG' });
const page = await context.newPage();
try {
  await page.goto(URL);
  await page.getByText(bg.screens.today.greeting).waitFor();
  passed('Welcome screen in Bulgarian');

  await completeOnboarding(page);
  await page.getByRole('tab', { name: bg.tabs.today, selected: true }).waitFor();
  passed('Onboarding completed → Today');

  await page.getByText(bg.web.offlineReady).waitFor({ timeout: 30_000 });
  assert.equal(await page.evaluate(() => navigator.serviceWorker.controller !== null), true);
  passed('Service worker active, offline status shown');

  const stored = await storedPlaintext(page);
  assert.ok(stored.records >= 2, 'profile and plan are stored');
  assert.equal(stored.extractableKey, false);
  assert.equal(stored.leaks, false, 'IndexedDB must hold ciphertext only');
  passed('IndexedDB holds only ciphertext and a non-extractable key');

  await page.reload();
  await page.getByRole('tab', { name: bg.tabs.today, selected: true }).waitFor();
  passed('Profile and plan survive a reload');

  await context.setOffline(true);
  await assert.rejects(page.evaluate((u) => fetch(`${u}__network_probe__?${Date.now()}`), URL), 'network is really off');
  await page.reload();
  await page.getByRole('tab', { name: bg.tabs.today, selected: true }).waitFor();
  passed('Reload without network renders the app from the service worker cache');
} catch (error) {
  const shot = join(tmpdir(), 'fc-web-e2e-failure.png');
  await page.screenshot({ path: shot, fullPage: true });
  process.stderr.write(`Screenshot of the failure: ${shot}\n`);
  throw error;
} finally {
  await browser.close();
}
