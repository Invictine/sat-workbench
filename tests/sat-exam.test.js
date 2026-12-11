import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATH_QUESTIONS } from '../math-bank.js';
import { MATH_EXPANSION } from '../math-expansion.js';
import { RW_QUESTIONS } from '../rw-bank.js';
import { RW_EXPANSION } from '../rw-expansion.js';
import { SAT_FORMAT, questionPool } from '../practice.js';
import { practiceShortcut, toggleEliminated } from '../practice-controls.js';
import { breakAfter, continueAttempt, followupQuestions, getSatReport, makeSatExam, pauseAttempt, remainingBreakDeadline, routeSatModule, timedOut } from '../sat-exam.js';

test('a delayed timeout consumes elapsed break time without starting the next module', () => {
  const finished = 100_000;
  assert.equal(remainingBreakDeadline(10, finished, finished + 120_000), 700_000);
  assert.equal(remainingBreakDeadline(10, finished, finished + 600_000), 0);
  assert.equal(remainingBreakDeadline(10, finished, finished + 700_000), 0);
  assert.equal(remainingBreakDeadline(0, finished, finished), 0);
});

const bank = { rw: [...RW_QUESTIONS, ...RW_EXPANSION], math: [...MATH_QUESTIONS, ...MATH_EXPANSION] };
const pool = questionPool([{ modules: Object.entries(bank).map(([section, questions]) => ({ section, questions })) }]);

function key(module) {
  return Object.fromEntries(module.questions.map((question, index) => [index, question.answer.split(',')[0]]));
}

test('full SAT forms maintain timing, content mix, repeatable branching, and unique items', () => {
  for (const seed of ['practice', 'mock-day', 'another']) {
    const advanced = makeSatExam(bank, seed);
    const introductory = makeSatExam(bank, seed);
    assert.deepEqual(advanced.modules.map(module => module.minutes), [32, 32, 35, 35]);
    assert.deepEqual(advanced.modules.map(module => module.questions.length), [27, 27, 22, 22]);
    assert.equal(breakAfter(advanced, 1), 10);
    for (const index of [0, 2]) {
      routeSatModule(advanced, index, key(advanced.modules[index]), bank);
      routeSatModule(introductory, index, {}, bank);
      const high = advanced.modules[index + 1];
      const low = introductory.modules[index + 1];
      assert.equal(high.route, 'advanced');
      assert.equal(low.route, 'introductory');
      assert.ok(high.questions.filter(question => question.difficulty === 'hard').length > low.questions.filter(question => question.difficulty === 'hard').length);
      const formQuestions = [...advanced.modules[index].questions, ...high.questions];
      assert.equal(new Set(formQuestions.map(question => question.id)).size, formQuestions.length);
      for (const module of [advanced.modules[index], high, low]) {
        assert.equal(module.pretest.length, 2);
        for (const [domain, count] of SAT_FORMAT[module.section].domains) {
          assert.equal(module.questions.filter(question => question.skill === domain).length, count);
        }
        if (module.section === 'math') assert.equal(module.questions.filter(question => !question.choices.length).length, 6);
      }
    }
  }
});

test('pause state survives serialization and preserves the exact remaining time', () => {
  const exam = makeSatExam(bank, 'accommodated', { timeMultiplier: 1.5, breaks: 'extra', readAloud: true });
  assert.deepEqual(exam.modules.map(module => module.minutes), [48, 48, 52.5, 52.5]);
  assert.deepEqual(exam.modules.map((_, index) => breakAfter(exam, index)), [5, 10, 5, 0]);
  const attempt = { exam, phase: 'module-review', deadline: 11_000 };
  assert.equal(pauseAttempt(attempt, 10_000), true);
  assert.equal(timedOut(attempt, 99_000), false);
  const saved = JSON.parse(JSON.stringify(attempt));
  assert.equal(continueAttempt(saved, 99_000), true);
  assert.equal(saved.phase, 'module-review');
  assert.equal(saved.deadline, 100_000);
  assert.equal(timedOut(saved, 100_000), true);
  assert.equal(pauseAttempt(saved, 100_000), false);
});

test('SAT estimates ignore pretest items, and follow-up targets unused questions', () => {
  const exam = makeSatExam(bank, 'scoring');
  const responses = exam.modules.map(() => ({}));
  assert.equal(getSatReport(exam, responses).total, 400);
  const perfect = exam.modules.map(key);
  const report = getSatReport(exam, perfect);
  assert.equal(report.total, 1600);
  assert.equal(report.rows.filter(row => !row.scored).length, 8);
  for (const row of report.rows.filter(row => !row.scored)) delete perfect[row.moduleIndex][row.questionIndex];
  assert.equal(getSatReport(exam, perfect).total, 1600);
  assert.equal(followupQuestions(report, pool).length, 0);
  const followup = followupQuestions(getSatReport(exam, responses), pool);
  assert.ok(followup.length > 0 && followup.length <= 12);
  assert.ok(followup.every(item => !report.rows.some(row => row.question.id === item.question.id)));
});

test('answer selection and elimination use distinct shortcuts and reversible state', () => {
  assert.deepEqual(practiceShortcut({ code: 'Digit2', ctrlKey: true, altKey: true, shiftKey: false }), { action: 'cross', letter: 'B' });
  assert.deepEqual(practiceShortcut({ code: 'Digit2', ctrlKey: true, altKey: false, shiftKey: true }), { action: 'choose', letter: 'B' });
  assert.equal(practiceShortcut({ code: 'Digit2', ctrlKey: false }), undefined);
  const crossed = {};
  assert.equal(toggleEliminated(crossed, 'B'), true);
  assert.deepEqual(crossed, { B: true });
  assert.equal(toggleEliminated(crossed, 'B'), false);
  assert.deepEqual(crossed, {});
});
