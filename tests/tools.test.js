import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { validateExam } from '../data.js';
import { pdfImport } from '../tools/pdf-import.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);

const fixture = [
  'section,module,minutes,prompt,answer,a,b,c,d,passage,explanation,skill,difficulty',
  'rw,1,10,Sample prompt 1,B,Alpha one,Beta two,Gamma three,Delta four,Sample passage 1,Because letter,Information and Ideas,easy',
  'rw,1,10,Sample prompt 2,Gamma three,Alpha one,Beta two,Gamma three,Delta four,,Because text,Craft and Structure,medium',
  'math,1,10,Sample prompt 3,2,First option,Second option,Third option,Fourth option,,Because index,Algebra,hard',
  'math,1,10,Sample prompt 4,1/2,,,,,Because numeric,Problem-Solving,',
  'rw,1,10,Sample prompt 5,Not a choice,Alpha one,Beta two,Gamma three,Delta four,,Malformed row,,',
  'rw,1,10,Sample prompt 1,C,Alpha one,Beta two,Gamma three,Delta four,,Duplicate prompt,,',
].join('\n');

test('convert maps letter, text, index and numeric answers, dedupes, and drops malformed rows', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sat-convert-'));
  try {
    const csvPath = path.join(dir, 'mixed.csv');
    const outDir = path.join(dir, 'out');
    await fs.writeFile(csvPath, `${fixture}\n`, 'utf8');
    const { stdout } = await run(process.execPath, [path.join(ROOT, 'tools', 'convert.mjs'), '--source', 'fixture', '--out', outDir, csvPath], { cwd: ROOT });
    assert.match(stdout, /Total in:\s+6/);
    assert.match(stdout, /Converted:\s+4/);
    assert.match(stdout, /Deduped:\s+1/);
    assert.match(stdout, /Dropped:\s+1/);

    const exam = JSON.parse(await fs.readFile(path.join(outDir, 'fixture.json'), 'utf8'));
    validateExam(exam);
    assert.equal(exam.modules.length, 2);
    const questions = Object.fromEntries(exam.modules.flatMap(module => module.questions).map(question => [question.prompt, question]));
    assert.equal(questions['Sample prompt 1'].answer, 'B');
    assert.equal(questions['Sample prompt 1'].passage, 'Sample passage 1');
    assert.equal(questions['Sample prompt 1'].difficulty, 'easy');
    assert.equal(questions['Sample prompt 2'].answer, 'C');
    assert.deepEqual(questions['Sample prompt 3'].choices, ['First option', 'Second option', 'Third option', 'Fourth option']);
    assert.equal(questions['Sample prompt 3'].answer, 'C');
    assert.deepEqual(questions['Sample prompt 4'].choices, []);
    assert.equal(questions['Sample prompt 4'].answer, '1/2');
    assert.equal(questions['Sample prompt 5'], undefined);
    assert.ok(!('passage' in questions['Sample prompt 2']));

    const csv = await fs.readFile(path.join(outDir, 'fixture.csv'), 'utf8');
    assert.equal(csv.split('\n')[0], 'section,module,minutes,prompt,answer,a,b,c,d,passage,explanation,skill,difficulty');
    assert.match(csv, /Sample prompt 4,1\/2,,,,,Because numeric/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('PDF candidates require separately keyed source and module answers and emit validated imports', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sat-pdf-import-'));
  try {
    const candidates = path.join(dir, 'practice.candidates.json');
    const key = path.join(dir, 'keys.csv');
    const out = path.join(dir, 'out');
    await fs.writeFile(candidates, JSON.stringify({ source: 'practice.pdf', candidates: [
      { number: 1, prompt: 'Which value is correct?', choices: ['one', 'two', 'three', 'four'], passage: '', confidence: 'medium' },
      { number: 2, prompt: 'What is the value of x?', choices: [], confidence: 'low' },
    ] }));
    await fs.writeFile(key, 'source,module,number,answer\npractice.pdf,Math-A,1,B\npractice.pdf,Math-A,2,3/4\n');
    const result = await pdfImport({ section: 'math', module: 'Math-A', files: [candidates, key], key: '', out, source: 'fixture', title: 'Fixture' });
    validateExam(result.exam);
    assert.equal(result.exam.modules[0].questions[0].answer, 'B');
    assert.equal(result.exam.modules[0].questions[1].answer, '3/4');
    assert.ok((await fs.readFile(result.csvPath, 'utf8')).includes('What is the value of x?,3/4'));
    const explicitKeyResult = await pdfImport({ section: 'math', module: 'Math-A', files: [candidates], key, out, source: 'explicit-key' });
    validateExam(explicitKeyResult.exam);
    assert.equal(explicitKeyResult.exam.modules[0].questions.length, 2);
    await assert.rejects(pdfImport({ section: 'math', module: 'Other', files: [candidates, key], out, source: 'bad' }), /no explicit answer key/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('PDF import rejects malformed candidate numbers before matching keys', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sat-pdf-candidate-'));
  try {
    const candidates = path.join(dir, 'candidates.json');
    const key = path.join(dir, 'keys.csv');
    await fs.writeFile(candidates, JSON.stringify({ source: 's.pdf', candidates: [{ number: '1.5', prompt: 'Select a result?', choices: ['a', 'b', 'c', 'd'] }] }));
    await fs.writeFile(key, 'source,module,number,answer\ns.pdf,1,1,A\n');
    await assert.rejects(pdfImport({ section: 'rw', module: '1', files: [candidates, key], out: dir }), /positive integer/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('PDF import rejects duplicate explicit keys and bad answer schemas', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sat-pdf-key-'));
  try {
    const candidates = path.join(dir, 'candidates.json');
    const key = path.join(dir, 'keys.csv');
    await fs.writeFile(candidates, JSON.stringify({ source: 's.pdf', candidates: [{ number: 1, prompt: 'Select a result?', choices: ['a', 'b', 'c', 'd'] }] }));
    await fs.writeFile(key, 'source,module,number,answer\ns.pdf,1,1,A\ns.pdf,1,1,B\n');
    await assert.rejects(pdfImport({ section: 'rw', module: '1', files: [candidates, key], out: dir }), /duplicate answer key/);
    await fs.writeFile(key, 'source,module,number,answer\ns.pdf,1,1,Z\n');
    await assert.rejects(pdfImport({ section: 'rw', module: '1', files: [candidates, key], out: dir }), /does not match any choice/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
