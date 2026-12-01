import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';

const SESSION_COOKIE = '__Host-module_session';
const CHALLENGE_COOKIE = '__Host-module_challenge';
const SESSION_AGE = 30 * 24 * 60 * 60;
const CHALLENGE_AGE = 5 * 60;
const MAX_AUTH_BODY = 32 * 1024;
const encoder = new TextEncoder();

export function json(data, status = 200, cookies = []) {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return Response.json(data, { status, headers });
}

function cookie(name, value, age) {
  return `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
}

export function tokenFrom(request, name) {
  const value = request.headers.get('Cookie')?.split(/;\s*/).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value ?? '') ? value : null;
}

export function newToken() {
  return isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));
}

export async function tokenHash(token) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return isoBase64URL.fromBuffer(new Uint8Array(digest));
}

async function readAuthBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_AUTH_BODY);
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
      if (length + value.byteLength > buffer.byteLength) { await reader.cancel(); return null; }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function getUser(request, db) {
  const token = tokenFrom(request, SESSION_COOKIE);
  if (!token) return null;
  return db.prepare(`SELECT users.id, users.display_name AS name FROM sessions
    JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?`)
    .bind(await tokenHash(token), Date.now()).first();
}

export async function sessionCookies(db, user, statements = []) {
  const token = newToken();
  const now = Date.now();
  await db.batch([...statements,
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await tokenHash(token), user.id, now + SESSION_AGE * 1000),
  ]);
  return [cookie(CHALLENGE_COOKIE, '', 0), cookie(SESSION_COOKIE, token, SESSION_AGE)];
}

async function issueSession(db, user, statements = []) {
  return json({ user }, 200, await sessionCookies(db, user, statements));
}

async function saveChallenge(db, options, kind, user = null) {
  const token = newToken();
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM auth_challenges WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO auth_challenges (id, kind, challenge, user_id, display_name, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(await tokenHash(token), kind, options.challenge, user?.id ?? null, user?.name ?? null, now + CHALLENGE_AGE * 1000),
  ]);
  return json({ options }, 200, [cookie(CHALLENGE_COOKIE, token, CHALLENGE_AGE)]);
}

async function consumeChallenge(request, db, kind) {
  const token = tokenFrom(request, CHALLENGE_COOKIE);
  if (!token) return null;
  return db.prepare(`DELETE FROM auth_challenges WHERE id = ? AND kind = ? AND expires_at > ?
    RETURNING challenge, user_id, display_name`).bind(await tokenHash(token), kind, Date.now()).first();
}

async function registrationOptions(request, db, rp) {
  const body = await readAuthBody(request);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 60) return json({ error: 'Enter a display name of 1 to 60 characters.' }, 400);
  const user = { id: crypto.randomUUID(), name };
  const options = await generateRegistrationOptions({
    rpName: 'Module SAT Workbench', rpID: rp.hostname, userID: encoder.encode(user.id), userName: name, userDisplayName: name,
    attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    supportedAlgorithmIDs: [-7, -257],
  });
  return saveChallenge(db, options, 'register', user);
}

async function finishRegistration(request, db, rp) {
  const response = await readAuthBody(request);
  if (!response?.id || !response?.response) return json({ error: 'The passkey response is missing.' }, 400);
  const saved = await consumeChallenge(request, db, 'register');
  if (!saved) return json({ error: 'This request expired. Create your passkey again.' }, 400);
  const verification = await verifyRegistrationResponse({
    response, expectedChallenge: saved.challenge, expectedOrigin: rp.origin, expectedRPID: rp.hostname, requireUserVerification: true,
  }).catch(() => null);
  if (!verification?.verified) return json({ error: 'The passkey could not be verified. Try again.' }, 400);
  const { credential } = verification.registrationInfo;
  const user = { id: saved.user_id, name: saved.display_name };
  return issueSession(db, user, [
    db.prepare('INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?)').bind(user.id, user.name, Date.now()),
    db.prepare('INSERT INTO passkeys (id, user_id, public_key, counter) VALUES (?, ?, ?, ?)')
      .bind(credential.id, user.id, isoBase64URL.fromBuffer(credential.publicKey), credential.counter),
  ]);
}

async function finishLogin(request, db, rp) {
  const response = await readAuthBody(request);
  if (typeof response?.id !== 'string' || !response.response) return json({ error: 'The passkey response is missing.' }, 400);
  const saved = await consumeChallenge(request, db, 'login');
  if (!saved) return json({ error: 'This request expired. Sign in again.' }, 400);
  const passkey = await db.prepare(`SELECT passkeys.*, users.display_name FROM passkeys
    JOIN users ON users.id = passkeys.user_id WHERE passkeys.id = ?`).bind(response.id).first();
  const rejected = () => json({ error: 'This passkey could not sign in to a Module account.' }, 401);
  if (!passkey || response.response.userHandle !== isoBase64URL.fromBuffer(encoder.encode(passkey.user_id))) return rejected();
  const verification = await verifyAuthenticationResponse({
    response, expectedChallenge: saved.challenge, expectedOrigin: rp.origin, expectedRPID: rp.hostname, requireUserVerification: true,
    credential: { id: passkey.id, publicKey: isoBase64URL.toBuffer(passkey.public_key), counter: passkey.counter },
  }).catch(() => null);
  if (!verification?.verified) return rejected();
  const { newCounter } = verification.authenticationInfo;
  return issueSession(db, { id: passkey.user_id, name: passkey.display_name }, [
    db.prepare('UPDATE passkeys SET counter = MAX(counter, ?) WHERE id = ?').bind(newCounter, passkey.id),
  ]);
}

export async function handleAuth(request, env, path, rp) {
  const db = env.DB;
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (path === '/api/auth/logout') {
    const token = tokenFrom(request, SESSION_COOKIE);
    if (token) {
      const user = await getUser(request, db);
      if (user && request.headers.get('X-Module-Account') !== user.id) return json({ error: 'The active account changed.' }, 401);
      await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await tokenHash(token)).run();
    }
    return json({ user: null }, 200, [cookie(SESSION_COOKIE, '', 0), cookie(CHALLENGE_COOKIE, '', 0)]);
  }
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const limit = await env.AUTH_LIMIT.limit({ key: ip });
  if (!limit.success) return json({ error: 'Too many sign-in requests. Try again in a minute.' }, 429);
  if (path === '/api/auth/register/options') return registrationOptions(request, db, rp);
  if (path === '/api/auth/register/verify') return finishRegistration(request, db, rp);
  if (path === '/api/auth/login/options') {
    const options = await generateAuthenticationOptions({ rpID: rp.hostname, userVerification: 'required' });
    return saveChallenge(db, options, 'login');
  }
  if (path === '/api/auth/login/verify') return finishLogin(request, db, rp);
  return json({ error: 'Unknown account endpoint.' }, 404);
}
