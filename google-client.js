const sdkBase = 'https://www.gstatic.com/firebasejs/13.4.0';
let ready;

export function prepareGoogleSignIn(config) {
  if (ready) return ready;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Google sign-in took too long to load.')), 10_000);
  });
  const modules = Promise.all([import(`${sdkBase}/firebase-app.js`), import(`${sdkBase}/firebase-auth.js`)]);
  return ready = Promise.race([modules, timeout]).then(([app, auth]) => {
    const instance = app.initializeApp(config, 'module-workbench-sign-in');
    const session = auth.initializeAuth(instance, {
      persistence: auth.inMemoryPersistence,
      popupRedirectResolver: auth.browserPopupRedirectResolver,
    });
    return { auth, session };
  }).catch(() => {
    ready = undefined;
    throw new Error('Google sign-in couldn’t load. Check your connection or choose another method.');
  }).finally(() => clearTimeout(timer));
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
