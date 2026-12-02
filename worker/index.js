import { getUser, handleAuth, json } from './auth.js';
import { clerkPublishableKey, getClerkUser } from './clerk.js';
import { handleProfile } from './profile.js';
import { githubOAuthConfigured, handleGitHubOAuth } from './github-oauth.js';
import { firebaseGoogleConfig, handleGoogleOAuth } from './google-oauth.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const rp = new URL(env.APP_ORIGIN);
    if (url.origin !== rp.origin || (request.method !== 'GET' && request.headers.get('Origin') !== rp.origin)) {
      return json({ error: 'Invalid request origin.' }, 403);
    }
    try {
      if (url.pathname === '/api/auth/session' && request.method === 'GET') {
        return json({ user: await getUser(request, env.DB), clerkPublishableKey: clerkPublishableKey(env), githubOAuth: githubOAuthConfigured(env), googleOAuth: firebaseGoogleConfig(env) });
      }
      if (url.pathname.startsWith('/api/auth/github/')) {
        return await handleGitHubOAuth(request, env, url, rp.origin);
      }
      if (url.pathname === '/api/auth/google/session') return await handleGoogleOAuth(request, env);
      if (url.pathname.startsWith('/api/auth/')) {
        if (clerkPublishableKey(env) && url.pathname.startsWith('/api/auth/register/')) {
          return json({ error: 'Create your account with Clerk.' }, 403);
        }
        return await handleAuth(request, env, url.pathname, rp);
      }
      if (url.pathname === '/api/profile') {
        const clerk = request.headers.has('Authorization');
        const user = clerk ? await getClerkUser(request, env, rp.origin) : await getUser(request, env.DB);
        if (!user || request.headers.get('X-Module-Account') !== user.id) {
          return json({ error: 'Sign in to open your account.' }, 401);
        }
        if (clerk && request.method === 'PUT') {
          await env.DB.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING')
            .bind(user.id, 'Clerk account', Date.now()).run();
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
