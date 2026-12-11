import { gradeAnswer } from './data.js';
import { gradeSatResponse } from './numeric-response.js';
import { SAT_FORMAT, practiceItem, topicKey } from './practice.js';

const SAT_SECTIONS = ['rw', 'math'];
const levels = ['easy', 'medium', 'hard'];
const difficultyTargets = { introductory: 0, standard: 1, advanced: 2 };
const difficultyWeights = [1, 1.25, 1.5];

export function practiceSettings(values = {}) {
  const timeMultiplier = Number(values.timeMultiplier);
  return {
    timeMultiplier: [1, 1.5, 2].includes(timeMultiplier) ? timeMultiplier : 1,
    breaks: ['standard', 'extended', 'extra'].includes(values.breaks) ? values.breaks : 'standard',
    readAloud: values.readAloud === true,
  };
}

function shuffled(items, seed) {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const next = Math.floor(state / 2 ** 32 * (index + 1));
    [copy[index], copy[next]] = [copy[next], copy[index]];
  }
  return copy;
}

function makeModule(section, bank, seed, route, exclude = [], multiplier = 1) {
  const format = SAT_FORMAT[section];
  const excluded = new Set(exclude);
  const candidates = shuffled(bank.filter(question => !excluded.has(question.id)), seed);
  const wanted = route === 'introductory' ? [0, 0, 0, 1, 1, 1, 2]
    : route === 'advanced' ? [2, 2, 2, 1, 1, 1, 0] : [1, 0, 2, 1, 0, 2, 1];
  const numericByDomain = [2, 2, 1, 1];
  const used = new Set();
  const questions = format.domains.flatMap(([domain, quota], domainIndex) => {
    const domainQuestions = candidates.filter(item => item.skill === domain);
    const count = section === 'math' ? numericByDomain[domainIndex] : 0;
    return Array.from({ length: quota }, (_, index) => {
      const target = wanted[(index + (index < 2 ? 0 : domainIndex)) % wanted.length];
      const available = domainQuestions.filter(item => !used.has(item.id));
      const wantsNumeric = index < count;
      const matching = available.filter(item => (item.choices.length === 0) === wantsNumeric);
      const pool = matching.length ? matching : available.length ? available : candidates.filter(item => !used.has(item.id));
      const item = pool.sort((a, b) => Math.abs(level(a) - target) - Math.abs(level(b) - target))[0];
      if (item) used.add(item.id);
      return item;
    }).filter(Boolean);
  });
  if (questions.length !== format.count) return null;
  if (section === 'math') questions.sort((a, b) => level(a) - level(b));
  else {
    // Preserve domain order while mixing difficulty inside each group.
    const domainOrder = format.domains.map(([domain]) => domain);
    questions.sort((a, b) => domainOrder.indexOf(a.skill) - domainOrder.indexOf(b.skill) || level(a) - level(b));
  }
  const pretest = shuffled(questions, `${seed}:pretest`).slice(0, 2).map(question => question.id);
  return { section, minutes: format.minutes * multiplier, questions, pretest, route };
}

const level = question => Math.max(0, levels.indexOf(question.difficulty));

export function makeSatExam(bank, id, settings, sections = SAT_SECTIONS) {
  const accommodations = practiceSettings(settings);
  const modules = [];
  for (const section of sections) {
    const first = makeModule(section, bank[section], `${id}:${section}:1`, 'standard', [], accommodations.timeMultiplier);
    if (!first) return null;
    const second = makeModule(section, bank[section], `${id}:${section}:2`, 'standard', first.questions.map(q => q.id), accommodations.timeMultiplier);
    if (!second) return null;
    modules.push(first, second);
  }
  return {
    id, mode: 'sat', accommodations, modules,
    title: sections.length === 2 ? 'Full-length SAT practice' : `Adaptive ${SAT_FORMAT[sections[0]].name} practice`,
    breakMinutes: accommodations.breaks === 'extended' ? 20 : 10,
  };
}

export function gradeExamQuestion(exam, question, response) {
  if (['sat', 'timed', 'preview'].includes(exam.mode) && !question.choices.length) return gradeSatResponse(question.answer, response);
  return gradeAnswer(question, response);
}

