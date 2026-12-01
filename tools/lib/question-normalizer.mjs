// Normalize heterogeneous question records into the workbench shape and solve answer keys.
import crypto from 'node:crypto';

const ALIASES = {
  prompt: ['prompt', 'question', 'question_text', 'questiontext', 'stem', 'question_stem', 'text'],
  passage: ['passage', 'context', 'excerpt', 'reading_passage', 'stimulus', 'text_before'],
  choices: ['choices', 'options', 'answer_options', 'answerchoices', 'answer_choices', 'option', 'answers'],
  answer: ['correct_answer', 'correctanswer', 'answer', 'key', 'label', 'correct', 'correct_option', 'right_answer', 'answer_key'],
  explanation: ['explanation', 'rationale', 'solution', 'reason', 'why'],
  skill: ['skill', 'topic', 'category', 'domain', 'subject', 'content_domain', 'primary_skill'],
  difficulty: ['difficulty', 'level', 'rating'],
  section: ['section', 'subject_area', 'test_section', 'module'],
};
const SKILL_MATH = ['math', 'mathematics', 'algebra', 'geometry', 'trigonometry', 'advanced math', 'problem-solving', 'data analysis', 'number', 'functions', 'statistics'];
const SKILL_RW = ['information and ideas', 'craft and structure', 'expression of ideas', 'standard english', 'reading', 'writing', 'grammar', 'rhetoric'];

