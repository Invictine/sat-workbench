#!/usr/bin/env node
// Join reviewed PDF candidates with a separately prepared, explicitly keyed CSV.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDelimited } from './lib/delimited.mjs';
import { normalizeRecord } from './lib/question-normalizer.mjs';
import { validateExam } from '../data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUT = path.join(ROOT, 'resources', 'imports');
const fail = message => { throw new Error(message); };
const clean = value => String(value ?? '').trim();

function parseKeyCsv(text) {
  const rows = parseDelimited(text);
  if (!rows.length) fail('answer-key file is empty');
  const headers = rows[0].map(value => clean(value).toLowerCase().replace(/[ -]+/g, '_'));
  for (const required of ['source', 'module', 'number', 'answer']) {
    if (!headers.includes(required)) fail(`answer-key CSV requires a ${required} column`);
  }
  const keys = new Map();
  for (const [index, cells] of rows.slice(1).entries()) {
    const row = Object.fromEntries(headers.map((header, i) => [header, clean(cells[i])]));
    if (!row.source && !row.module && !row.number && !row.answer) continue;
    if (!row.source || !row.module || !/^\d+$/.test(row.number) || !row.answer) fail(`answer-key row ${index + 2}: source, module, positive number, and answer are required`);
    if (Number(row.number) < 1) fail(`answer-key row ${index + 2}: number must be positive`);
    const key = `${row.source}\u0000${row.module}\u0000${Number(row.number)}`;
    if (keys.has(key)) fail(`duplicate answer key for ${row.source}, module ${row.module}, question ${row.number}`);
    keys.set(key, row);
  }
  return keys;
}

async function pdfImport(options) {
  if (!['rw', 'math'].includes(options.section)) fail('--section must be rw or math');
  if (!options.files.length) fail('provide one or more reviewed .candidates.json files');
  if (!options.key && options.files.length < 2) fail('provide an answer-key CSV (last positional file or --key FILE)');
  const keyFile = options.key || options.files.at(-1);
  const candidateFiles = options.files.filter(file => path.resolve(file) !== path.resolve(keyFile));
  if (!candidateFiles.length) fail('no candidate JSON files provided');
  const keys = parseKeyCsv(await fs.readFile(keyFile, 'utf8'));
  const modules = new Map();
  const usedKeys = new Set();
  for (const file of candidateFiles) {
    const data = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
    if (!Array.isArray(data.candidates)) fail(`${file}: expected candidates array`);
    const source = clean(data.source);
    const module = clean(data.module || options.module);
    if (!source) fail(`${file}: missing source; set it to the exact source value in the key CSV`);
    if (!module) fail(`${file}: missing module; supply --module or add a module field`);
    const questions = [];
    for (const candidate of data.candidates) {
      const number = Number(candidate.number);
      if (!Number.isSafeInteger(number) || number < 1) fail(`${file}: candidate question number must be a positive integer`);
      if (!clean(candidate.prompt)) fail(`${source}, module ${module}, question ${number}: missing prompt`);
      if (candidate.choices != null && !Array.isArray(candidate.choices)) fail(`${source}, module ${module}, question ${number}: choices must be an array`);
      const key = `${source}\u0000${module}\u0000${number}`;
      const answer = keys.get(key);
      if (!answer) fail(`${source}, module ${module}, question ${number}: no explicit answer key`);
      if (usedKeys.has(key)) fail(`candidate key matched more than once: ${source}, module ${module}, question ${number}`);
      usedKeys.add(key);
      const record = { ...candidate, answer: answer.answer, section: options.section };
      const normalized = normalizeRecord(record, { section: options.section });
      if (normalized.error) fail(`${source}, module ${module}, question ${number}: ${normalized.error}`);
      questions.push(normalized.question);
    }
    if (questions.length) {
      const moduleKey = `${options.section}:${module}`;
      if (modules.has(moduleKey)) modules.get(moduleKey).questions.push(...questions);
      else modules.set(moduleKey, { section: options.section, minutes: Number(options.minutes) || (options.section === 'rw' ? 32 : 35), questions });
    }
  }
  const unmatched = [...keys.keys()].filter(key => !usedKeys.has(key));
  if (unmatched.length) fail(`${unmatched.length} answer key row(s) did not match candidates; first: ${unmatched[0].split('\u0000').join(' / ')}`);
  const exam = validateExam({ title: options.title || 'PDF imported SAT practice', breakMinutes: 10, modules: [...modules.values()] });
  const out = path.resolve(options.out);
  await fs.mkdir(out, { recursive: true });
  const base = (options.source || 'pdf-import').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'pdf-import';
  const jsonPath = path.join(out, `${base}.json`);
  const csvPath = path.join(out, `${base}.csv`);
  await fs.writeFile(jsonPath, `${JSON.stringify(exam, null, 2)}\n`, 'utf8');
  const columns = ['section', 'module', 'minutes', 'prompt', 'answer', 'a', 'b', 'c', 'd', 'passage', 'explanation', 'skill', 'difficulty'];
  const csvCell = value => { const text = String(value ?? ''); return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
  const lines = [columns.join(',')];
  exam.modules.forEach((item, index) => item.questions.forEach(q => lines.push([
    item.section, index + 1, item.minutes, q.prompt, q.answer, ...[...q.choices, '', '', '', ''].slice(0, 4),
    q.passage, q.explanation, q.skill, q.difficulty,
  ].map(csvCell).join(','))));
  await fs.writeFile(csvPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`Imported ${exam.modules.reduce((sum, item) => sum + item.questions.length, 0)} reviewed questions.`);
  console.log(`JSON: ${jsonPath}\nCSV:  ${csvPath}`);
  return { exam, jsonPath, csvPath };
}

function parseArgs(argv) {
  const options = { section: '', module: '', minutes: 0, title: '', source: '', key: '', out: DEFAULT_OUT, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = () => { if (!argv[i + 1]) fail(`missing value for ${arg}`); return argv[++i]; };
    if (arg === '--section') options.section = take().toLowerCase();
    else if (arg === '--module') options.module = take();
    else if (arg === '--minutes') options.minutes = Number(take());
    else if (arg === '--title') options.title = take();
    else if (arg === '--source') options.source = take();
    else if (arg === '--key') options.key = take();
    else if (arg === '--out' || arg === '--out-dir') options.out = take();
    else if (arg === '--help' || arg === '-h') {
      console.log(`Import reviewed PDF question candidates using a separate answer-key CSV.

Usage:
  node tools/pdf-extract.mjs [--out DIR] source.pdf
  # Review and edit the generated *.candidates.json file.
  node tools/pdf-import.mjs --section math --module 1 reviewed.candidates.json keys.csv
  node tools/pdf-import.mjs --section rw --module 1 --key keys.csv reviewed.candidates.json

Answer-key CSV columns (all required): source,module,number,answer
Each row must exactly match a candidate's source, module, and positive question number.
Every candidate and every key row must match once. Answers are never inferred.
Choice questions need four choices and a key matching a choice; numeric questions
need a valid numeric answer. Output is validated import JSON plus flat CSV.
Use --source NAME to choose the output filename base, --title TITLE to set its
exam title, --minutes N for module timing, and --out DIR to choose the output folder.
Without --key, the final positional file is treated as the answer-key CSV.`);
      process.exit(0);
    }
    else if (arg.startsWith('--')) fail(`unknown option: ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

export { pdfImport, parseKeyCsv };
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  pdfImport(parseArgs(process.argv.slice(2))).catch(error => { console.error(`pdf-import: ${error.message}`); process.exitCode = 1; });
}
