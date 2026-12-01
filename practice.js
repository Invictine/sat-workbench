import { DIFFICULTIES, gradeAnswer } from './data.js';
import { gradeSatResponse } from './numeric-response.js';

export const SAT_FORMAT = {
  rw: {
    name: 'Reading and Writing', count: 27, minutes: 32,
    domains: [['Information and Ideas', 7], ['Craft and Structure', 7], ['Expression of Ideas', 6], ['Standard English Conventions', 7]],
  },
  math: {
    name: 'Math', count: 22, minutes: 35,
    domains: [['Algebra', 7], ['Advanced Math', 7], ['Problem-Solving and Data Analysis', 4], ['Geometry and Trigonometry', 4]],
  },
};
export const MAX_CUSTOM_QUESTIONS = 98;

const DAY = 86_400_000;
const REVIEW_DELAYS = [DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 60 * DAY];
const RETRY_DELAY = 10 * 60_000;
const LEGACY_DOMAINS = new Map([
  ['command of evidence', 'Information and Ideas'], ['central ideas and details', 'Information and Ideas'],
  ['inferences', 'Information and Ideas'], ['words in context', 'Craft and Structure'],
  ['text structure and purpose', 'Craft and Structure'], ['cross-text connections', 'Craft and Structure'],
  ['transitions', 'Expression of Ideas'], ['rhetorical synthesis', 'Expression of Ideas'],
  ['boundaries', 'Standard English Conventions'], ['form, structure, and sense', 'Standard English Conventions'],
]);

export function studyDay(time = Date.now()) {
  const date = new Date(time);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}

export function studyWeek(days, time = Date.now()) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(time);
    date.setDate(date.getDate() - 6 + index);
    return { label: date.toLocaleDateString(undefined, { weekday: 'short' }), count: days[studyDay(date)] ?? 0 };
  });
}

function skillFor(question, section) {
  const raw = question.skill?.trim() || 'Uncategorized';
  const lower = raw.toLowerCase();
  return SAT_FORMAT[section].domains.find(([name]) => name.toLowerCase() === lower)?.[0]
    ?? (section === 'rw' ? LEGACY_DOMAINS.get(lower) : undefined) ?? raw;
}

export function practiceItem(question, section) {
  const identity = [section, question.passage || '', question.prompt, question.choices, question.answer, question.image || ''];
  const rich = question.rich;
  if (rich?.passage || rich?.prompt || rich?.choices) identity.push(rich.passage ?? '', rich.prompt ?? '', rich.choices ?? []);
  const content = JSON.stringify(identity);
  // Content identity keeps review history stable across duplicate imports and metadata edits.
  let low = 0x811c9dc5;
  let high = 0x9e3779b9;
  for (let i = 0; i < content.length; i++) {
    const code = content.charCodeAt(i);
    low = Math.imul(low ^ code, 0x01000193);
    high = Math.imul(high ^ code, 0x85ebca6b);
  }
  return { key: `${low >>> 0}-${high >>> 0}`, question, section, skill: skillFor(question, section) };
}

export function questionPool(exams) {
  const items = new Map();
  for (const exam of exams) {
    for (const module of exam.modules) {
      for (const question of module.questions) {
        const item = practiceItem(question, module.section);
        if (!items.has(item.key)) items.set(item.key, item);
      }
    }
  }
  return [...items.values()];
}

export function studyState(saved = {}) {
  return { goal: 15, days: {}, records: {}, historyImported: false, filters: {}, session: null, reviewSession: null, ...saved };
}

export function recordAnswer(study, item, response, now = Date.now(), graded) {
  if (!String(response ?? '').trim()) return;
  const { key, question, section, skill } = item;
  const correct = graded ?? gradeAnswer(question, response);
  const previous = study.records[key];
  let level = previous?.level ?? 0;
  let due = previous?.due ?? 0;
  if (!correct) {
    level = 0;
    due = now + RETRY_DELAY;
  } else if (!previous || now >= due) {
    due = now + REVIEW_DELAYS[level];
    level = Math.min(level + 1, REVIEW_DELAYS.length - 1);
  }
  study.records[key] = {
    section, skill, attempts: (previous?.attempts ?? 0) + 1, correct: (previous?.correct ?? 0) + Number(correct),
    firstCorrect: previous?.firstCorrect ?? correct, lastAt: now, wrong: !correct, missed: Boolean(previous?.missed || !correct), level, due,
  };
  const day = studyDay(now);
  study.days[day] = (study.days[day] ?? 0) + 1;
  return correct;
}

export function recordModule(study, module, responses, time, grader) {
  module.questions.forEach((question, index) => {
    const response = responses[index];
    if (String(response ?? '').trim()) recordAnswer(study, practiceItem(question, module.section), response, time, grader?.(question, response));
  });
}

export function importHistory(study, history) {
  if (study.historyImported) return false;
  [...history].sort((a, b) => a.finished - b.finished).forEach(result => {
    const sat = ['sat', 'timed'].includes(result.exam.mode);
    result.exam.modules.forEach((module, index) => recordModule(study, module, result.responses[index], result.finished,
      (question, response) => sat && !question.choices.length ? gradeSatResponse(question.answer, response) : gradeAnswer(question, response)));
  });
  study.historyImported = true;
  return true;
}

export function topicKey(section, skill) {
  return JSON.stringify([section, skill]);
}

