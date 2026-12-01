export const EXAMPLE_EXAM = {
  id: 'sat-mini-demo',
  title: 'SAT Mini Practice',
  breakMinutes: 1,
  modules: [
    { section: 'rw', minutes: 3, questions: [
      { id: 'rw-1', passage: 'A botanist compared two drought-tolerant grasses. Species A grew faster in wet soil, while Species B retained more water during dry weeks.', prompt: 'Which choice best states the main idea?', choices: ['Species A is better suited to every climate.', 'The two grasses show different strengths under different conditions.', 'Dry soil causes both grasses to grow faster.', 'The botanist studied only wet soil.'], answer: 'B', explanation: 'The passage contrasts the species’ strengths.', skill: 'Information and Ideas' },
      { id: 'rw-2', passage: 'In a study of city trees, blocks with mature canopies were several degrees cooler at midday than nearby blocks with little shade.', prompt: 'Which finding would most directly support the researchers’ explanation?', choices: ['Shaded blocks had fewer cars.', 'Tree leaves blocked some incoming sunlight from reaching pavement.', 'Residents preferred walking on shaded blocks.', 'The trees were planted at different times.'], answer: 'B', explanation: 'Blocking sunlight offers a mechanism for cooler pavement.', skill: 'Command of Evidence' },
      { id: 'rw-3', passage: 'The archive’s new catalog is ______; unlike the old index, it can be searched by author, date, or subject.', prompt: 'Which choice completes the text with the most logical and precise word?', choices: ['versatile', 'fragile', 'scarce', 'obscure'], answer: 'A', explanation: 'The multiple search methods make the catalog versatile.', skill: 'Words in Context' },
    ] },
    { section: 'rw', minutes: 3, questions: [
      { id: 'rw-4', passage: 'A team digitized handwritten letters from a nineteenth-century expedition. The letters had been difficult to study because several writers used different spellings for the same place names.', prompt: 'What is the role of the second sentence?', choices: ['It explains why the letters were hard to analyze.', 'It presents a conclusion from the digitization.', 'It describes a disagreement between researchers.', 'It introduces a new expedition.'], answer: 'A', explanation: 'The sentence gives the obstacle that motivated the work.', skill: 'Text Structure and Purpose' },
      { id: 'rw-5', passage: 'A library extended its evening hours. During the next month, visits after 6 p.m. rose from 120 to 180 per week, while daytime visits stayed about the same.', prompt: 'How many more evening visits per week occurred after the change?', choices: ['40', '50', '60', '300'], answer: 'C', explanation: '180 − 120 = 60.', skill: 'Expression of Ideas' },
      { id: 'rw-6', passage: 'Some desert insects remain underground during the hottest hours. ______ they avoid the peak heat and conserve moisture.', prompt: 'Which transition best completes the text?', choices: ['For example,', 'As a result,', 'Nevertheless,', 'Similarly,'], answer: 'B', explanation: 'The second sentence states the consequence of remaining underground.', skill: 'Standard English Conventions' },
    ] },
    { section: 'math', minutes: 3, questions: [
      { id: 'math-1', passage: '', prompt: 'If 3x + 5 = 20, what is the value of x?', choices: [], answer: '5', explanation: 'Subtract 5 and divide by 3.', skill: 'Algebra' },
      { id: 'math-2', passage: '', prompt: 'A line has slope 2 and passes through (1, 4). Which equation represents the line?', choices: ['y = 2x + 2', 'y = 2x + 4', 'y = x + 3', 'y = 4x + 2'], answer: 'A', explanation: 'Using y − 4 = 2(x − 1) gives y = 2x + 2.', skill: 'Advanced Math' },
      { id: 'math-3', passage: '', prompt: 'A bag contains 4 red and 6 blue tiles. If one tile is chosen at random, what is the probability it is red?', choices: [], answer: '0.4', explanation: 'There are 4 red tiles out of 10 total.', skill: 'Problem-Solving and Data Analysis' },
    ] },
    { section: 'math', minutes: 3, questions: [
      { id: 'math-4', passage: '', prompt: 'A circle has radius 3. What is its area in terms of π?', choices: ['3π', '6π', '9π', '12π'], answer: 'C', explanation: 'Area = πr² = 9π.', skill: 'Geometry and Trigonometry' },
      { id: 'math-5', passage: '', prompt: 'The function f(x) = x² − 4. What is f(3)?', choices: [], answer: '5', explanation: '3² − 4 = 5.', skill: 'Advanced Math' },
      { id: 'math-6', passage: '', prompt: 'A recipe uses 2 cups of flour for 5 servings. At the same rate, how many cups are needed for 15 servings?', choices: [], answer: '6', explanation: '15 is three times 5, so 2 × 3 = 6 cups.', skill: 'Problem-Solving and Data Analysis' },
    ] },
  ],
};

