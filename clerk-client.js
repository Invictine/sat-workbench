import { clerkIssuer } from './clerk-config.js';

function loadScript(src, publishableKey) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const failed = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('Sign-in could not load. Check your connection and try again.'));
    };
    const timeout = setTimeout(failed, 6_000);
    script.src = src;
    script.crossOrigin = 'anonymous';
    if (publishableKey) script.dataset.clerkPublishableKey = publishableKey;
    script.onload = () => { clearTimeout(timeout); resolve(); };
    script.onerror = failed;
    document.head.append(script);
  });
}

let loading;
export function loadClerk(publishableKey) {
  loading ??= (async () => {
    const issuer = clerkIssuer(publishableKey);
    if (!issuer) throw new Error('Sign-in is unavailable.');
    if (!window.__internal_ClerkUICtor) await loadScript(`${issuer}/npm/@clerk/ui@1/dist/ui.browser.js`);
    if (!window.Clerk) await loadScript(`${issuer}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, publishableKey);
    const clerk = window.Clerk;
    await clerk.load({
      ui: { ClerkUI: window.__internal_ClerkUICtor },
      appearance: { variables: { colorPrimary: '#214797' } },
      signInFallbackRedirectUrl: location.origin,
      signUpFallbackRedirectUrl: location.origin,
    });
    return clerk;
  })().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
}
