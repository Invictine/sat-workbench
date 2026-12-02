const sdkBase = 'https://www.gstatic.com/firebasejs/13.4.0';
let ready;

export function prepareGoogleSignIn(config) {
  return ready ??= Promise.all([import(`${sdkBase}/firebase-app.js`), import(`${sdkBase}/firebase-auth.js`)]).then(([app, auth]) => {
    const instance = app.initializeApp(config, 'module-workbench-sign-in');
    const session = auth.initializeAuth(instance, {
      persistence: auth.inMemoryPersistence,
      popupRedirectResolver: auth.browserPopupRedirectResolver,
    });
    return { auth, session };
  }).catch(error => { ready = undefined; throw error; });
}

export async function signInWithGoogle(config, exchange) {
  const { auth, session } = await prepareGoogleSignIn(config);
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const { user } = await auth.signInWithPopup(session, provider);
    return await exchange(await user.getIdToken());
  } finally {
    await auth.signOut(session).catch(() => {});
  }
}
