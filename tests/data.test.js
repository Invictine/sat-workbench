import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLE_EXAM, gradeAnswer, parseImport, templateCsv, validateExam } from '../data.js';

test('example exam has four timed modules and twelve questions', () => {
  assert.equal(EXAMPLE_EXAM.modules.length, 4);
  assert.equal(EXAMPLE_EXAM.modules.reduce((n, m) => n + m.questions.length, 0), 12);
  assert.ok(EXAMPLE_EXAM.modules.every(m => m.minutes === 3 && m.questions.length === 3));
});

test('CSV template parses and CSV quoting preserves commas and line breaks', () => {
  const [exam] = parseImport(templateCsv, 'template.csv');
  assert.equal(exam.modules.length, 2);
  const csv = 'section,module,minutes,passage,prompt,a,b,c,d,answer\nrw,1,5,"Line one,\nline two","Pick one",A,B,C,D,B';
  const [quoted] = parseImport(csv, 'questions.csv');
  assert.equal(quoted.modules[0].questions[0].passage, 'Line one,\nline two');
});

test('JSON object and flat-question imports normalize', () => {
  const raw = { title: 'Tiny', breakMinutes: 1, questions: [
    { section: 'math', module: 1, minutes: 3, prompt: '2+2?', answer: '4', choices: [] },
  ] };
  assert.equal(parseImport(JSON.stringify(raw), 'tiny.json')[0].modules[0].section, 'math');
  assert.equal(validateExam({ title: 'M', modules: [{ section: 'rw', minutes: 1, questions: [{ prompt: 'Q', choices: ['a','b','c','d'], answer: 'c' }] }] }).modules[0].questions[0].answer, 'C');
});

test('validation points to invalid fields and rejects unsafe image schemes', () => {
  assert.throws(() => validateExam({ modules: [{ section: 'rw', minutes: 0, questions: [] }] }), /modules\[0\]\.questions/);
  assert.throws(() => validateExam({ modules: [{ section: 'math', minutes: 1, questions: [{ prompt: 'Q', answer: '2', choices: [], image: 'javascript:alert(1)' }] }] }), /image/);
});

test('allows zero-minute breaks and short positive modules within builder limits', () => {
  const exam = validateExam({ breakMinutes: 0, modules: [{ section: 'math', minutes: 1 / 60, questions: [{ prompt: 'Q', answer: '1', choices: [] }] }] });
  assert.equal(exam.breakMinutes, 0);
  assert.equal(exam.modules[0].minutes, 1 / 60);
  assert.throws(() => validateExam({ breakMinutes: 61, modules: [{ section: 'rw', minutes: 1, questions: [{ prompt: 'Q', answer: 'A', choices: ['a','b','c','d'] }] }] }), /breakMinutes/);
  assert.throws(() => validateExam({ modules: [{ section: 'rw', minutes: 181, questions: [{ prompt: 'Q', answer: 'A', choices: ['a','b','c','d'] }] }] }), /minutes/);
});

test('rejects impossible numeric answers and orders CSV sections and numeric modules', () => {
  assert.throws(() => validateExam({ modules: [{ section: 'math', minutes: 1, questions: [{ prompt: 'Q', answer: '1/0', choices: [] }] }] }), /nonzero denominator/);
  const csv = 'section,module,minutes,prompt,a,b,c,d,answer\nmath,2,1,Math 2,,,,,4\nrw,2,1,Reading 2,a,b,c,d,A\nmath,1,1,Math 1,,,,,3';
  const [exam] = parseImport(csv, 'ordered.csv');
  assert.deepEqual(exam.modules.map(m => `${m.section}:${m.questions[0].prompt}`), ['rw:Reading 2', 'math:Math 1', 'math:Math 2']);
});

test('grades letters and equivalent numeric fractions without accepting blanks', () => {
  assert.equal(gradeAnswer({ answer: 'B', choices: ['a','b','c','d'] }, 'b'), true);
  assert.equal(gradeAnswer({ answer: '0.5,1/2', choices: [] }, '1/2'), true);
  assert.equal(gradeAnswer({ answer: '0.5', choices: [] }, '1/2'), true);
  assert.equal(gradeAnswer({ answer: '0.5', choices: [] }, '.5'), true);
  assert.equal(gradeAnswer({ answer: '4', choices: [] }, ''), false);
});
