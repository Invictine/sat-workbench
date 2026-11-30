import { getUser, handleAuth, json } from './auth.js';
import { handleProfile } from './profile.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const rp = new URL(env.APP_ORIGIN);
    if (url.origin !== rp.origin || (request.method !== 'GET' && request.headers.get('Origin') !== rp.origin)) {
      return json({ error: 'Invalid request origin.' }, 403);
    }
    try {
      if (url.pathname.startsWith('/api/auth/')) return await handleAuth(request, env, url.pathname, rp);
      if (url.pathname === '/api/profile') {
        const user = await getUser(request, env.DB);
        if (!user || request.headers.get('X-Module-Account') !== user.id) {
          return json({ error: 'Sign in to open your account.' }, 401);
        }
        return await handleProfile(request, env.DB, user.id);
      }
      return json({ error: 'Unknown account endpoint.' }, 404);
    } catch (error) {
      console.error('Account API failed', url.pathname, error?.name);
      return json({ error: 'The account service is temporarily unavailable.' }, 500);
    }
  },
};
