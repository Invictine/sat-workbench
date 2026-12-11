export const bookMark = `<svg class="book-mark" aria-hidden="true" viewBox="0 0 42 38" fill="currentColor">
  <path d="M1 8.5c7 .2 13.7 2.6 18.5 7v20.2C14 31 7.2 29.3 1 29V8.5Z"/>
  <path d="M41 8.5c-7 .2-13.7 2.6-18.5 7v20.2C28 31 34.8 29.3 41 29V8.5Z"/>
  <path d="M23 11.2C24 7 29.4 3.3 36 1v5.5a32 32 0 0 0-13 5Z" fill="#579654"/>
</svg>`;

const google = `<svg aria-hidden="true" viewBox="0 0 24 24">
  <path fill="#4285f4" d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.94a5.07 5.07 0 0 1-2.2 3.32v2.76h3.56c2.08-1.91 3.3-4.74 3.3-8.09Z"/>
  <path fill="#34a853" d="M12 23c2.97 0 5.46-.98 7.3-2.66l-3.56-2.76A6.61 6.61 0 0 1 12 18.64a6.61 6.61 0 0 1-6.2-4.57H2.13v2.84A11 11 0 0 0 12 23Z"/>
  <path fill="#fbbc05" d="M5.8 14.07a6.61 6.61 0 0 1 0-4.14V7.09H2.13a11 11 0 0 0 0 9.82Z"/>
  <path fill="#ea4335" d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.58 10.58 0 0 0 12 1a11 11 0 0 0-9.87 6.09L5.8 9.93A6.61 6.61 0 0 1 12 5.36Z"/>
</svg>`;
const github = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.8-.25.8-.56v-2.15c-3.24.7-3.92-1.37-3.92-1.37-.53-1.35-1.29-1.71-1.29-1.71-1.06-.73.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.73 1.27 3.4.97.11-.75.41-1.27.74-1.56-2.58-.3-5.3-1.3-5.3-5.76 0-1.27.46-2.31 1.2-3.13-.12-.29-.52-1.48.12-3.09 0 0 .98-.32 3.19 1.19a11.1 11.1 0 0 1 5.82 0c2.21-1.51 3.19-1.19 3.19-1.19.64 1.61.24 2.8.12 3.09.75.82 1.2 1.86 1.2 3.13 0 4.47-2.72 5.46-5.31 5.75.42.36.79 1.07.79 2.16v3.18c0 .31.21.66.8.56A11.6 11.6 0 0 0 12 .7Z"/>
</svg>`;
const passkey = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="8" cy="15" r="5.5"/><path d="m12 11 9-9m-5 5 3 3m0-6 3 3M6.8 16.3h.1"/>
</svg>`;

export function signInContent({ button, escape, message, available, passkeys, hasGoogle, hasGitHub, hasClerk }) {
  const method = (logo, label, action) => button(logo + label, action, 'secondary provider');
  const options = [
    hasGoogle && method(google, 'Continue with Google', 'google-login'),
    hasGitHub && method(github, 'Continue with GitHub', 'github-login'),
    hasClerk && method('', 'Continue with Clerk', 'clerk-login'),
    passkeys && method(passkey, 'Sign in with a passkey', 'account-login'),
  ].filter(Boolean).join('');
  const heading = available ? 'Sign in to Greenbook' : 'Reconnect to Greenbook';
  return `<div class="access-top">${bookMark}${button('×', 'close', 'ghost dismiss', 'aria-label="Close sign-in"')}</div>
    <h2>${heading}</h2>
    <p class="access-intro">${available ? 'Keep your tests, answers and progress in sync across devices.' : 'We couldn’t load your account. Check your connection and try again.'}</p>
    <p data-account-error class="notice error" role="alert" ${message ? '' : 'hidden'}>${escape(message)}</p>
    <div class="account-methods">${available ? options || '<p>Passkeys aren’t supported in this browser. You can practice as a guest.</p>' : button('Try again', 'account-reconnect', 'primary')}</div>
    ${available && passkeys && !hasClerk ? `<details class="auth-passkeys">
      <summary>Create a new passkey account</summary>
      <form data-account-form="register" class="account-register">
        <label class="field" for="account-name">Display name<input id="account-name" name="name" placeholder="Your name" maxlength="60" autocomplete="nickname" required></label>
        <button type="submit" class="btn primary">Create passkey</button>
      </form></details>` : ''}
    <p class="auth-pending" role="status" hidden></p>
    ${available && options ? '<p class="method-help">Returning? Use the same sign-in method as last time. Each method has its own progress.</p>' : ''}`;
}

export function signInError(error) {
  if (['NotAllowedError', 'WebAuthnError', 'AbortError'].includes(error.name)) {
    return 'The passkey request didn’t finish. Try again or choose another sign-in method.';
  }
  const messages = {
    'auth/popup-blocked': 'Allow pop-ups for Greenbook, then try Google sign-in again.',
    'auth/popup-closed-by-user': 'Google sign-in was cancelled. You can try again.',
    'auth/cancelled-popup-request': 'Google sign-in was interrupted. Try again in this tab.',
    'auth/unauthorized-domain': 'Google sign-in is unavailable at this address.',
    'auth/network-request-failed': 'Google sign-in lost its connection. Try again.',
    'network_error': 'We couldn’t reach Greenbook. Check your connection and try again.',
    'invalid_json': 'The account service didn’t respond correctly. Try again.',
  };
  if (Object.hasOwn(messages, error.code)) return messages[error.code];
  if (String(error.code).startsWith('auth/')) return 'Google sign-in couldn’t finish. Try again or use another method.';
  return error.message || 'Sign-in couldn’t finish. Try again.';
}