export const DIFFICULTIES = ['easy', 'medium', 'hard'];

export const templateCsv = `section,module,minutes,passage,prompt,a,b,c,d,answer,explanation,skill,difficulty,image,title\nrw,1,10,"A short passage.","What is the central idea?",Choice A,Choice B,Choice C,Choice D,B,"Explain why B is correct.","Information and Ideas",easy,,My Practice Exam\nmath,1,10,,"What is 2 + 2?",,,, ,4,"Add the two numbers.","Algebra",easy,,My Practice Exam`;

function fail(path, message) { throw new Error(`${path}: ${message}`); }
function nonempty(value, path) {
  if (typeof value !== 'string' || !value.trim()) fail(path, 'must be a non-empty string');
  return value.trim();
}
function positiveNumber(value, path, fallback) {
  if (value == null && fallback != null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) fail(path, 'must be a positive number');
  return n;
}
function boundedNumber(value, path, min, max, fallback) {
  if (value == null && fallback != null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) fail(path, `must be between ${min} and ${max}`);
  return n;
}
function numericValue(input) {
  const text = String(input).trim();
  const fraction = /^([+-]?\d+)\s*\/\s*(\d+)$/.exec(text);
  if (fraction) {
    const denominator = Number(fraction[2]);
    if (!denominator) return NaN;
    const value = Number(fraction[1]) / denominator;
    return Number.isFinite(value) ? value : NaN;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}
function normalizeSection(value, path) {
  const section = String(value ?? '').trim().toLowerCase();
  if (['rw', 'reading', 'reading and writing', 'verbal'].includes(section)) return 'rw';
  if (['math', 'mathematics'].includes(section)) return 'math';
  fail(path, 'must be "rw" or "math"');
}
function validImage(image, path) {
  if (image == null || image === '') return undefined;
  if (typeof image !== 'string') fail(path, 'must be an https URL or image data URL');
  if (/^https:\/\//i.test(image)) return image;
  if (/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(image)) return image;
  fail(path, 'must be an https URL or base64 image data URL');
}
function normalizeQuestion(q, path, fallbackId) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) fail(path, 'must be an object');
  const choices = q.choices == null ? [] : q.choices;
  if (!Array.isArray(choices) || (choices.length !== 0 && choices.length !== 4)) fail(`${path}.choices`, 'must contain exactly four choices for multiple choice, or be empty for numeric response');
  const normalizedChoices = choices.map((choice, i) => nonempty(choice, `${path}.choices[${i}]`));
  let answer = nonempty(String(q.answer ?? ''), `${path}.answer`);
  if (normalizedChoices.length) {
    answer = answer.toUpperCase();
    if (!/^[A-D]$/.test(answer)) fail(`${path}.answer`, 'must be A, B, C, or D when choices are provided');
  } else if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+|\d+\s*\/\s*\d+)(?:\s*,\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+|\d+\s*\/\s*\d+))*$/.test(answer)) {
    fail(`${path}.answer`, 'numeric response answer must be a number, fraction, or comma-separated accepted values');
  } else if (answer.split(',').some(value => !Number.isFinite(numericValue(value)))) {
    fail(`${path}.answer`, 'numeric response variants must be finite and fractions must have a nonzero denominator');
  }
  const question = {
    id: String(q.id ?? fallbackId),
    passage: String(q.passage ?? ''),
    prompt: nonempty(q.prompt, `${path}.prompt`),
    choices: normalizedChoices,
    answer,
    explanation: String(q.explanation ?? ''),
    skill: String(q.skill ?? '').trim(),
  };
  if (q.rationales != null) {
    if (!normalizedChoices.length || !Array.isArray(q.rationales) || q.rationales.length !== 4 || q.rationales.some(value => typeof value !== 'string')) {
      fail(`${path}.rationales`, 'must contain four strings for a multiple-choice question');
    }
    question.rationales = q.rationales.map(value => value.trim());
  }
  const difficulty = String(q.difficulty ?? '').trim().toLowerCase();
  if (difficulty && !DIFFICULTIES.includes(difficulty)) fail(`${path}.difficulty`, 'must be easy, medium, or hard');
  if (difficulty) question.difficulty = difficulty;
  const image = validImage(q.image, `${path}.image`);
  if (image) question.image = image;
  if (q.imageAlt != null && String(q.imageAlt).trim()) question.imageAlt = String(q.imageAlt).trim();
  const rich = {};
  for (const field of ['passage', 'prompt', 'explanation']) {
    if (typeof q.rich?.[field] === 'string' && q.rich[field].trim()) rich[field] = q.rich[field];
  }
  if (normalizedChoices.length && Array.isArray(q.rich?.choices) && q.rich.choices.length === normalizedChoices.length) {
    const richChoices = q.rich.choices.map(choice => typeof choice === 'string' && choice.trim() ? choice : null);
    if (richChoices.some(Boolean)) rich.choices = richChoices;
  }
  if (Object.keys(rich).length) question.rich = rich;
  return question;
}

