#!/usr/bin/env node
// Download manifest-listed resources with retries, PDF validation, skip-if-present and an append log.
// Usage: node tools/download.mjs [--force] [--dry-run] [--only substring] [--manifest file] [--log file] [--root dir]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ROOT = path.join(ROOT, 'resources');
const MIN_EXISTING_BYTES = 12 * 1024;
const TIMEOUT_MS = 60_000;
const RETRIES = 3;
const RETRY_BASE_MS = Number(process.env.DOWNLOAD_RETRY_MS ?? 1000);
const USER_AGENT = 'sat-workbench/1.0 (personal SAT practice importer)';
const LOG_HEADER = ['timestamp', 'status', 'http', 'bytes', 'url', 'target', 'error'];

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** power).toFixed(power ? 1 : 0)} ${units[power]}`;
}
function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function logCell(value) { return String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim(); }

function parseManifest(source) {
  const entries = [];
  source.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [url, target, ...rest] = raw.split('\t');
    const note = rest.join(' ').trim();
    if (!url?.trim() || !target?.trim()) entries.push({ line: index + 1, error: 'malformed manifest row (need URL<TAB>TARGET)' });
    else entries.push({ line: index + 1, url: url.trim(), target: target.trim(), note });
  });
  return entries;
}

function resolveTarget(root, relative) {
  const normalized = relative.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(root, normalized);
  const base = path.resolve(root);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) throw new Error(`target escapes resource root: ${relative}`);
  return resolved;
}

async function fetchWithRetry(url) {
  let lastError;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt) await delay(RETRY_BASE_MS * 2 ** (attempt - 1));
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status}`);
        if (attempt < RETRIES) continue;
        return { response, error: lastError };
      }
      return { response };
    } catch (error) {
      lastError = error.name === 'TimeoutError' ? new Error(`timeout after ${TIMEOUT_MS / 1000}s`) : error;
      if (attempt === RETRIES) return { error: lastError };
    }
  }
  return { error: lastError ?? new Error('download failed') };
}

async function validateResponse(response, target) {
  const bytes = Buffer.from(await response.arrayBuffer());
  const extension = path.extname(target).toLowerCase();
  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!bytes.length) throw new Error('empty response body');
  if (extension === '.pdf') {
    if (contentType.includes('text/html')) throw new Error('got an HTML page instead of a PDF');
    if (bytes.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('response is not a PDF (missing %PDF header)');
  } else if (contentType.includes('text/html') && !['.html', '.htm'].includes(extension)) {
    throw new Error('got an HTML page instead of the requested file');
  }
  return bytes;
}

async function ensureLog(logPath) {
  const stat = await fs.stat(logPath).catch(() => null);
  if (!stat) await fs.writeFile(logPath, `${LOG_HEADER.join('\t')}\n`, 'utf8');
}

async function appendLog(logPath, record) {
  const cells = [record.timestamp, record.status, record.http, record.bytes, record.url, record.target, record.error];
  await fs.appendFile(logPath, `${cells.map(logCell).join('\t')}\n`, 'utf8');
}

