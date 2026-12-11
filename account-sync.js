const PENDING_PREFIX = 'module.sat-account.pending.';

function asError(message, { code, status } = {}) {
  const error = new Error(message);
  error.code = code ?? 'request_failed';
  error.status = status ?? null;
  return error;
}

export async function requestApi(path, { method = 'GET', body, accountId, getToken } = {}) {
  const token = getToken ? await getToken() : null;
  if (getToken && !token) throw asError('Sign in again to sync your progress.', { code: 'session_expired', status: 401 });
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(accountId ? { 'X-Module-Account': accountId } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    throw asError(error?.message || 'Network request failed', { code: 'network_error' });
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw asError('The server returned an invalid JSON response', {
      code: 'invalid_json', status: response.status,
    });
  }
  if (!response.ok) {
    throw asError(data?.error || `Request failed with status ${response.status}`, {
      code: data?.error || 'http_error', status: response.status,
    });
  }
  return data;
}

export function createAccountSync({ userId, remote, getToken, onChange = () => {} }) {
  if (!userId) throw new TypeError('createAccountSync requires a userId');
  const storageKey = PENDING_PREFIX + userId;
  let currentRemote = normalizeRemote(remote);
  let pending = readPending(storageKey);
  let currentStatus = 'saved';
  let timer = null;
  let inFlight = null;
  let disposed = false;
  let conflict = false;

  if (pending) {
    if (pending.revision !== currentRemote.revision &&
        serialize(pending.snapshot) === serialize(currentRemote.snapshot)) {
      clearPending();
    } else if (pending.revision !== currentRemote.revision) {
      conflict = true;
      setStatus('conflict');
    } else {
      setStatus('pending');
    }
  }

  function setStatus(next) {
    if (currentStatus === next) return;
    currentStatus = next;
    try { onChange(next); } catch { /* UI callbacks must not interrupt syncing. */ }
  }

  function clearTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function persistPending() {
    if (!pending) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(pending));
    } catch {
      // Keep the in-memory copy active; future calls can still retry the upload.
    }
  }

  function clearPending() {
    try {
      if (localStorage.getItem(storageKey) === serialize(pending)) localStorage.removeItem(storageKey);
    } catch { /* Storage may be unavailable. */ }
    pending = null;
  }

  function schedule() {
    clearTimer();
    if (disposed || conflict || !pending) return;
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, 650);
  }

  async function fetchRemote() {
    const latest = normalizeRemote(await requestApi('/api/profile', { accountId: userId, getToken }));
    currentRemote = latest;
    return latest;
  }

  function acceptWrite(sending, revision) {
    currentRemote = { snapshot: sending.snapshot, revision };
    if (pending === sending || serialize(pending.snapshot) === serialize(sending.snapshot)) {
      clearPending();
      conflict = false;
      setStatus('saved');
      return true;
    }
    // A newer edit arrived during the request and can use the accepted revision.
    pending.revision = revision;
    persistPending();
    setStatus('pending');
    schedule();
    return false;
  }

  async function sendPending() {
    if (disposed || !pending || conflict) return false;
    const sending = pending;
    setStatus('saving');
    try {
      const result = await requestApi('/api/profile', {
        method: 'PUT',
        body: { snapshot: sending.snapshot, revision: sending.revision },
        accountId: userId,
        getToken,
      });
      return acceptWrite(sending, result.revision);
    } catch (error) {
      if (error.status === 409) {
        try {
          const latest = await fetchRemote();
          if (serialize(latest.snapshot) === serialize(sending.snapshot)) return acceptWrite(sending, latest.revision);
        } catch {
          // Keep the conflict visible even if refreshing its remote side fails.
        }
        conflict = true;
        setStatus('conflict');
      } else if (error.status === 401 || error.status === 403) {
        setStatus('expired');
      } else if (error.status === 413) {
        setStatus('large');
      } else {
        setStatus('pending');
      }
      return false;
    }
  }

  function flush() {
    clearTimer();
    if (disposed || !pending || conflict) return Promise.resolve(!pending);
    if (inFlight) return inFlight;
    inFlight = sendPending().finally(() => { inFlight = null; });
    return inFlight;
  }

  return {
    getSnapshot() {
      return pending ? pending.snapshot : currentRemote.snapshot;
    },

    queue(snapshot) {
      if (disposed) return;
      // Clone synchronously: callers may mutate their app state immediately afterward.
      let serialized;
      try { serialized = JSON.stringify(snapshot); }
      catch {
        setStatus('large');
        return;
      }
      if (typeof serialized !== 'string') {
        setStatus('large');
        return;
      }
      const copy = JSON.parse(serialized);
      const revision = pending?.revision ?? currentRemote.revision;
      pending = { snapshot: copy, revision };
      persistPending();
      if (!conflict) setStatus('pending');
      schedule();
    },

    async flush() {
      const cleared = await flush();
      return cleared && !pending;
    },

    async replaceRemote() {
      if (disposed || !pending) return !pending;
      clearTimer();
      try {
        if (inFlight) await inFlight;
        if (disposed || !pending) return !pending;
        const latest = await fetchRemote();
        pending.revision = latest.revision;
        persistPending();
        conflict = false;
        setStatus('pending');
        const cleared = await flush();
        return cleared && !pending;
      } catch {
        setStatus('conflict');
        return false;
      }
    },

    async useRemote() {
      clearTimer();
      const pendingAtChoice = pending;
      try {
        if (inFlight) await inFlight;
        if (disposed) return null;
        const latest = await fetchRemote();
        // Do not discard edits queued while the user choice was loading remote data.
        if (pending !== pendingAtChoice) {
          conflict = true;
          setStatus('conflict');
          return null;
        }
        clearPending();
        conflict = false;
        setStatus('saved');
        return latest.snapshot;
      } catch (error) {
        if (error.status === 401 || error.status === 403) setStatus('expired');
        else setStatus('pending');
        return null;
      }
    },

    status() {
      return currentStatus;
    },
    canLeave() {
      if (!pending) return true;
      try { return localStorage.getItem(storageKey) === serialize(pending); }
      catch { return false; }
    },

    dispose() {
      disposed = true;
      clearTimer();
    },
  };
}

function normalizeRemote(value) {
  return {
    snapshot: value?.snapshot ?? null,
    revision: Number.isSafeInteger(value?.revision) && value.revision >= 0
      ? value.revision
      : 0,
  };
}

function serialize(value) {
  try { return JSON.stringify(value); } catch { return undefined; }
}

function readPending(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
        !Object.prototype.hasOwnProperty.call(value, 'snapshot')) return null;
    return value;
  } catch {
    return null;
  }
}
