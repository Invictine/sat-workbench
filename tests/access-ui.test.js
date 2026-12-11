import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInContent, signInError } from '../access-ui.js';

const render = overrides => signInContent({
  button: (label, action) => `<button data-action="${action}">${label}</button>`,
  escape: value => value ?? '',
  available: true, passkeys: true, hasGoogle: true, hasGitHub: true,
  ...overrides,
});

test('session failure offers recovery instead of stale providers or registration', () => {
  const html = render({ available: false });
  assert.match(html, /account-reconnect/);
  assert.doesNotMatch(html, /google-login|account-login|github-login|account-register/);
});

test('the provider list respects browser capabilities and server registration policy', () => {
  assert.match(render(), /account-register/);
  const clerk = render({ hasClerk: true, hasGoogle: false });
  assert.match(clerk, /clerk-login/);
  assert.match(clerk, /account-login/);
  assert.doesNotMatch(clerk, /account-register|google-login/);
  const social = render({ passkeys: false });
  assert.match(social, /google-login/);
  assert.match(social, /github-login/);
  assert.doesNotMatch(social, /account-login|account-register/);
});

test('sign-in errors give a recovery action and hide raw provider diagnostics', () => {
  assert.match(signInError({ code: 'auth/popup-blocked' }), /Allow pop-ups/);
  assert.match(signInError({ name: 'NotAllowedError' }), /passkey/);
  assert.match(signInError({ code: 'network_error' }), /connection/);
  assert.doesNotMatch(signInError({ code: 'auth/internal-error', message: 'raw diagnostic' }), /raw diagnostic/);
});
