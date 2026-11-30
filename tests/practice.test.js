import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLE_EXAM, parseImport, validateExam } from '../data.js';
import { MATH_QUESTIONS } from '../math-bank.js';
import { RW_QUESTIONS } from '../rw-bank.js';
import { SAT_FORMAT, dueItems, filterPool, importHistory, nextPracticeItem, practiceItem, questionPool, recordAnswer, skillStats, studyDay, studyState, timedExam } from '../practice.js';

const now = new Date(2026, 10, 30, 13).getTime();
const minute = 60_000;
const day = 24 * 60 * minute;
const example = practiceItem(EXAMPLE_EXAM.modules[2].questions[0], 'math');

test('timed sections contain two unique SAT-length modules with the requested topic mix', () => {
  for (const [section, questions] of [['rw', RW_QUESTIONS], ['math', MATH_QUESTIONS]]) {
    const format = SAT_FORMAT[section];
    const exam = timedExam(section, 2, questions, 'timed');
    assert.equal(validateExam(exam).modules.length, 2);
    for (const module of exam.modules) {
      assert.equal(module.questions.length, format.count);
      assert.equal(module.minutes, format.minutes);
      for (const [skill, count] of format.domains) assert.equal(module.questions.filter(question => question.skill === skill).length, count);
    }
    assert.equal(new Set(exam.modules.flatMap(module => module.questions.map(question => question.id))).size, 2 * format.count);
    assert.equal(timedExam(section, 1, questions, 'single').modules.length, 1);
  }
});

test('difficulty is retained through CSV import and older questions can be filtered as unrated', () => {
  const [imported] = parseImport('section,module,minutes,prompt,answer,skill,difficulty\nmath,1,10,What is x?,2,Algebra,Hard', 'questions.csv');
  const pool = questionPool([imported, EXAMPLE_EXAM]);
  assert.equal(filterPool(pool, { section: 'math', skill: 'Algebra', difficulty: 'hard' }).length, 1);
  assert.equal(filterPool(pool, { section: 'math', skill: 'Algebra', difficulty: 'unrated' }).length, 1);
  assert.throws(() => validateExam({ modules: [{ section: 'math', questions: [{ prompt: 'What is x?', answer: '2', difficulty: 'expert' }] }] }), /difficulty/);
});

test('missed questions take priority once due and successful reviews space out', () => {
  const study = studyState();
  const fresh = practiceItem(MATH_QUESTIONS[0], 'math');
  const items = [fresh, example];
  assert.equal(recordAnswer(study, example, '4', now), false);
  assert.equal(nextPracticeItem(items, study.records, [], false, now), fresh);
  assert.deepEqual(dueItems(items, study.records, now), []);
  const firstDue = now + 10 * minute;
  assert.equal(nextPracticeItem(items, study.records, [], false, firstDue), example);
  assert.equal(nextPracticeItem(items, study.records, [], true, firstDue), example);
  assert.equal(recordAnswer(study, example, '5', firstDue), true);
  const secondDue = firstDue + day;
  assert.equal(study.records[example.key].due, secondDue);
  recordAnswer(study, example, '5', firstDue + minute);
  assert.equal(study.records[example.key].due, secondDue);
  recordAnswer(study, example, '5', secondDue);
  assert.equal(study.records[example.key].due, secondDue + 3 * day);
  recordAnswer(study, example, '4', secondDue + 3 * day);
  assert.equal(study.records[example.key].due, secondDue + 3 * day + 10 * minute);
  assert.equal(study.days[studyDay(now)], 3);
  assert.equal(study.days[studyDay(secondDue)], 1);
  assert.deepEqual(skillStats(study.records, [example]).map(({ unique, accuracy, answers }) => [unique, accuracy, answers]), [[1, 0, 5]]);
});

test('existing results are recovered once and duplicate imported items share a review record', () => {
  const study = studyState();
  const old = { exam: EXAMPLE_EXAM, responses: [{}, {}, { 0: '4', 1: '' }, {}], finished: now };
  assert.equal(importHistory(study, [old]), true);
  assert.equal(importHistory(study, [old]), false);
  assert.equal(study.days[studyDay(now)], 1);
  const duplicate = practiceItem({ ...example.question, id: 'new', difficulty: 'hard' }, 'math');
  assert.equal(duplicate.key, example.key);
  assert.deepEqual(dueItems([duplicate], study.records, now + 10 * minute), [duplicate]);
});
