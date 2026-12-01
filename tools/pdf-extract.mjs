#!/usr/bin/env node
// Extract PDF text and heuristically find multiple-choice question candidates. Never invents answers.
// Usage: node tools/pdf-extract.mjs [--force] [--out dir] [file.pdf|dir ...]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESOURCES = path.join(ROOT, 'resources');
const DEFAULT_IMPORTS = path.join(RESOURCES, 'imports');
const DEFAULT_SCAN = ['official-practice-tests', 'third-party', 'answer-keys'].map(name => path.join(RESOURCES, name));
const PAGE_MARKER = /^=== PAGE (\d+) ===$/;
const QUESTION_START = /^(\d{1,3})[.)]\s+(.+)$/;
const CHOICE_START = /^\(?([A-Da-d])[).:]\s+(.*)$/;
const STRIP_ANSWER = /\s*\b(?:correct\s+)?answer\s*[:：].*$/i;
const RUNNING_HEAD = /^(?:unauthorized copying|do not turn|turn to the next|go on to the next|section \d|module \d|page \d+)/i;

function fail(message) { throw new Error(message); }
function tidy(value) { return String(value ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }

async function walkPdfs(target, found = []) {
  const stat = await fs.stat(target).catch(() => null);
  if (!stat) return found;
  if (stat.isFile()) { if (/\.pdf$/i.test(target)) found.push(path.resolve(target)); return found; }
  for (const entry of await fs.readdir(target, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const next = path.join(target, entry.name);
    if (entry.isDirectory()) await walkPdfs(next, found);
    else if (/\.pdf$/i.test(entry.name)) found.push(path.resolve(next));
  }
  return found;
}

async function extractPdf(pdfPath, force) {
  const txtPath = pdfPath.replace(/\.pdf$/i, '.txt');
  const existing = await fs.stat(txtPath).catch(() => null);
  if (existing && existing.size > 0 && !force) return { txtPath, reused: true };
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(await fs.readFile(pdfPath));
  const document = await getDocument({ data, useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
  const chunks = [];
  let title = '';
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const rows = [];
    for (const item of content.items) {
      if (typeof item.str !== 'string' || !item.str.trim()) continue;
      const x = item.transform[4];
      const y = Math.round(item.transform[5] * 2) / 2;
      let row = rows.find(candidate => Math.abs(candidate.y - y) <= 2);
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, width: item.width ?? 0, str: item.str });
    }
    rows.sort((a, b) => b.y - a.y);
    const gapCounts = new Map();
    for (let i = 1; i < rows.length; i++) {
      const gap = Math.round(rows[i - 1].y - rows[i].y);
      if (gap > 0) gapCounts.set(gap, (gapCounts.get(gap) ?? 0) + 1);
    }
    let normal = 0;
    let best = 0;
    for (const [gap, count] of [...gapCounts].sort((a, b) => a[0] - b[0])) {
      if (count > best) { normal = gap; best = count; }
    }
    const body = [];
    rows.forEach((row, i) => {
      if (i && normal && rows[i - 1].y - row.y > normal * 1.7) body.push('');
      const items = row.items.sort((a, b) => a.x - b.x);
      let line = '';
      let end = null;
      for (const item of items) {
        if (line && end != null && item.x - end > 1) line += ' ';
        line += item.str;
        end = item.x + item.width;
      }
      body.push(tidy(line));
    });
    chunks.push(`\n=== PAGE ${pageNumber} ===\n${body.join('\n')}\n`);
    page.cleanup();
  }
  const metadata = await document.getMetadata().catch(() => null);
  title = tidy(metadata?.info?.Title);
  await document.destroy();
  await fs.mkdir(path.dirname(txtPath), { recursive: true });
  await fs.writeFile(txtPath, chunks.join(''), 'utf8');
  return { txtPath, reused: false, title };
}

function pageLines(text) {
  const pages = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const marker = PAGE_MARKER.exec(raw.trim());
    if (marker) { current = { page: Number(marker[1]), lines: [] }; pages.push(current); continue; }
    if (!current) {
      if (!raw.trim()) continue;
      current = { page: 1, lines: [] };
      pages.push(current);
    }
    current.lines.push(raw);
  }
  return pages;
}

function inlineChoices(line) {
  const marks = [...line.matchAll(/(?:^|[\s;])\(?([A-D])[).:]\s+/g)];
  if (marks.length < 2) return null;
  const parts = marks.map((mark, i) => {
    const start = mark.index + (/^[\s;]/.test(mark[0]) ? 1 : 0);
    const end = i + 1 < marks.length ? marks[i + 1].index + (/^[\s;]/.test(marks[i + 1][0]) ? 1 : 0) : line.length;
    const body = line.slice(start, end).trim();
    const split = CHOICE_START.exec(body);
    return split ? { label: split[1].toUpperCase(), text: tidy(split[2]) } : null;
  }).filter(Boolean);
  if (parts.length < 2) return null;
  const labels = parts.map(part => part.label).join('');
  return /^[A-D]+$/.test(labels) && new Set(labels).size === labels.length ? parts : null;
}

function looksLikeInstruction(value) {
  return /^(?:directions?|the questions? below|each question|choose the best answer|unauthorized copying)\b/i.test(value);
}

function passageFrom(lines) {
  const kept = lines.map(line => line.trim()).filter(line => line && !RUNNING_HEAD.test(line) && !PAGE_MARKER.test(line) && !/^(?:correct\s+)?answer\b/i.test(line));
  const value = tidy(kept.slice(-12).join(' '));
  return value.length >= 25 && !looksLikeInstruction(value) ? value : '';
}