async function download(options) {
  const root = path.resolve(options.root || DEFAULT_ROOT);
  const manifestPath = path.resolve(options.manifest || path.join(root, 'manifest.tsv'));
  const logPath = path.resolve(options.log || path.join(root, 'download-log.tsv'));
  const manifest = await fs.readFile(manifestPath, 'utf8').catch(() => null);
  if (manifest == null) throw new Error(`manifest not found: ${manifestPath}\nCreate resources/manifest.tsv with lines: URL<TAB>TARGET_RELATIVE_PATH<TAB>NOTE`);
  const only = (options.only ?? '').toLowerCase();
  const entries = parseManifest(manifest).filter(entry => !only || [entry.url, entry.target, entry.note].join(' ').toLowerCase().includes(only));
  if (!entries.length) { console.log('No manifest rows matched.'); return { ok: 0, skipped: 0, failed: 0, bytes: 0 }; }
  if (!options.dryRun) await ensureLog(logPath);

  const totals = { ok: 0, skipped: 0, failed: 0, bytes: 0 };
  const results = [];
  for (const [index, entry] of entries.entries()) {
    const timestamp = new Date().toISOString();
    const label = entry.target ?? `line ${entry.line}`;
    const record = { timestamp, status: 'FAIL', http: 0, bytes: 0, url: entry.url ?? '', target: entry.target ?? '', error: '' };
    try {
      if (entry.error) throw new Error(entry.error);
      if (!/^https?:\/\//i.test(entry.url)) throw new Error('URL must start with http:// or https://');
      const target = resolveTarget(root, entry.target);
      const stat = await fs.stat(target).catch(() => null);
      if (!options.force && stat?.isFile() && stat.size > MIN_EXISTING_BYTES) {
        record.status = 'SKIP';
        record.bytes = stat.size;
        totals.skipped++;
        results.push(record);
        console.log(`[${index + 1}/${entries.length}] SKIP  ${formatBytes(stat.size).padStart(9)}  ${entry.target} (exists)`);
        if (!options.dryRun) await appendLog(logPath, record);
        continue;
      }
      if (options.dryRun) {
        record.status = 'OK';
        totals.ok++;
        results.push(record);
        console.log(`[${index + 1}/${entries.length}] PLAN  ${'--'.padStart(9)}  ${entry.target} <- ${entry.url}`);
        continue;
      }
      const { response, error } = await fetchWithRetry(entry.url);
      if (!response) throw error ?? new Error('download failed');
      record.http = response.status;
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      const bytes = await validateResponse(response, target);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, bytes);
      record.status = 'OK';
      record.bytes = bytes.length;
      totals.ok++;
      totals.bytes += bytes.length;
      results.push(record);
      console.log(`[${index + 1}/${entries.length}] OK    ${formatBytes(bytes.length).padStart(9)}  ${entry.target}`);
      await appendLog(logPath, record);
    } catch (error) {
      record.error = error.message;
      totals.failed++;
      results.push(record);
      console.log(`[${index + 1}/${entries.length}] FAIL  ${'--'.padStart(9)}  ${label} :: ${error.message}`);
      if (!options.dryRun) await appendLog(logPath, record).catch(logError => console.warn(`warn: could not append log: ${logError.message}`));
    }
  }

  console.log('\nSummary');
  console.log(`  ${'Status'.padEnd(8)}${'Count'.padEnd(8)}${'Bytes'.padStart(12)}`);
  console.log(`  ${'OK'.padEnd(8)}${String(totals.ok).padEnd(8)}${formatBytes(totals.bytes).padStart(12)}`);
  console.log(`  ${'SKIP'.padEnd(8)}${String(totals.skipped).padEnd(8)}${''.padStart(12)}`);
  console.log(`  ${'FAIL'.padEnd(8)}${String(totals.failed).padEnd(8)}${''.padStart(12)}`);
  console.log(`  ${'Total'.padEnd(8)}${String(entries.length).padEnd(8)}${formatBytes(totals.bytes).padStart(12)}`);
  console.log(`  Downloaded ${formatBytes(totals.bytes)}${options.dryRun ? ' (dry run, nothing written)' : `; log: ${logPath}`}`);
  if (totals.failed) process.exitCode = 1;
  return { ...totals, results };
}

function parseArgs(argv) {
  const options = { force: false, dryRun: false, only: '', manifest: '', log: '', root: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const take = () => { const value = argv[++i]; if (value == null) throw new Error(`missing value for ${arg}`); return value; };
    if (arg === '--force') options.force = true;
    else if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--only') options.only = take();
    else if (arg.startsWith('--only=')) options.only = arg.slice(7);
    else if (arg === '--manifest') options.manifest = take();
    else if (arg === '--log') options.log = take();
    else if (arg === '--root') options.root = take();
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node tools/download.mjs [--force] [--dry-run] [--only substring] [--manifest file] [--log file] [--root dir]');
      process.exit(0);
    } else throw new Error(`unknown option: ${arg}`);
  }
  return options;
}

export { download, parseManifest, validateResponse };

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try { await download(parseArgs(process.argv.slice(2))); }
  catch (error) { console.error(`download: ${error.message}`); process.exitCode = 1; }
}