export function routeSatModule(exam, moduleIndex, responses, bank) {
  if (exam.mode !== 'sat' || moduleIndex % 2 !== 0) return;
  const first = exam.modules[moduleIndex];
  const scored = first.questions.map((question, index) => ({ question, response: responses[index] }))
    .filter(({ question }) => !first.pretest.includes(question.id));
  const correct = scored.filter(({ question, response }) => gradeExamQuestion(exam, question, response)).length;
  const route = correct >= Math.ceil(scored.length * 0.65) ? 'advanced' : 'introductory';
  const section = first.section;
  const next = makeModule(section, bank[section], `${exam.id}:${section}:2`, route,
    first.questions.map(question => question.id), practiceSettings(exam.accommodations).timeMultiplier);
  if (next) exam.modules[moduleIndex + 1] = next;
}

export function breakAfter(exam, index) {
  const current = exam.modules[index];
  const next = exam.modules[index + 1];
  if (!next) return 0;
  if (current.section === 'rw' && next.section === 'math') return exam.breakMinutes;
  return exam.mode === 'sat' && exam.accommodations?.breaks === 'extra' ? 5 : 0;
}

export function remainingBreakDeadline(minutes, finishedAt, now = Date.now()) {
  const deadline = finishedAt + minutes * 60_000;
  return minutes > 0 && deadline > now ? deadline : 0;
}

export function timedOut(attempt, now = Date.now()) {
  return attempt.deadline > 0 && now >= attempt.deadline;
}

export function pauseAttempt(attempt, now = Date.now()) {
  if (attempt.exam.mode !== 'sat' || !attempt.deadline || timedOut(attempt, now) || !['test', 'module-review', 'break'].includes(attempt.phase)) return false;
  attempt.paused = { phase: attempt.phase, remaining: attempt.deadline - now };
  attempt.phase = 'paused';
  attempt.deadline = 0;
  return true;
}

export function continueAttempt(attempt, now = Date.now()) {
  if (attempt.phase !== 'paused' || !attempt.paused) return false;
  attempt.phase = attempt.paused.phase;
  attempt.deadline = now + attempt.paused.remaining;
  delete attempt.paused;
  return true;
}

export function getSatReport(exam, responses) {
  const rows = exam.modules.flatMap((module, moduleIndex) => module.questions.map((question, questionIndex) => {
    const entered = String(responses[moduleIndex]?.[questionIndex] ?? '');
    const response = entered.trim() ? entered : '';
    return {
      module, moduleIndex, questionIndex, question, response,
      scored: !module.pretest?.includes(question.id),
      correct: gradeExamQuestion(exam, question, response),
    };
  }));
  const sections = SAT_SECTIONS.filter(section => rows.some(row => row.module.section === section)).map(section => {
    const items = rows.filter(row => row.module.section === section);
    const scored = items.filter(row => row.scored);
    const domains = new Map();
    for (const row of scored) {
      const skill = row.question.skill || 'Uncategorized';
      const domain = domains.get(skill) ?? { section, skill, correct: 0, count: 0 };
      domain.count++;
      domain.correct += Number(row.correct);
      domains.set(skill, domain);
    }
    let estimate = null;
    if (exam.mode === 'sat') {
      const weight = row => difficultyWeights[level(row.question)];
      const available = scored.reduce((sum, row) => sum + weight(row), 0);
      const earned = scored.filter(row => row.correct).reduce((sum, row) => sum + weight(row), 0);
      const fraction = available ? earned / available : 0;
      const route = exam.modules.filter(module => module.section === section).at(-1)?.route;
      const adjustment = ((difficultyTargets[route] ?? 1) - 1) * 55 * 4 * fraction * (1 - fraction);
      estimate = Math.max(200, Math.min(800, Math.round((200 + 600 * fraction + adjustment) / 10) * 10));
    }
    return { section, estimate, correct: items.filter(row => row.correct).length, count: items.length, domains: [...domains.values()] };
  });
  const total = exam.mode === 'sat' && sections.length === 2 ? sections.reduce((sum, section) => sum + section.estimate, 0) : null;
  return { rows, sections, total };
}

export function followupQuestions(report, pool, limit = 12) {
  const used = new Set(report.rows.map(row => practiceItem(row.question, row.module.section).key));
  const weak = report.sections.flatMap(section => section.domains)
    .filter(domain => domain.correct < domain.count)
    .sort((a, b) => a.correct / a.count - b.correct / b.count)
    .slice(0, 4);
  return weak.flatMap(({ section, skill }) => pool.filter(item => !used.has(item.key) && topicKey(item.section, item.skill) === topicKey(section, skill))
    .slice(0, Math.ceil(limit / weak.length))).slice(0, limit);
}
