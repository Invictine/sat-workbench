import { verifyToken } from '@clerk/backend';
import { clerkIssuer } from '../clerk-config.js';

export function clerkPublishableKey(env) {
  const key = env.CLERK_PUBLISHABLE_KEY;
  return env.CLERK_SECRET_KEY && clerkIssuer(key) ? key : null;
}

export async function getClerkUser(request, env, origin) {
  const key = clerkPublishableKey(env);
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!key || !token) return null;
  let session;
  try {
    session = await verifyToken(token, {
      secretKey: env.CLERK_SECRET_KEY,
      issuer: clerkIssuer(key),
      authorizedParties: [origin],
    });
  } catch {
    return null;
  }
  if (!session || typeof session.sid !== 'string' || !session.sid.startsWith('sess_') ||
      (session.sts !== undefined && session.sts !== 'active') ||
      typeof session.sub !== 'string' || !/^user_[A-Za-z0-9]+$/.test(session.sub)) return null;
  return { id: `clerk:${session.sub}` };
}