export function text(value) { return value == null ? '' : String(value).trim(); }
function lowerKeys(object) {
  const out = {};
  for (const [key, value] of Object.entries(object ?? {})) out[key.trim().toLowerCase().replace(/\s+/g, '_')] = value;
  return out;
}
function pick(object, keys) { for (const key of keys) if (object[key] != null && String(object[key]).trim() !== '') return object[key]; return undefined; }
function decodeEntities(value) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ',
    lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', sbquo: '‚',
    mdash: '—', ndash: '–', hellip: '…', shy: '', copy: '©',
    aacute: 'á', Aacute: 'Á', eacute: 'é', Eacute: 'É', iacute: 'í', oacute: 'ó',
    Oacute: 'Ó', uacute: 'ú', acirc: 'â', ecirc: 'ê', ocirc: 'ô', Ocirc: 'Ô',
    auml: 'ä', euml: 'ë', iuml: 'ï', ouml: 'ö', uuml: 'ü', egrave: 'è',
    igrave: 'ì', ntilde: 'ñ', atilde: 'ã', otilde: 'õ', scaron: 'š', Ccedil: 'Ç',
    aelig: 'æ', oslash: 'ø', ordf: 'ª', deg: '°', minus: '−', prime: '′',
    Prime: '″', le: '≤', ge: '≥', times: '×', micro: 'µ', middot: '·', plusmn: '±',
    ang: '∠', pi: 'π', macr: '¯', ne: '≠', sdot: '⋅', divide: '÷',
  };
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, ref) => {
    if (ref[0] === '#') { const code = ref[1].toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : Number(ref.slice(1)); return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all; }
    return named[ref] ?? named[ref.toLowerCase()] ?? all;
  });
}
export function cleanText(value) {
  return decodeEntities(String(value ?? '').normalize('NFKC'))
    .replace(/\\[()[\]]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}
function normalizeKey(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
}
function matchText(value) { return normalizeKey(value).replace(/[^a-z0-9]+/g, ' ').trim(); }
export function dedupeKey(prompt) { return crypto.createHash('sha1').update(normalizeKey(prompt)).digest('hex'); }

function normalizeDifficulty(value) {
  const key = text(value).toLowerCase();
  if (!key) return '';
  if (['easy', 'e', '1', 'low', 'foundation', 'basic'].includes(key)) return 'easy';
  if (['medium', 'm', '2', 'moderate', 'mid', 'normal', 'intermediate'].includes(key)) return 'medium';
  if (['hard', 'h', '3', 'difficult', 'high', 'advanced'].includes(key)) return 'hard';
  return '';
}

function splitChoiceString(value) {
  const source = cleanText(value).replace(/\r/g, '');
  if (!source) return [];
  if (/^\[/.test(source)) { try { return normalizeChoices(JSON.parse(source)); } catch { /* plain text */ } }
  const lines = source.split(/\n+/).map(line => line.trim()).filter(Boolean);
  const labeled = lines.filter(line => /^\(?[A-Da-d][).:]\s/.test(line)).length;
  if (labeled && labeled < lines.length) {
    const grouped = [];
    for (const line of lines) {
      const match = /^\(?([A-Da-d])[).:]\s*(.*)$/s.exec(line);
      if (match) grouped.push({ label: match[1].toUpperCase(), text: match[2] });
      else if (grouped.length) grouped[grouped.length - 1].text += ` ${line}`;
      else grouped.push({ label: null, text: line });
    }
    return grouped.map(choice => ({ label: choice.label, text: cleanText(choice.text) })).filter(choice => choice.text);
  }
  let parts = lines;
  if (parts.length < 2 && /\s\|\s|\s;\s/.test(source)) parts = source.split(/\s*[|;]\s*/).filter(Boolean);
  if (parts.length < 2) {
    const chunks = source.split(/(?=(?:^|[\s;])\(?[A-D][).:]\s)/).map(part => part.trim()).filter(Boolean);
    if (chunks.length >= 2 && chunks.every((part, i) => i === 0 || /^\(?[A-D][).:]\s/.test(part))) parts = chunks;
  }
  return parts.map(part => {
    const match = /^\(?([A-Da-d])[).:]\s*(.*)$/s.exec(part);
    return match ? { label: match[1].toUpperCase(), text: cleanText(match[2]) } : { label: null, text: cleanText(part) };
  }).filter(choice => choice.text);
}

export function normalizeChoices(raw) {
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    const out = [];
    for (const item of raw) {
      if (item == null) continue;
      if (typeof item !== 'object') {
        const value = cleanText(item);
        const labeled = /^\(?([A-Da-d])[).:]\s+(.*)$/s.exec(value);
        if (labeled) out.push({ label: labeled[1].toUpperCase(), text: cleanText(labeled[2]) });
        else if (value) out.push({ label: null, text: value });
        continue;
      }
      const value = cleanText(item.text ?? item.choice ?? item.value ?? item.answer ?? item.content ?? '');
      if (!value) continue;
      const label = text(item.label ?? item.key ?? item.id ?? '').replace(/[).:]$/, '') || null;
      out.push({ label: label && /^[A-Da-d]$/.test(label) ? label.toUpperCase() : null, text: value });
    }
    return out;
  }
  if (typeof raw === 'object') {
    return Object.entries(raw).filter(([, value]) => text(value)).map(([key, value]) => ({
      label: /^[A-Da-d]$/.test(key) ? key.toUpperCase() : null, text: cleanText(value),
    })).filter(choice => choice.text);
  }
  return splitChoiceString(raw);
}

function exactTextIndex(value, choices) {
  const wanted = matchText(value);
  if (!wanted) return null;
  const hits = choices.map((choice, i) => (matchText(choice.text) === wanted ? i : -1)).filter(i => i >= 0);
  if (hits.length === 1) return hits[0];
  return hits.length > 1 ? -2 : null;
}

export function solveChoiceAnswer(raw, choices) {
  let value = text(raw).replace(/^(?:(?:correct\s+)?answer|key)\s*[:\-]\s*/i, '').replace(/^(?:option|choice)\s+/i, '').trim();
  if (!value) return { error: 'missing answer' };
  const letterOnly = /^\(?([A-Ha-h])\)?[.)\-:]?$/.exec(value);
  if (letterOnly) {
    const index = letterOnly[1].toUpperCase().charCodeAt(0) - 65;
    if (index >= 0 && index < choices.length) return { index };
  }
  const bareLabel = value.replace(/^\(|\)$/g, '').toUpperCase();
  const labelIndex = choices.findIndex(choice => choice.label && choice.label.toUpperCase() === bareLabel);
  if (labelIndex >= 0) return { index: labelIndex };
  const prefixed = /^\(?([A-Ha-h])[).:\-]\s*(.+)$/s.exec(value);
  if (prefixed) {
    const index = prefixed[1].toUpperCase().charCodeAt(0) - 65;
    const remainder = matchText(prefixed[2]);
    if (index >= 0 && index < choices.length) {
      if (!remainder || matchText(choices[index].text) === remainder) return { index };
      return { error: 'answer letter and choice text disagree' };
    }
  }
  const byText = exactTextIndex(value, choices);
  if (byText === -2) return { error: 'ambiguous duplicate choice text' };
  if (byText != null) return { index: byText };
  if (/^\d+$/.test(value)) {
    const index = Number(value);
    if (index >= 0 && index < choices.length) return { index };
  }
  return { error: 'answer does not match any choice' };
}

