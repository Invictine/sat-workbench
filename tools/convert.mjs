#!/usr/bin/env node
// Convert heterogeneous JSON/CSV/TSV question drops into the workbench import shape.
// Usage: node tools/convert.mjs [--source name] [--section auto|rw|math] [--out dir] [file|dir ...]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDelimited } from './lib/delimited.mjs';
import { dedupeKey, normalizeRecord, solveChoiceAnswer, normalizeChoices } from './lib/question-normalizer.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_IMPORTS = path.join(ROOT, 'resources', 'imports');
const DEFAULT_DATASETS = path.join(ROOT, 'resources', 'datasets');
const DEFAULT_MINUTES = { rw: 32, math: 35 };
const CSV_COLUMNS = ['section', 'module', 'minutes', 'prompt', 'answer', 'a', 'b', 'c', 'd', 'passage', 'explanation', 'skill', 'difficulty'];
const PROMPT_HEADERS = ['prompt', 'question', 'question_text', 'questiontext', 'stem', 'question_stem', 'text'];

function fail(message) { throw new Error(message); }
function cell(value) { return value == null ? '' : String(value).trim(); }
function humanize(value) { return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase()); }
function sanitizeSource(value) {
  return (value || 'converted').trim().replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'converted';
}

function readCsv(source) {
  const rows = parseDelimited(source);
  if (!rows.length) return { rows: [], error: 'empty CSV' };
  const headers = rows[0].map(header => header.trim().toLowerCase().replace(/\s+/g, '_'));
  if (!PROMPT_HEADERS.some(alias => headers.includes(alias))) return { rows: [], error: 'unrecognized CSV header (no prompt/question column)' };
  const records = [];
  for (const values of rows.slice(1)) {
    if (values.length > headers.length) { records.push({ error: 'row has more values than the header' }); continue; }
    const record = Object.fromEntries(headers.map((header, i) => [header, cell(values[i])]));
    const optionKeys = ['a', 'b', 'c', 'd'];
    let choiceValues = optionKeys.every(key => headers.includes(key)) ? optionKeys.map(key => record[key]) : null;
    if (!choiceValues) {
      const prefixed = optionKeys.map(letter => headers.find(header => new RegExp(`^(?:option|choice|answer)[_-]?${letter}$`).test(header)));
      if (prefixed.every(Boolean)) choiceValues = prefixed.map(header => record[header]);
    }
    if (choiceValues) record.choices = choiceValues.some(Boolean) ? choiceValues : [];
    records.push({ raw: record });
  }
  return { rows: records };
}

function flattenExam(exam, rows) {
  for (const module of exam.modules) {
    for (const question of module.questions ?? []) rows.push({ raw: question, section: cell(module.section) || cell(exam.section), minutes: module.minutes });
  }
}

function questionBankText(value) {
  return cell(value)
    .replace(/<span\b[^>]*class=["']sr-only["'][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<math\b[^>]*>([\s\S]*?)<\/math>/gi, (element, body) =>
      /<\/?(?!mrow\b|mn\b|mi\b|mo\b)[a-z]/i.test(body) ? element
        : body.replace(/<[^>]+>/g, '').replace(/\s+/g, ''))
    .replace(/<\/(?:p|li|div|h[1-6])\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|span|strong|em|b|i|ol|ul|li|h[1-6])\b[^>]*>/gi, '')
    .trim();
}