function findCandidates(pages) {
  const candidates = [];
  for (const { page, lines } of pages) {
    const firstQuestion = lines.findIndex(line => QUESTION_START.test(line.trim()));
    let cursor = firstQuestion >= 0 ? firstQuestion : lines.length;
    let pendingPassage = firstQuestion > 0 ? passageFrom(lines.slice(0, firstQuestion)) : '';
    while (cursor < lines.length) {
      const start = QUESTION_START.exec(lines[cursor].trim());
      if (!start || Number(start[1]) > 200) { cursor++; continue; }
      const number = Number(start[1]);
      let end = cursor + 1;
      while (end < lines.length && !QUESTION_START.test(lines[end].trim())) end++;
      const promptParts = [start[2]];
      const choices = [];
      const tail = [];
      let active = null;
      let closed = false;
      for (let i = cursor + 1; i < end; i++) {
        const raw = lines[i];
        const line = raw.trim();
        if (!line) { if (choices.length >= 2) closed = true; continue; }
        if (RUNNING_HEAD.test(line) || PAGE_MARKER.test(line)) continue;
        const inline = !active && !closed ? inlineChoices(line) : null;
        if (inline) { choices.push(...inline); active = choices[choices.length - 1]; continue; }
        const choice = CHOICE_START.exec(line);
        if (choice) { active = { label: choice[1].toUpperCase(), text: tidy(choice[2]) }; choices.push(active); closed = false; continue; }
        if (active && !closed) { active.text = tidy(`${active.text} ${line}`); continue; }
        tail.push(line);
      }
      const prompt = tidy(promptParts.join(' ').replace(STRIP_ANSWER, ''));
      const usable = choices
        .map(choice => ({ label: choice.label, text: choice.text.replace(STRIP_ANSWER, '').trim() }))
        .filter(choice => choice.text);
      const ordered = usable.length === choices.length && usable.length >= 2
        && usable.every((choice, i) => choice.label === String.fromCharCode(65 + i));
      const numeric = usable.length === 0 && /\?\s*$/.test(prompt) && prompt.length >= 20;
      if (prompt.length >= 10 && (usable.length >= 2 || numeric)) {
        candidates.push({
          page,
          number,
          passage: pendingPassage,
          prompt,
          choices: usable.map(choice => choice.text),
          confidence: ordered && usable.length === 4 && prompt.length >= 20 ? 'medium' : 'low',
        });
      }
      pendingPassage = passageFrom(tail);
      cursor = end;
    }
  }
  return candidates;
}

async function extract(files, options) {
  const targets = files.length ? files : DEFAULT_SCAN;
  const pdfs = [];
  for (const target of targets) await walkPdfs(path.resolve(target), pdfs);
  if (!pdfs.length) fail(`no PDFs found in: ${targets.join(', ')}`);
  const outDir = path.resolve(options.out ?? DEFAULT_IMPORTS);
  await fs.mkdir(outDir, { recursive: true });
  const summary = [];
  for (const pdfPath of [...new Set(pdfs)]) {
    try {
      const extraction = await extractPdf(pdfPath, options.force);
      const text = await fs.readFile(extraction.txtPath, 'utf8');
      const pages = pageLines(text);
      const candidates = findCandidates(pages);
      const name = path.basename(pdfPath, path.extname(pdfPath)).replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
      const payload = { title: extraction.title || path.basename(pdfPath, '.pdf'), source: path.basename(pdfPath), pages: pages.length, candidates };
      const candidatesPath = path.join(outDir, `${name}.candidates.json`);
      await fs.writeFile(candidatesPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
      const low = candidates.filter(candidate => candidate.confidence === 'low').length;
      summary.push({ pdf: pdfPath, txt: extraction.txtPath, candidates: candidatesPath, pages: pages.length, found: candidates.length, low });
      console.log(`${path.basename(pdfPath)}: ${pages.length} pages, ${candidates.length} candidates (${low} low confidence)`);
      console.log(`  text: ${extraction.txtPath}${extraction.reused ? ' (reused)' : ''}`);
      console.log(`  candidates: ${candidatesPath}`);
    } catch (error) {
      console.error(`FAIL ${pdfPath}: ${error.message}`);
      process.exitCode = 1;
    }
  }
  console.log(`\n${summary.length} PDF(s), ${summary.reduce((sum, item) => sum + item.found, 0)} candidate question(s).`);
  console.log('Answers are never inferred; merge them from answer-key PDFs separately.');
  return summary;
}

function parseArgs(argv) {
  const options = { force: false, out: DEFAULT_IMPORTS, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') options.force = true;
    else if (arg === '--out') { options.out = argv[++i]; if (!options.out) fail('missing value for --out'); }
    else if (arg.startsWith('--out=')) options.out = arg.slice(6);
    else if (arg === '--help' || arg === '-h') { console.log('Usage: node tools/pdf-extract.mjs [--force] [--out dir] [file.pdf|dir ...]'); process.exit(0); }
    else if (arg.startsWith('--')) fail(`unknown option: ${arg}`);
    else options.files.push(arg);
  }
  return options;
}

export { extract, extractPdf, findCandidates, pageLines };

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const options = parseArgs(process.argv.slice(2));
  try { await extract(options.files, options); }
  catch (error) { console.error(`pdf-extract: ${error.message}`); process.exitCode = 1; }
}
