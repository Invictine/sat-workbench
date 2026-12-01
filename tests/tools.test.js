import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { validateExam } from '../data.js';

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