function readQuestionBankRecord(record) {
  const { content } = record;
  const legacyAnswer = content.answer;
  if (content.item_id && legacyAnswer?.style !== 'Multiple Choice') {
    return { error: 'legacy item has no structured answer key' };
  }
  const options = Array.isArray(content.answerOptions) ? content.answerOptions : [];
  const prompt = questionBankText(content.stem ?? content.prompt);
  const passage = questionBankText(content.stimulus ?? content.body);
  const choices = legacyAnswer
    ? ['a', 'b', 'c', 'd'].map(letter => questionBankText(legacyAnswer.choices?.[letter]?.body))
    : options.map(option => questionBankText(option.content));
  const explanation = questionBankText(content.rationale ?? legacyAnswer?.rationale);
  if ([prompt, passage, ...choices].some(value => /<\/?[a-z][^>]*>/i.test(value))) {
    return { error: 'question requires markup beyond plain text' };
  }
  const keys = Array.isArray(content.keys) ? content.keys : [];
  const matches = options.flatMap((option, index) => keys.includes(option.id) ? ['ABCD'[index]] : []);
  const answer = legacyAnswer ? cell(legacyAnswer.correct_choice).toUpperCase()
    : content.type === 'mcq' && keys.length === 1 && matches.length === 1
    ? matches[0]
    : content.type === 'spr' ? keys.join(', ') : '';
  return { questionBank: true, raw: {
    prompt, passage, choices, answer,
    explanation: /<\/?[a-z][^>]*>/i.test(explanation) ? '' : explanation,
    section: ['INI', 'CAS', 'EOI', 'SEC'].includes(record.primary_class_cd) ? 'rw' : 'math',
    skill: record.primary_class_cd_desc,
    difficulty: record.difficulty,
  } };
}

function readJson(data) {
  const rows = [];
  let title = '';
  const visit = node => {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!node || typeof node !== 'object') return;
    if (node.questionId && node.primary_class_cd && (node.content?.type || node.content?.item_id)) {
      rows.push(readQuestionBankRecord(node));
      return;
    }
    if (Array.isArray(node.modules)) { if (!title) title = cell(node.title); flattenExam(node, rows); return; }
    if (Array.isArray(node.questions)) {
      if (!title) title = cell(node.title);
      flattenExam({ title: node.title, modules: [{ section: node.section, minutes: node.minutes, questions: node.questions }] }, rows);
      return;
    }
    for (const key of ['exams', 'results', 'data', 'items', 'records', 'questions']) {
      const value = node[key];
      if (Array.isArray(value)) { if (!title) title = cell(node.title); value.forEach(visit); return; }
      if (value && typeof value === 'object') {
        const nested = Object.values(value);
        if (nested.length && nested.every(entry => entry && typeof entry === 'object' && !Array.isArray(entry))) {
          if (!title) title = cell(node.title);
          nested.forEach(visit);
          return;
        }
      }
    }
    rows.push({ raw: node });
  };
  visit(data);
  return { rows, title };
}