export function normalizeFilters(filters = {}) {
  const { section: requestedSection, difficulty, difficulties: requestedDifficulties, topics: requestedTopics, skill } = filters ?? {};
  const section = Object.hasOwn(SAT_FORMAT, requestedSection) ? requestedSection : '';
  const topics = Array.isArray(requestedTopics) ? [...new Set(requestedTopics)] : skill ? [topicKey(section || '*', skill)] : [];
  const requested = Array.isArray(requestedDifficulties) ? requestedDifficulties : [difficulty];
  const difficulties = [...DIFFICULTIES, 'unrated'].filter(level => requested.includes(level));
  return { section, topics, difficulties };
}

export function filterPool(items, filters = {}) {
  const { section, topics, difficulties } = normalizeFilters(filters);
  const selected = new Set(topics);
  const hasTopicFilter = topics.some(key => typeof key === 'string' && (!section || key.startsWith(`["${section}",`) || key.startsWith('["*",')));
  return items.filter(item => {
    if (section && item.section !== section) return false;
    if (hasTopicFilter && !selected.has(topicKey(item.section, item.skill))
      && !selected.has(topicKey('*', item.skill))) return false;
    return !difficulties.length || difficulties.includes(item.question.difficulty || 'unrated');
  });
}

export function dueItems(items, records, now = Date.now()) {
  return items.filter(item => records[item.key]?.missed && records[item.key].due <= now)
    .sort((a, b) => Number(records[b.key].wrong) - Number(records[a.key].wrong) || records[a.key].due - records[b.key].due);
}

export function nextPracticeItem(items, records, recent = [], reviewOnly = false, now = Date.now()) {
  const due = dueItems(items, records, now);
  if (reviewOnly) return due[0];
  const awayFromRecent = items.filter(item => !recent.includes(item.key));
  const keepVariety = awayFromRecent.length ? awayFromRecent : items.filter(item => item.key !== recent.at(-1));
  const available = keepVariety.length ? keepVariety : items;
  const fresh = available.filter(item => !records[item.key]);
  return due.find(item => available.includes(item))
    ?? fresh[Math.floor(Math.random() * fresh.length)]
    ?? [...available].sort((a, b) => records[a.key].lastAt - records[b.key].lastAt)[0];
}

export function skillStats(records, items) {
  const current = new Map(items.map(item => [item.key, item]));
  const groups = new Map();
  function group(section, skill) {
    const key = JSON.stringify([section, skill]);
    if (!groups.has(key)) groups.set(key, { section, skill, unique: 0, firstRight: 0, answers: 0 });
    return groups.get(key);
  }
  items.forEach(({ section, skill }) => group(section, skill));
  for (const [key, record] of Object.entries(records)) {
    const { section, skill } = current.get(key) ?? record;
    const row = group(section, skill);
    row.unique++;
    row.firstRight += Number(record.firstCorrect);
    row.answers += record.attempts;
  }
  return [...groups.values()].map(row => ({ ...row, accuracy: row.unique ? Math.round(100 * row.firstRight / row.unique) : null }))
    .sort((a, b) => a.skill.localeCompare(b.skill));
}

function shuffled(input) {
  const items = [...input];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function customExam(items, count, id) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_CUSTOM_QUESTIONS || count > items.length) return null;
  const available = shuffled(items);
  const sections = Object.keys(SAT_FORMAT);
  // Make room for both sections when the filters and requested length allow it.
  const selected = count >= sections.length
    ? sections.flatMap(section => available.find(item => item.section === section) ?? [])
    : [];
  const included = new Set(selected.map(item => item.key));
  selected.push(...available.filter(item => !included.has(item.key)).slice(0, count - selected.length));
  let questionNumber = 0;
  const modules = sections.flatMap(section => {
    const questions = selected.filter(item => item.section === section)
      .map(item => ({ ...item.question, id: `${id}-q-${++questionNumber}` }));
    if (!questions.length) return [];
    const format = SAT_FORMAT[section];
    return { section, questions, minutes: Math.ceil(format.minutes * questions.length / format.count) };
  });
  return { id, title: 'Custom SAT practice test', breakMinutes: 0, modules };
}

export function timedExam(section, moduleCount, questions, id) {
  const format = SAT_FORMAT[section];
  if (!format || ![1, 2].includes(moduleCount) || questions.length < format.count * moduleCount) return null;
  const available = shuffled(questions);
  const modules = Array.from({ length: moduleCount }, () => {
    const selected = [];
    for (const [skill, quota] of format.domains) {
      const matching = available.filter(question => question.skill === skill).slice(0, quota);
      selected.push(...matching);
      for (const question of matching) available.splice(available.indexOf(question), 1);
    }
    selected.push(...available.splice(0, format.count - selected.length));
    const ordered = shuffled(selected).sort((a, b) => {
      if (section === 'rw') return format.domains.findIndex(([skill]) => skill === a.skill) - format.domains.findIndex(([skill]) => skill === b.skill);
      return DIFFICULTIES.indexOf(a.difficulty) - DIFFICULTIES.indexOf(b.difficulty);
    });
    return { section, minutes: format.minutes, questions: ordered };
  });
  return { id, title: `Timed ${format.name} ${moduleCount === 1 ? 'module' : 'section'}`, breakMinutes: 0, modules };
}
