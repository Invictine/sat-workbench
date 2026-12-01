const MAX_SNAPSHOT_BYTES = 1_800_000;
const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const timestamp = value => Number.isFinite(value) && value >= 0;
const section = value => value === 'rw' || value === 'math';
const question = value => object(value) && typeof value.prompt === 'string' && typeof value.answer === 'string'
  && Array.isArray(value.choices) && [0, 4].includes(value.choices.length) && value.choices.every(choice => typeof choice === 'string')
  && (!value.difficulty || ['easy', 'medium', 'hard'].includes(value.difficulty)) && (value.skill == null || typeof value.skill === 'string');

function validExam(exam) {
  return object(exam) && typeof exam.title === 'string' && Number.isFinite(exam.breakMinutes)
    && Array.isArray(exam.modules) && exam.modules.length > 0 && exam.modules.every(module =>
      object(module) && section(module.section) && Number.isFinite(module.minutes) && module.minutes > 0
      && Array.isArray(module.questions) && module.questions.length > 0 && module.questions.every(question));
}

function validAttempt(value) {
  if (value === null) return true;
  if (!object(value) || !validExam(value.exam) || !['ready', 'break', 'test', 'module-review', 'paused'].includes(value.phase)) return false;
  if (value.phase === 'paused' && (!object(value.paused) || !['break', 'test', 'module-review'].includes(value.paused.phase)
    || !timestamp(value.paused.remaining) || value.paused.remaining === 0 || value.deadline !== 0)) return false;
  const modules = value.exam.modules;
  return nonnegative(value.module) && value.module < modules.length && nonnegative(value.question)
    && value.question < modules[value.module].questions.length && timestamp(value.deadline)
    && [value.responses, value.flags, value.crossed].every(rows => Array.isArray(rows) && rows.length === modules.length && rows.every(object));
}

function validStudy(study) {
  if (!object(study)) return false;
  if (study.goal !== undefined && (!nonnegative(study.goal) || study.goal < 1 || study.goal > 500)) return false;
  if (study.days !== undefined && (!object(study.days) || !Object.values(study.days).every(nonnegative))) return false;
  if (study.records !== undefined && (!object(study.records) || !Object.values(study.records).every(row =>
    object(row) && section(row.section) && typeof row.skill === 'string' && nonnegative(row.attempts) && timestamp(row.due)))) return false;
  if (study.targetedSession != null && (!Array.isArray(study.targetedSession.queue)
    || study.targetedSession.queue.length > 12 || !study.targetedSession.queue.every(item => object(item) && section(item.section) && question(item.question)))) return false;
  return [study.session, study.reviewSession, study.targetedSession].every(session => session == null || (
    object(session) && object(session.item) && section(session.item.section) && question(session.item.question)
    && Array.isArray(session.recent) && nonnegative(session.answered) && (!session.checked || Object.hasOwn(study.records ?? {}, session.item.key))));
}

function validSnapshot(value) {
  return object(value) && Array.isArray(value.exams) && value.exams.every(validExam) && validAttempt(value.attempt)
    && Array.isArray(value.history) && value.history.every(row => object(row) && validExam(row.exam) && timestamp(row.finished)
      && Array.isArray(row.responses) && row.responses.length === row.exam.modules.length && row.responses.every(object))
    && validStudy(value.study);
}

async function readPayload(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) {
    return { error: 'invalid_json', status: 400 };
  }
  const reader = request.body.getReader();
  const decode = new TextDecoder();
  let length = 0;
  let raw = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return { payload: JSON.parse(raw + decode.decode()) };
      length += value.byteLength;
      if (length > MAX_SNAPSHOT_BYTES) {
        await reader.cancel();
        return { error: 'payload_too_large', status: 413 };
      }
      raw += decode.decode(value, { stream: true });
    }
  } catch {
    return { error: 'invalid_json', status: 400 };
  } finally {
    reader.releaseLock();
  }
}

export async function handleProfile(request, db, userId) {
  if (request.method === 'GET') {
    const row = await db.prepare(
      'SELECT snapshot, revision FROM profile_snapshots WHERE user_id = ?'
    ).bind(userId).first();
    if (!row) return json({ snapshot: null, revision: 0 });
    try {
      return json({ snapshot: JSON.parse(row.snapshot), revision: row.revision });
    } catch {
      return json({ error: 'invalid_stored_snapshot' }, 500);
    }
  }

  if (request.method !== 'PUT') return json({ error: 'method_not_allowed' }, 405);

  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_SNAPSHOT_BYTES) return json({ error: 'payload_too_large' }, 413);

  const { payload, error, status } = await readPayload(request);
  if (error) return json({ error }, status);

  if (!payload || typeof payload !== 'object' || !validSnapshot(payload.snapshot) ||
      !Number.isSafeInteger(payload.revision) || payload.revision < 0) {
    return json({ error: 'invalid_profile' }, 400);
  }

  const serialized = JSON.stringify(payload.snapshot);
  if (new TextEncoder().encode(serialized).byteLength > MAX_SNAPSHOT_BYTES) return json({ error: 'payload_too_large' }, 413);

  const now = Date.now();
  const statement = payload.revision === 0
    ? db.prepare(`INSERT INTO profile_snapshots (user_id, snapshot, revision, updated_at) VALUES (?, ?, 1, ?)
        ON CONFLICT(user_id) DO NOTHING RETURNING revision`).bind(userId, serialized, now)
    : db.prepare(`UPDATE profile_snapshots SET snapshot = ?, revision = revision + 1, updated_at = ?
        WHERE user_id = ? AND revision = ? RETURNING revision`).bind(serialized, now, userId, payload.revision);
  const result = await statement.first();

  if (!result) return json({ error: 'conflict' }, 409);
  return json({ revision: result.revision });
}