export function validateExam(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('exam', 'must be an object');
  let modules = raw.modules;
  if (!Array.isArray(modules)) {
    if (!Array.isArray(raw.questions)) fail('exam.modules', 'must be an array (or provide a flat questions array)');
    const grouped = new Map();
    raw.questions.forEach((q, i) => {
      const section = normalizeSection(q.section ?? q.module, `questions[${i}].section`);
      const key = `${section}:${q.moduleNumber ?? q.module ?? section}`;
      if (!grouped.has(key)) grouped.set(key, { section, minutes: q.minutes ?? 10, questions: [] });
      grouped.get(key).questions.push(q);
    });
    modules = [...grouped.values()];
  }
  if (!modules.length) fail('exam.modules', 'must contain at least one module');
  const normalizedModules = modules.map((module, mi) => {
    const path = `modules[${mi}]`;
    if (!module || typeof module !== 'object') fail(path, 'must be an object');
    if (!Array.isArray(module.questions) || !module.questions.length) fail(`${path}.questions`, 'must contain at least one question');
    return {
      section: normalizeSection(module.section ?? module.type, `${path}.section`),
      minutes: boundedNumber(module.minutes, `${path}.minutes`, 1 / 60, 180, 10),
      questions: module.questions.map((q, qi) => normalizeQuestion(q, `${path}.questions[${qi}]`, `${path}-q${qi + 1}`)),
    };
  });
  const ids = new Set();
  normalizedModules.forEach((m, mi) => m.questions.forEach((q, qi) => {
    if (ids.has(q.id)) fail(`modules[${mi}].questions[${qi}].id`, `duplicate question id "${q.id}"`);
    ids.add(q.id);
  }));
  return {
    id: String(raw.id ?? `exam-${Date.now()}`),
    title: nonempty(raw.title ?? 'Imported SAT Practice', 'exam.title'),
    breakMinutes: boundedNumber(raw.breakMinutes, 'exam.breakMinutes', 0, 60, 10),
    modules: normalizedModules,
  };
}