export function solveNumericAnswer(raw) {
  let value = text(raw).replace(/^(?:(?:correct\s+)?answer|key)\s*[:\-]\s*/i, '').replace(/\\[()[\]]/g, '').replace(/\u2212/g, '-').trim();
  value = value.replace(/^\$+|\$+$/g, '').trim();
  value = value.replace(/^\(?\s*(?:x|y|n|k|t)\s*=\s*/i, '').replace(/[;\s]+$/g, '');
  const parts = value.split(',').map(part => part.trim().replace(/\s*\/\s*/g, '/')).filter(Boolean);
  if (!parts.length) return { error: 'missing numeric answer' };
  for (const part of parts) {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+|\d+\s*\/\s*\d+)$/.test(part)) return { error: 'not a numeric answer' };
    const fraction = /^([+-]?\d+)\s*\/\s*(\d+)$/.exec(part);
    if (fraction && Number(fraction[2]) === 0) return { error: 'numeric answer has zero denominator' };
  }
  return { value: parts.join(',') };
}

function normalizeSectionName(value) {
  const key = text(value).toLowerCase();
  if (['rw', 'reading', 'reading and writing', 'verbal', 'writing'].includes(key)) return 'rw';
  if (['math', 'mathematics', 'algebra'].includes(key)) return 'math';
  return '';
}

function inferSection(record, choices) {
  const declared = normalizeSectionName(pick(lowerKeys(record), ALIASES.section));
  if (declared) return declared;
  const skill = text(pick(lowerKeys(record), ALIASES.skill)).toLowerCase();
  if (SKILL_MATH.some(term => skill.includes(term))) return 'math';
  if (SKILL_RW.some(term => skill.includes(term))) return 'rw';
  return choices.length ? 'rw' : 'math';
}

export function normalizeRecord(raw, context = {}) {
  const obj = lowerKeys(raw);
  const prompt = cleanText(pick(obj, ALIASES.prompt));
  if (!prompt) return { error: 'missing prompt' };
  const passage = cleanText(pick(obj, ALIASES.passage));
  const choices = normalizeChoices(pick(obj, ALIASES.choices));
  const rawAnswer = pick(obj, ALIASES.answer);
  if (rawAnswer == null || text(rawAnswer) === '') return { error: 'missing answer' };
  if (choices.length !== 0 && choices.length !== 4) return { error: `expected 4 choices, found ${choices.length}` };
  let answer;
  if (choices.length) {
    const solved = solveChoiceAnswer(rawAnswer, choices);
    if (solved.error) return { error: solved.error };
    answer = String.fromCharCode(65 + solved.index);
  } else {
    const solved = solveNumericAnswer(rawAnswer);
    if (solved.error) return { error: solved.error };
    answer = solved.value;
  }
  const question = { prompt, choices: choices.map(choice => choice.text), answer };
  if (passage) question.passage = passage;
  const explanation = cleanText(pick(obj, ALIASES.explanation));
  const skill = cleanText(pick(obj, ALIASES.skill));
  const difficulty = normalizeDifficulty(pick(obj, ALIASES.difficulty));
  if (explanation) question.explanation = explanation;
  if (skill) question.skill = skill;
  if (difficulty) question.difficulty = difficulty;
  return {
    question,
    section: (context.section && context.section !== 'auto' ? context.section : '')
      || normalizeSectionName(context.sectionHint) || inferSection(raw, choices),
    minutes: Number(context.minutes) || Number(obj.minutes) || 0,
  };
}
