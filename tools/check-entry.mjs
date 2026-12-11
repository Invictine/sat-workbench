import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Use a throwaway local D1 instance, with Clerk disabled, for registration.
const origin = new URL(process.argv[2] ?? 'http://localhost:8793');
assert.equal(origin.hostname, 'localhost', 'This test creates a local passkey account.');
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const click = action => page.locator(`[data-action="${action}"]:visible`).first().click();
  const synced = () => page.locator('[data-site-sync-status][data-state="saved"]').waitFor();
  const goal = page.locator('#study-goal');
  const setGoal = async value => {
    await goal.fill(value);
    await page.locator('.goal-form button').click();
  };
  const devtools = await context.newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
    },
  });

  await page.route('**/api/auth/session', route => route.abort(), { times: 1 });
  await page.goto(origin.href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.session-notice');
  await click('account');
  await click('account-reconnect');
  await page.waitForSelector('[data-action="account-login"]');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await click('sample-answer');
  await page.waitForSelector('[data-result="retry"]');
  await page.locator('[data-action="sample-answer"]').nth(1).click();
  await page.waitForSelector('[data-result="correct"]');
  await click('home');
  await setGoal('22');
  console.log('Landing, interactive question, session retry and guest practice passed.');

  // A valid cookie can exist even if loading the account fails. Retrying must
  // open the original profile without initiating a second registration.
  await page.route('**/api/profile', route => route.abort(), { times: 1 });
  let registrations = 0;
  page.on('request', request => {
    if (request.url().endsWith('/api/auth/register/verify')) registrations++;
  });
  await click('account');
  await page.locator('.auth-passkeys summary').click();
  await page.fill('#account-name', 'Greenbook QA');
  await page.locator('.account-register button').click();
  await click('account-reconnect');
  await click('account-import');
  await synced();
  assert.equal(registrations, 1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await synced();
  assert.equal(await goal.inputValue(), '22');
  await setGoal('31');
  await synced();
  await click('account');
  await click('account-logout');
  await page.waitForSelector('.welcome-hero');
  assert.equal((await (await context.request.get(new URL('/api/auth/session', origin).href)).json()).user, null);
  await click('home');
  assert.equal(await goal.inputValue(), '22');
  await click('account');
  await click('account-login');
  await synced();
  assert.equal(await goal.inputValue(), '31');
  await click('welcome');
  assert.equal(await page.locator('.welcome-access [data-action="account"]').innerText(), 'Account');
  await click('home');
  await synced();
  await click('account');
  await click('account-logout');
  await page.waitForSelector('.welcome-hero');
  assert.deepEqual(errors, []);
  console.log('Passkey, profile recovery, import, persistence, logout and account isolation passed.');
} finally {
  await browser.close();
}