async function expandInputs(targets, outDir, source) {
  const files = [];
  const skip = new Set([path.resolve(outDir, `${source}.json`), path.resolve(outDir, `${source}.csv`)]);
  for (const target of targets) {
    const resolved = path.resolve(target);
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat) { console.warn(`warn: input not found: ${target}`); continue; }
    if (stat.isDirectory()) {
      for (const entry of await fs.readdir(resolved, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.(json|csv|tsv)$/i.test(entry.name) || /\.candidates\.json$/i.test(entry.name)) continue;
        const file = path.join(resolved, entry.name);
        if (!skip.has(path.resolve(file))) files.push(file);
      }
    } else if (!skip.has(resolved)) files.push(resolved);
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function csvCell(value) {
  const string = String(value ?? '');
  return /[",\r\n]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string;
}

async function convert(options) {
  if (!['auto', 'rw', 'math'].includes(options.section)) fail(`--section must be auto, rw, or math (got "${options.section}")`);
  const section = options.section;
  const source = sanitizeSource(options.source || (options.files.length === 1 ? path.parse(options.files[0]).name : 'converted'));
  const outDir = path.resolve(options.out ?? DEFAULT_IMPORTS);
  const targets = options.files.length ? options.files : [DEFAULT_IMPORTS, DEFAULT_DATASETS];
  const files = await expandInputs(targets, outDir, source);
  if (!files.length) fail(`no input files found (looked in ${targets.join(', ')})`);

  const report = { files: files.length, total: 0, converted: 0, deduped: 0, dropped: 0, reasons: new Map(), drops: [] };
  const groups = new Map();
  const seen = new Set();
  let title = '';
  for (const file of files) {
    let parsed;
    try {
      const raw = await fs.readFile(file, 'utf8');
      parsed = /\.json$/i.test(file) ? readJson(JSON.parse(raw.replace(/^\uFEFF/, ''))) : readCsv(raw);
    } catch (error) {
      console.warn(`warn: ${path.basename(file)}: ${error.message}`);
      continue;
    }
    if (parsed.error) { console.warn(`warn: ${path.basename(file)}: ${parsed.error}`); continue; }
    if (!title && parsed.title) title = parsed.title;
    for (const item of parsed.rows) {
      report.total++;
      const result = item.error ? { error: item.error } : normalizeRecord(item.raw, { section, sectionHint: item.section, minutes: item.minutes });
      if (result.error) {
        report.dropped++;
        report.reasons.set(result.error, (report.reasons.get(result.error) ?? 0) + 1);
        if (report.drops.length < 20) report.drops.push(`${path.basename(file)}: ${result.error}`);
        continue;
      }
      const { passage, prompt, choices, answer } = result.question;
      const key = dedupeKey(item.questionBank
        ? JSON.stringify([result.section, passage ?? '', prompt, choices, answer])
        : prompt);
      if (seen.has(key)) { report.deduped++; continue; }
      seen.add(key);
      report.converted++;
      const minutes = result.minutes > 0 ? result.minutes : DEFAULT_MINUTES[result.section];
      const groupKey = `${result.section}:${minutes}`;
      if (!groups.has(groupKey)) groups.set(groupKey, { section: result.section, minutes, questions: [] });
      groups.get(groupKey).questions.push(result.question);
    }
  }
  if (!report.converted) fail(`no convertible records (dropped ${report.dropped}); nothing written`);

  const order = { rw: 0, math: 1 };
  const modules = [...groups.values()].sort((a, b) => order[a.section] - order[b.section]);
  const exam = { title: title || humanize(source), breakMinutes: 0, modules };
  await fs.mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, `${source}.json`);
  const csvPath = path.join(outDir, `${source}.csv`);
  await fs.writeFile(jsonPath, `${JSON.stringify(exam, null, 2)}\n`, 'utf8');
  const lines = [CSV_COLUMNS.join(',')];
  const moduleNumbers = new Map();
  for (const module of modules) {
    const moduleNumber = (moduleNumbers.get(module.section) ?? 0) + 1;
    moduleNumbers.set(module.section, moduleNumber);
    for (const question of module.questions) {
      const choices = [...question.choices, '', '', '', ''].slice(0, 4);
      lines.push([module.section, moduleNumber, module.minutes, question.prompt, question.answer, ...choices,
        question.passage ?? '', question.explanation ?? '', question.skill ?? '', question.difficulty ?? ''].map(csvCell).join(','));
    }
  }
  await fs.writeFile(csvPath, `${lines.join('\n')}\n`, 'utf8');

  console.log(`\nFiles read:  ${report.files}`);
  console.log(`Total in:    ${report.total}`);
  console.log(`Converted:   ${report.converted}`);
  console.log(`Deduped:     ${report.deduped}`);
  console.log(`Dropped:     ${report.dropped}`);
  for (const [reason, count] of [...report.reasons].sort((a, b) => b[1] - a[1])) console.log(`  - ${reason} (${count})`);
  if (report.drops.length) console.log(`Examples:\n  ${report.drops.join('\n  ')}`);
  console.log(`\nWrote ${jsonPath} (${report.converted} questions, ${modules.length} modules)`);
  console.log(`Wrote ${csvPath}`);
  return { exam, jsonPath, csvPath, report };
}

function parseArgs(argv) {
  const options = { source: '', section: 'auto', out: DEFAULT_IMPORTS, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = () => { const value = argv[++i]; if (value == null) fail(`missing value for ${arg}`); return value; };
    if (arg === '--source') options.source = take();
    else if (arg.startsWith('--source=')) options.source = arg.slice(9);
    else if (arg === '--section') options.section = take().toLowerCase();
    else if (arg.startsWith('--section=')) options.section = arg.slice(10).toLowerCase();
    else if (arg === '--out') options.out = take();
    else if (arg.startsWith('--out=')) options.out = arg.slice(6);
    else if (arg === '--help' || arg === '-h') { console.log('Usage: node tools/convert.mjs [--source name] [--section auto|rw|math] [--out dir] [file|dir ...]'); process.exit(0); }
    else if (arg.startsWith('--')) fail(`unknown option: ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

export { convert, normalizeRecord, parseDelimited, solveChoiceAnswer, normalizeChoices };

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  convert(parseArgs(process.argv.slice(2))).catch(error => { console.error(`convert: ${error.message}`); process.exitCode = 1; });
}