// Parse RFC-4180-style CSV, including escaped quotes and embedded newlines.
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  if (quoted) fail('CSV', 'contains an unclosed quoted field');
  if (cell.length || row.length) { row.push(cell); if (row.some(v => v.trim())) rows.push(row); }
  return rows;
}
function fromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) fail('CSV', 'is empty');
  const headers = rows.shift().map(h => h.trim().toLowerCase());
  const required = ['section', 'module', 'minutes', 'prompt', 'answer'];
  for (const h of required) if (!headers.includes(h)) fail('CSV header', `missing required column "${h}"`);
  const records = rows.map((values, ri) => {
    if (values.length > headers.length) fail(`CSV row ${ri + 2}`, 'has more values than the header');
    const record = Object.fromEntries(headers.map((h, i) => [h, (values[i] ?? '').trim()]));
    const choices = ['a', 'b', 'c', 'd'].map(k => record[k] ?? '');
    const hasAny = choices.some(Boolean);
    if (hasAny && choices.some(v => !v)) fail(`CSV row ${ri + 2}`, 'must provide all four choices or none');
    return { ...record, choices: hasAny ? choices : [], id: `csv-q${ri + 1}` };
  });
  if (!records.length) fail('CSV', 'contains a header but no question rows');
  const title = records.find(r => r.title)?.title ?? 'Imported SAT Practice';
  const groups = new Map();
  records.forEach((r, i) => {
    const section = normalizeSection(r.section, `CSV row ${i + 2}.section`);
    if (!r.module) fail(`CSV row ${i + 2}.module`, 'must be non-empty');
    const key = `${section}:${r.module}`;
    if (!groups.has(key)) groups.set(key, { section, moduleId: r.module, sourceOrder: groups.size, minutes: boundedNumber(r.minutes, `CSV row ${i + 2}.minutes`, 1 / 60, 180), questions: [] });
    const g = groups.get(key);
    if (g.minutes !== Number(r.minutes)) fail(`CSV row ${i + 2}.minutes`, 'must match other rows in the same module');
    g.questions.push({ id: r.id, passage: r.passage, prompt: r.prompt, choices: r.choices, answer: r.answer, explanation: r.explanation, skill: r.skill, difficulty: r.difficulty, image: r.image, imageAlt: r.imagealt });
  });
  const ordered = [...groups.values()].sort((a, b) => {
    if (a.section !== b.section) return a.section === 'rw' ? -1 : 1;
    const an = Number(a.moduleId), bn = Number(b.moduleId);
    if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn || a.sourceOrder - b.sourceOrder;
    return a.sourceOrder - b.sourceOrder;
  });
  return validateExam({ title, modules: ordered });
}

export function parseImport(text, filename = '') {
  if (typeof text !== 'string' || !text.trim()) fail('Import', 'file is empty');
  const isJson = /\.json$/i.test(filename) || /^[\s]*[\[{]/.test(text);
  try {
    if (isJson) {
      const parsed = JSON.parse(text);
      const exams = Array.isArray(parsed) ? parsed : (parsed?.exams ?? [parsed]);
      if (!Array.isArray(exams) || !exams.length) fail('JSON', 'must contain an exam object or non-empty exams array');
      return exams.map((exam, i) => {
        try { return validateExam(exam); } catch (err) { throw new Error(`exam ${i + 1}: ${err.message}`); }
      });
    }
    return [fromCsv(text)];
  } catch (err) {
    if (err instanceof SyntaxError) throw new Error(`JSON: ${err.message}`);
    throw err;
  }
}

export function gradeAnswer(question, response) {
  if (response == null || String(response).trim() === '') return false;
  const accepted = String(question.answer ?? '').split(',').map(v => v.trim());
  if (question.choices?.length) return String(response).trim().toUpperCase() === accepted[0].toUpperCase();
  const value = numericValue(response);
  if (!Number.isFinite(value)) return false;
  return accepted.some(answer => {
    const expected = numericValue(answer);
    return Math.abs(value - expected) <= Number.EPSILON * 8 * Math.max(Math.abs(expected), Math.abs(value));
  });
}
