import { EXAMPLE_EXAM, gradeAnswer, parseImport, templateCsv, validateExam } from './data.js';
import { openMathTool, resetMathTools } from './calculator.js';

const app = document.querySelector('#app');
const announcements = document.querySelector('#announcements');
const storageKey = 'module.sat-practice.v1';
const saved = load();
let exams = saved.exams ?? [];
let attempt = saved.attempt ?? null;
let history = saved.history ?? [];
let view = 'home';
let draft;
let editId;
let editingModule = 0;
let editingQuestion = 0;
let result;
let resultFilter = 'all';
let storageWarning = '';
let timerHidden = false;
let eliminating = false;
let readingGuide = false;
let lastWarning = '';
const letters = ['A', 'B', 'C', 'D'];
const sectionName = { rw: 'Reading and Writing', math: 'Math' };

function load() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify({ exams, attempt, history })); }
  catch { storageWarning = 'Browser storage is unavailable or full. Keep this tab open and export any exams you want to keep.'; }
}
function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
const count = exam => exam.modules.reduce((sum, m) => sum + m.questions.length, 0);
const duration = exam => exam.modules.reduce((sum, m) => sum + m.minutes, 0);
const brand = '<span class="brand-mark" aria-hidden="true">▤</span><span class="brand-name">Module<span class="brand-period">.</span></span>';
const button = (label, action, cls = 'secondary', extra = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${label}</button>`;
const shell = content => `<header class="shell-header"><div class="shell-inner">
  <button type="button" class="brand" data-action="home" aria-label="Module home">${brand}</button>
  <nav class="shell-nav" aria-label="Main navigation">${button('Exam library', 'home', 'ghost small')}${button('Import questions', 'import', 'secondary small')}</nav>
  </div></header><main class="page" id="main-content">${storageWarning ? `<p class="notice">${escape(storageWarning)}</p>` : ''}${content}</main>
  <footer class="site-footer"><span>Module · Independent SAT practice</span><span>Exams and results saved in this browser</span></footer>`;

function home() {
  const cards = [...exams, EXAMPLE_EXAM].map(exam => {
    const demo = exam === EXAMPLE_EXAM;
    return `<article class="exam-row"><div class="exam-icon" aria-hidden="true">${demo ? '◈' : '▤'}</div>
      <div class="exam-info"><h3>${escape(exam.title)} ${demo ? '<span class="badge">Sample</span>' : ''}</h3>
      <p>${count(exam)} questions <span aria-hidden="true">·</span> ${exam.modules.length} modules <span aria-hidden="true">·</span> ${duration(exam)} min testing</p></div>
      <div class="exam-actions">${button(demo ? 'Customize' : 'Edit', 'edit', 'ghost small', `data-id="${escape(exam.id)}"`)}
      ${button('Start exam <span aria-hidden="true">→</span>', 'start', 'secondary small', `data-id="${escape(exam.id)}"`)}</div></article>`;
  }).join('');
  return shell(`<section class="hero"><div class="hero-copy">
    <p class="eyebrow">DIGITAL SAT PRACTICE</p><h1>Your questions.<br>Your practice test.</h1>
    <p class="lede">Build a timed SAT-style exam, sit it in a focused testing workspace, then review every answer.</p>
    <div class="actions">${button('Import questions <span aria-hidden="true">↑</span>', 'import', 'primary')}
    ${button('Try the sample <span aria-hidden="true">→</span>', 'start', 'ghost', `data-id="${escape(EXAMPLE_EXAM.id)}"`)}</div></div>
    <div class="hero-art" aria-hidden="true"><div class="orbit orbit-a"></div><div class="orbit orbit-b"></div><div class="art-card"><div class="art-top"><span>SECTION 1 / MODULE 1</span><span>32:00</span></div><div class="art-lines"><i></i><i></i><i></i></div><div class="art-grid"><b>01</b><b>02</b><b>03</b><b>04</b><b>05</b></div></div></div></section>
    ${attempt ? `<section class="notice resume"><div><strong>Practice in progress</strong><p>${escape(attempt.exam.title)} · Module ${attempt.module + 1} of ${attempt.exam.modules.length}</p></div>${button('Resume exam →', 'resume', 'primary small')}</section>` : ''}
    <section class="library"><div class="section-head"><div><p class="eyebrow">WORKSPACE</p><h2>Exam library</h2></div>${button('+ New exam', 'new', 'secondary small')}</div>
    <div class="exam-list">${cards}</div></section>
    <section class="import-strip"><div><h2>Have a question bank?</h2><p>Start with a CSV template or import an exam exported from Module.</p></div>${button('Download CSV template ↓', 'template', 'secondary small')}</section>
    ${history.length ? `<section class="library"><div class="section-head"><div><p class="eyebrow">HISTORY</p><h2>Recent results</h2></div></div><div class="exam-list">${history.map((item, index) => `<article class="exam-row"><div class="exam-icon" aria-hidden="true">✓</div><div class="exam-info"><h3>${escape(item.exam.title)}</h3><p>${escape(new Date(item.finished).toLocaleDateString())}</p></div>${button('View results →', 'result', 'secondary small', `data-index="${index}"`)}</article>`).join('')}</div></section>` : ''}`);
}

const emptyQuestion = () => ({ id: makeId(), passage: '', prompt: '', choices: ['', '', '', ''], answer: '', explanation: '', skill: '', image: '' });
function openBuilder(exam, duplicate = false) {
  draft = exam ? structuredClone(exam) : {
    title: 'Untitled exam', breakMinutes: 10, modules: [{ section: 'rw', minutes: 32, questions: [emptyQuestion()] }],
  };
  editId = exam && !duplicate ? exam.id : null;
  if (duplicate) { delete draft.id; draft.title += ' copy'; }
  editingModule = editingQuestion = 0;
  show('builder');
}
const input = (label, key, value, opts = '') => `<label class="field">${label}<input data-field="${key}" value="${escape(value)}" ${opts}></label>`;
const textarea = (label, key, value, rows) => `<label class="field">${label}<textarea data-field="${key}" rows="${rows}">${escape(value)}</textarea></label>`;
const activeModule = () => draft.modules[editingModule];
const activeQuestion = () => activeModule().questions[editingQuestion];
function builder() {
  const module = activeModule();
  const question = activeQuestion();
  const isMC = question.choices.length > 0;
  return shell(`<div class="section-head"><div><p class="eyebrow">EXAM BUILDER</p><h1>${editId ? 'Edit exam' : 'Build an exam'}</h1></div>
    <div class="actions">${button('Cancel', 'cancel-edit', 'ghost small')}${button('Save exam', 'save', 'primary')}</div></div>
    <div class="panel fields">${input('Exam title', 'title', draft.title, 'required maxlength="160"')}${input('Section break (minutes)', 'breakMinutes', draft.breakMinutes, 'type="number" min="0" max="60" step="any"')}</div>
    <p id="builder-error" class="notice error" role="alert" hidden></p>
    <div class="builder-grid"><aside class="panel builder-side" aria-label="Modules"><h2>Modules</h2>
      ${draft.modules.map((m, i) => button(`<strong>${i + 1}. ${sectionName[m.section]}</strong><span>${m.questions.length} questions</span>`, 'module-edit', `module-tab ${i === editingModule ? 'selected' : ''}`, `data-index="${i}" aria-pressed="${i === editingModule}"`)).join('')}
      ${button('+ Add module', 'add-module', 'secondary small')}</aside>
    <section class="panel builder-main"><div class="section-head"><h2>Module ${editingModule + 1}</h2><div class="actions">
      ${button('↑', 'move-module', 'ghost small', `aria-label="Move module up" data-dir="-1" ${editingModule === 0 ? 'disabled' : ''}`)}
      ${button('↓', 'move-module', 'ghost small', `aria-label="Move module down" data-dir="1" ${editingModule === draft.modules.length - 1 ? 'disabled' : ''}`)}
      ${button('Remove', 'remove-module', 'ghost small', draft.modules.length === 1 ? 'disabled' : '')}</div></div>
      <div class="fields"><label class="field">Section<select data-field="section"><option value="rw">Reading and Writing</option><option value="math" ${module.section === 'math' ? 'selected' : ''}>Math</option></select></label>
      ${input('Time limit (minutes)', 'minutes', module.minutes, 'type="number" min="0" max="180" step="any"')}</div>
      <div class="section-head"><h3>Questions</h3>${button('+ Add question', 'add-question', 'secondary small')}</div>
      <div class="question-grid" aria-label="Select a question">${module.questions.map((_, i) => button(i + 1, 'question-edit', `question-tile ${i === editingQuestion ? 'current' : ''}`, `data-index="${i}" aria-pressed="${i === editingQuestion}"`)).join('')}</div>
      <div class="question-editor"><div class="section-head"><h3>Question ${editingQuestion + 1}</h3><div class="actions">
      ${button('↑', 'move-question', 'ghost small', `aria-label="Move question up" data-dir="-1" ${editingQuestion === 0 ? 'disabled' : ''}`)}
      ${button('↓', 'move-question', 'ghost small', `aria-label="Move question down" data-dir="1" ${editingQuestion === module.questions.length - 1 ? 'disabled' : ''}`)}
      ${button('Remove', 'remove-question', 'ghost small', module.questions.length === 1 ? 'disabled' : '')}</div></div>
      ${textarea('Passage or context (optional)', 'passage', question.passage, 3)}
      ${input('Image URL or image data URI (optional)', 'image', question.image)}
      ${input('Image description (optional)', 'imageAlt', question.imageAlt)}
      ${textarea('Question prompt', 'prompt', question.prompt, 2)}
      <label class="field">Response type<select data-field="type"><option value="mc">Multiple choice</option><option value="numeric" ${isMC ? '' : 'selected'}>Numeric response</option></select></label>
      ${isMC ? `<div class="fields editor-options">${letters.map((letter, i) => input('Choice ' + letter, 'choice' + i, question.choices[i])).join('')}</div>
      <label class="field">Correct choice<select data-field="answer"><option value="">Select an answer</option>${letters.map(l => `<option ${question.answer === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : input('Correct answer (decimal or fraction)', 'answer', question.answer)}
      <div class="fields">${input('Skill (optional)', 'skill', question.skill)}${textarea('Answer explanation (optional)', 'explanation', question.explanation, 2)}</div></div></section></div>
      ${editId ? `<div class="import-strip"><p>Export the last saved version as an importable JSON file.</p><div class="actions">${button('Export JSON ↓', 'export', 'secondary small')}${button('Delete exam', 'delete', 'ghost small')}</div></div>` : ''}`);
}

function dialog(content, label) {
  const modal = document.createElement('dialog');
  modal.className = 'modal';
  modal.setAttribute('aria-label', label);
  modal.innerHTML = content;
  modal.addEventListener('close', () => modal.remove(), { once: true });
  app.append(modal);
  modal.showModal();
  return modal;
}
function importDialog() {
  dialog(`<div class="section-head"><div><p class="eyebrow">EXAM LIBRARY</p><h2>Import questions</h2></div>${button('✕', 'close', 'ghost small', 'aria-label="Close import"')}</div>
    <p>Upload a CSV or JSON file, or paste its contents below. Each file becomes an editable exam.</p>
    <label class="field">Choose a file<input id="import-file" type="file" accept=".csv,.json,text/csv,application/json"></label>
    <label class="field">Paste CSV or JSON<textarea id="import-text" rows="6" placeholder="section,module,minutes,prompt,a,b,c,d,answer"></textarea></label>
    <p id="import-error" class="notice error" role="alert" hidden></p>
    <div class="actions">${button('Import exam', 'import-confirm', 'primary')}${button('Download CSV template ↓', 'template', 'ghost small')}</div>`, 'Import questions');
}
async function importExams(modal, trigger) {
  const error = modal.querySelector('#import-error');
  const file = modal.querySelector('#import-file').files[0];
  const pasted = modal.querySelector('#import-text').value.trim();
  trigger.disabled = true;
  try {
    const source = pasted || (file && await file.text());
    if (!source) throw new Error('Choose a file or paste CSV or JSON to import.');
    const imported = parseImport(source, pasted ? '' : file.name);
    if (!modal.open || !modal.isConnected) return;
    exams = [...imported.map(exam => ({ ...exam, id: makeId() })), ...exams];
    save();
    modal.close();
    show('home');
    announce(`Imported ${imported.length === 1 ? imported[0].title : imported.length + ' exams'}.`);
  } catch (err) {
    error.hidden = false;
    error.textContent = err.message;
  } finally { trigger.disabled = false; }
}
function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function confirmAction(title, message, action, label) {
  dialog(`<h2>${escape(title)}</h2><p>${escape(message)}</p><div class="actions">${button('Cancel', 'close', 'secondary', 'autofocus')}${button(label, action, 'primary')}</div>`, title);
}


function startExam(exam) {
  if (attempt) {
    dialog(`<h2>Another exam is in progress</h2><p>Resume ${escape(attempt.exam.title)} or discard it before starting a new attempt.</p>
      <div class="actions">${button('Resume current exam', 'resume', 'secondary')}${button('Discard and start new', 'replace-attempt', 'primary', `data-id="${escape(exam.id)}"`)}</div>`, 'Exam in progress');
    return;
  }
  beginAttempt(exam);
}
function beginAttempt(exam) {
  attempt = {
    exam: structuredClone(exam), phase: 'ready', module: 0, question: 0, deadline: 0,
    responses: exam.modules.map(() => ({})), flags: exam.modules.map(() => ({})),
    crossed: exam.modules.map(() => ({})),
  };
  resetModuleTools();
  save();
  show('ready');
}
function resetModuleTools() {
  timerHidden = eliminating = readingGuide = false;
  lastWarning = '';
  resetMathTools();
}
const currentModule = () => attempt.exam.modules[attempt.module];
const currentKey = () => attempt.question;
const responses = () => attempt.responses[attempt.module];
const flags = () => attempt.flags[attempt.module];
const crossed = () => attempt.crossed[attempt.module];
const hasResponse = i => Boolean(String(responses()[i] ?? '').trim());

function resumeAttempt() {
  if (!attempt) return;
  if (attempt.deadline && Date.now() >= attempt.deadline &&
      ['test', 'module-review'].includes(attempt.phase)) finishModule();
  else show(attempt.phase);
}
function launchModule() {
  attempt.phase = 'test';
  attempt.deadline = Date.now() + currentModule().minutes * 60000;
  save();
  show('test');
}
function finishModule() {
  const previousSection = currentModule().section;
  attempt.module++;
  attempt.question = 0;
  if (attempt.module >= attempt.exam.modules.length) {
    result = { exam: attempt.exam, responses: attempt.responses, finished: Date.now() };
    history = [result, ...history].slice(0, 12);
    attempt = null;
    resultFilter = 'all';
    resetModuleTools();
    save();
    show('results');
    return;
  }
  const breakMinutes = attempt.exam.breakMinutes;
  const takeBreak = previousSection === 'rw' && currentModule().section === 'math' && breakMinutes > 0;
  attempt.phase = takeBreak ? 'break' : 'ready';
  attempt.deadline = takeBreak ? Date.now() + breakMinutes * 60000 : 0;
  resetModuleTools();
  save();
  show(attempt.phase);
}
function clockText() {
  const remaining = Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
  return Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
}
function clock() {
  if (!attempt) return;
  if (['test', 'module-review'].includes(view) && Date.now() >= attempt.deadline) {
    announce('Time is up. Your module has been submitted.');
    finishModule();
    return;
  }
  const clockNode = document.querySelector('#clock');
  if (!clockNode) return;
  const seconds = Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
  const threshold = currentModule().minutes > 5 ? 300 : 60;
  if (view === 'test' && seconds <= threshold && lastWarning !== 'warned') {
    lastWarning = 'warned';
    timerHidden = false;
    const toggle = app.querySelector('[data-action="timer"]');
    if (toggle) toggle.textContent = 'Hide';
    announce(seconds > 60 ? 'Five minutes or less remaining.' : 'One minute or less remaining.');
  }
  clockNode.classList.toggle('urgent', seconds <= 60 && view !== 'break');
  clockNode.textContent = timerHidden && view !== 'break' ? '–:––' : clockText();
}
function ready() {
  const m = currentModule();
  return shell(`<section class="panel flow-card"><p class="eyebrow">${escape(attempt.exam.title)}</p><h1>${sectionName[m.section]}</h1>
    <p class="lede">Module ${attempt.module + 1} of ${attempt.exam.modules.length} · ${m.questions.length} questions · ${m.minutes} minutes</p>
    <p>You can move between questions within this module, mark them for review, and change your answers before submitting. The timer keeps running if you leave this screen during the module.</p>
    <div class="actions">${button('Begin module →', 'launch', 'primary')}${button('Exit to library', 'home', 'ghost')}</div></section>`);
}
function breakPage() {
  return shell(`<section class="panel flow-card"><p class="eyebrow">SECTION BREAK</p><h1>Take a break.</h1>
    <p class="score-figure" id="clock" role="timer">${clockText()}</p>
    <p>Reading and Writing is complete. Math will begin when you’re ready.</p>
    <div class="actions">${button('Continue to Math →', 'end-break', 'primary')}${button('Back to library', 'home', 'ghost')}</div></section>`);
}
function imageMarkup(question) {
  return question.image ? `<img class="question-image" src="${escape(question.image)}" alt="${escape(question.imageAlt || 'Figure for this question')}" referrerpolicy="no-referrer">` : '';
}
function tiles() {
  return `<div class="legend"><span>● Answered</span><span>◇ Unanswered</span><span>⚑ Marked for review</span></div>
    <div class="question-grid">${currentModule().questions.map((_, i) => {
      const state = (hasResponse(i) ? 'answered' : '') + (flags()[i] ? ' flagged' : '') + (i === currentKey() ? ' current' : '');
      return button(i + 1 + (flags()[i] ? '<sup aria-hidden="true">⚑</sup>' : ''), 'jump', 'question-tile ' + state,
        `data-index="${i}" aria-label="Question ${i + 1}, ${hasResponse(i) ? 'answered' : 'unanswered'}${flags()[i] ? ', marked for review' : ''}"`);
    }).join('')}</div>`;
}
function reviewModule() {
  const m = currentModule();
  const answered = m.questions.filter((_, i) => hasResponse(i)).length;
  return shell(`<section class="panel flow-card"><div class="section-head"><div><p class="eyebrow">MODULE ${attempt.module + 1} · ${sectionName[m.section]}</p><h1>Review your answers</h1></div>
    <p id="clock" class="review-clock" role="timer">${clockText()}</p></div>
    <p>${answered} of ${m.questions.length} answered. Choose a question to return to it.</p>
    ${tiles()}<div class="actions">${button('Submit module →', 'submit-module', 'primary')}${button('Back to question', 'back-test', 'ghost')}</div></section>`);
}
function testPage() {
  const m = currentModule();
  const q = m.questions[attempt.question];
  const key = currentKey();
  const selected = responses()[key];
  const flagged = Boolean(flags()[key]);
  const isMC = q.choices.length > 0;
  const visual = q.passage || q.image;
  const sectionModule = attempt.exam.modules.slice(0, attempt.module + 1).filter(item => item.section === m.section).length;
  return `<div class="exam-shell">
    <header class="test-header"><div class="test-label"><strong>${sectionName[m.section]}</strong><span>Module ${sectionModule}</span></div>
    <div class="timer-box"><span id="clock" role="timer">${timerHidden ? '–:––' : clockText()}</span>${button(timerHidden ? 'Show' : 'Hide', 'timer', 'ghost small', 'aria-label="Toggle timer visibility"')}</div>
    <div class="test-tools">${m.section === 'math' ? button('Calculator', 'calculator', 'ghost small') + button('Reference', 'reference', 'ghost small') : ''}
    ${button('More ···', 'tools', 'ghost small', 'aria-haspopup="dialog"')}</div></header>
    <main id="main-content" class="test-main ${visual ? '' : 'no-passage'}">
    ${visual ? `<section class="test-passage" aria-label="Question context"><p class="eyebrow">${m.section === 'rw' ? 'READING PASSAGE' : 'QUESTION CONTEXT'}</p><div class="passage-text">${escape(q.passage)}</div>${imageMarkup(q)}</section>` : ''}
    <section class="test-question" aria-label="Question ${key + 1}"><div class="question-bar"><span class="number-tag">${key + 1}</span>
    ${button(flagged ? '⚑ Marked for review' : '⚐ Mark for review', 'flag', 'ghost small', `aria-pressed="${flagged}"`)}
    ${isMC ? button('ABC', 'elimination', 'ghost small eliminate-toggle', `aria-label="Toggle option eliminator" aria-pressed="${eliminating}"`) : ''}</div>
    <h1 class="prompt">${escape(q.prompt)}</h1>
    ${isMC ? `<div class="choice-list" role="group" aria-label="Answer choices">${q.choices.map((choice, i) => {
      const letter = letters[i];
      const removed = Boolean(crossed()[key]?.[letter]);
      return `<div class="choice-row ${removed ? 'crossed' : ''}">
        ${button(`<span class="letter">${letter}</span><span class="choice-text">${escape(choice)}</span>`, 'choose', `choice ${selected === letter ? 'selected' : ''}`,
          `data-letter="${letter}" aria-pressed="${selected === letter}" ${removed ? 'disabled' : ''}`)}
        ${eliminating ? button(removed ? '↶' : '×', 'cross', 'eliminate', `data-letter="${letter}" aria-label="${removed ? 'Restore' : 'Eliminate'} choice ${letter}"`) : ''}</div>`;
    }).join('')}</div>` : `<label class="field numeric">Your answer<input autocomplete="off" spellcheck="false" id="numeric-answer" value="${escape(selected)}" maxlength="100" aria-describedby="numeric-hint">
      <small id="numeric-hint">Enter a decimal, integer, or fraction such as 3/4.</small></label>`}
    </section></main>
    ${readingGuide ? '<div class="reading-guide" aria-hidden="true"></div>' : ''}
    <footer class="test-footer"><div class="test-wordmark">${brand}</div><div class="navigator">${button(`Question ${key + 1} of ${m.questions.length} <span aria-hidden="true">▴</span>`, 'navigator', 'secondary small', 'aria-haspopup="dialog"')}</div>
    <div class="test-controls">${button('Back', 'previous', 'secondary small', key === 0 ? 'disabled' : '')}
    ${button(key + 1 < m.questions.length ? 'Next' : 'Review', 'next', 'primary small')}</div></footer></div>`;
}
function navigateQuestion(index) {
  const m = currentModule();
  if (index < 0 || index >= m.questions.length) return;
  attempt.question = index;
  attempt.phase = 'test';
  save();
  show('test');
}
function goToReview() {
  attempt.phase = 'module-review';
  timerHidden = false;
  save();
  show('module-review');
}
function announce(message) {
  announcements.textContent = message;
}
function reviewResults() {
  const exam = result.exam;
  const rows = exam.modules.flatMap((m, mi) => m.questions.map((q, qi) => {
    const response = String(result.responses[mi][qi] ?? '').trim();
    return { q, m, mi, qi, response, correct: gradeAnswer(q, response) };
  }));
  const correct = rows.filter(row => row.correct).length;
  const sections = Object.keys(sectionName).filter(section => rows.some(row => row.m.section === section));
  const filtered = rows.filter(row => resultFilter === 'all' || (resultFilter === 'missed' ? !row.correct : row.m.section === resultFilter));
  return shell(`<section class="panel results-summary"><p class="eyebrow">PRACTICE COMPLETE</p><h1>${escape(exam.title)}</h1>
    <div class="score-figure">${correct}<span> / ${rows.length}</span></div><p>Correct answers · ${Math.round(correct / rows.length * 100)}% accuracy</p>
    <div class="score-grid">${sections.map(section => {
      const items = rows.filter(row => row.m.section === section);
      return `<div><strong>${sectionName[section]}</strong><span>${items.filter(row => row.correct).length} / ${items.length} correct</span></div>`;
    }).join('')}</div><div class="actions">${button('Back to exam library', 'home', 'primary')}</div></section>
    <section class="library"><div class="section-head"><h2>Answer review</h2>
    <label class="field">Filter<select id="result-filter"><option value="all">All questions</option><option value="missed" ${resultFilter === 'missed' ? 'selected' : ''}>Missed or skipped</option>${sections.map(section =>
      `<option value="${section}" ${resultFilter === section ? 'selected' : ''}>${sectionName[section]}</option>`).join('')}</select></label></div>
    <div class="review-list">${filtered.length ? filtered.map(({ q, m, mi, qi, response, correct: right }) => {
      const answer = value => q.choices.length && letters.includes(value) ? value + '. ' + q.choices[letters.indexOf(value)] : value;
      return `<details class="review-item"><summary><span>Module ${mi + 1} · Q${qi + 1} · ${escape(q.skill || sectionName[m.section])}</span><span class="badge ${right ? 'correct' : 'incorrect'}">${right ? 'Correct' : response ? 'Incorrect' : 'Skipped'}</span></summary>
      <div class="review-content">${q.passage ? `<p class="passage-text">${escape(q.passage)}</p>` : ''}${imageMarkup(q)}
      <p class="prompt">${escape(q.prompt)}</p>${q.choices.length ? `<ol type="A">${q.choices.map(c => `<li>${escape(c)}</li>`).join('')}</ol>` : ''}
      <p><strong>Your answer:</strong> ${escape(response ? answer(response) : 'Skipped')}<br><strong>Correct answer:</strong> ${escape(answer(q.answer))}</p>
      ${q.explanation ? `<p class="passage-text">${escape(q.explanation)}</p>` : ''}</div></details>`;
    }).join('') : '<p class="notice">No questions match this filter.</p>'}</div></section>`);
}


const views = { home, builder, ready, break: breakPage, test: testPage, 'module-review': reviewModule, results: reviewResults };
function show(next, focusAction, focusAttributes = {}) {
  const changed = view !== next;
  const keepPosition = !changed && next === 'test' && focusAction;
  const panels = ['.test-passage', '.test-question'];
  const positions = keepPosition ? panels.map(selector => app.querySelector(selector)?.scrollTop ?? 0) : [];
  view = next;
  app.innerHTML = views[view]();
  if (keepPosition) panels.forEach((selector, i) => {
    const panel = app.querySelector(selector);
    if (panel) panel.scrollTop = positions[i];
  });
  if (changed) window.scrollTo(0, 0);
  if (focusAction) {
    const target = [...app.querySelectorAll('[data-action]')].find(node =>
      node.dataset.action === focusAction && Object.entries(focusAttributes).every(([k, v]) => node.dataset[k] === v));
    target?.focus({ preventScroll: true });
  } else if (changed) {
    const heading = app.querySelector('main h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }
  clock();
}
function storeDraft() {
  const error = document.querySelector('#builder-error');
  try {
    const updated = validateExam({ ...draft, id: editId ?? makeId() });
    exams = editId ? exams.map(item => item.id === editId ? updated : item) : [updated, ...exams];
    save();
    show('home');
    announce('Exam saved.');
  } catch (err) {
    error.hidden = false;
    error.textContent = err.message;
    error.scrollIntoView({ block: 'nearest' });
  }
}
const getExam = id => exams.find(exam => exam.id === id) ?? (id === EXAMPLE_EXAM.id ? EXAMPLE_EXAM : null);
function mutateDraft(action, index, direction) {
  const m = activeModule();
  switch (action) {
    case 'module-edit': editingModule = index; editingQuestion = 0; break;
    case 'question-edit': editingQuestion = index; break;
    case 'add-module': {
      const section = m.section === 'math' || draft.modules.filter(item => item.section === 'rw').length >= 2 ? 'math' : 'rw';
      draft.modules.push({ section, minutes: section === 'math' ? 35 : 32, questions: [emptyQuestion()] });
      editingModule = draft.modules.length - 1;
      editingQuestion = 0;
      break;
    }
    case 'remove-module':
      draft.modules.splice(editingModule, 1);
      editingModule = Math.min(editingModule, draft.modules.length - 1);
      editingQuestion = 0;
      break;
    case 'move-module': {
      const [moved] = draft.modules.splice(editingModule, 1);
      editingModule += direction;
      draft.modules.splice(editingModule, 0, moved);
      break;
    }
    case 'add-question':
      m.questions.push(emptyQuestion());
      editingQuestion = m.questions.length - 1;
      break;
    case 'remove-question':
      m.questions.splice(editingQuestion, 1);
      editingQuestion = Math.min(editingQuestion, m.questions.length - 1);
      break;
    case 'move-question': {
      const [moved] = m.questions.splice(editingQuestion, 1);
      editingQuestion += direction;
      m.questions.splice(editingQuestion, 0, moved);
      break;
    }
  }
  const moduleAction = action.includes('module');
  show('builder', moduleAction ? 'module-edit' : 'question-edit', { index: String(moduleAction ? editingModule : editingQuestion) });
}

const draftActions = new Set(['module-edit', 'question-edit', 'add-module', 'remove-module', 'move-module', 'add-question', 'remove-question', 'move-question']);
const activeTimedView = () => attempt && ['test', 'module-review'].includes(view);
app.addEventListener('click', event => {
  const trigger = event.target.closest('button[data-action]');
  if (!trigger || trigger.disabled) return;
  const { action, id, index, letter, dir } = trigger.dataset;
  const modal = trigger.closest('dialog');
  if (activeTimedView() && Date.now() >= attempt.deadline) {
    clock();
    return;
  }
  if (draftActions.has(action)) {
    mutateDraft(action, Number(index), Number(dir));
    return;
  }
  switch (action) {
    case 'home': show('home'); break;
    case 'close': modal?.close(); break;
    case 'import': importDialog(); break;
    case 'import-confirm': void importExams(modal, trigger); break;
    case 'template': download(templateCsv, 'module-question-template.csv', 'text/csv;charset=utf-8'); break;
    case 'new': openBuilder(null); break;
    case 'edit': { const exam = getExam(id); if (exam) openBuilder(exam, exam === EXAMPLE_EXAM); break; }
    case 'cancel-edit': confirmAction('Leave the editor?', 'Unsaved edits will be discarded.', 'discard-edit', 'Discard edits'); break;
    case 'discard-edit': show('home'); break;
    case 'save': storeDraft(); break;
    case 'export': {
      const exam = getExam(editId);
      const filename = exam.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'module-exam';
      download(JSON.stringify(exam, null, 2), filename + '.json', 'application/json');
      break;
    }
    case 'delete': confirmAction('Delete this exam?', 'This removes the saved exam from this browser. Previous attempts stay in your results.', 'confirm-delete', 'Delete exam'); break;
    case 'confirm-delete': exams = exams.filter(exam => exam.id !== editId); save(); show('home'); break;
    case 'start': { const exam = getExam(id); if (exam) startExam(exam); break; }
    case 'replace-attempt': { const exam = getExam(id); if (exam) beginAttempt(exam); break; }
    case 'resume': resumeAttempt(); break;
    case 'launch': launchModule(); break;
    case 'end-break': attempt.phase = 'ready'; attempt.deadline = 0; save(); show('ready'); break;
    case 'timer': timerHidden = !timerHidden; trigger.textContent = timerHidden ? 'Show' : 'Hide'; clock(); break;
    case 'calculator': case 'reference': openMathTool(action); break;
    case 'tools': dialog(`<h2>Testing tools</h2><div class="actions">${button(readingGuide ? 'Hide reading guide' : 'Show reading guide', 'guide', 'secondary')}
      ${button('Exit to library', 'home', 'ghost')}${button('Close', 'close', 'ghost')}</div><p>The timer continues running while you are away.</p>`, 'Testing tools'); break;
    case 'guide': readingGuide = !readingGuide; show('test', 'tools'); break;
    case 'navigator': dialog(`<h2>Question navigator</h2>${tiles()}<div class="actions">${button('Review module', 'module-review', 'secondary')}${button('Close', 'close', 'ghost')}</div>`, 'Question navigator'); break;
    case 'module-review': goToReview(); break;
    case 'back-test': navigateQuestion(currentKey()); break;
    case 'jump': navigateQuestion(Number(index)); break;
    case 'previous': navigateQuestion(currentKey() - 1); break;
    case 'next':
      if (currentKey() + 1 === currentModule().questions.length) goToReview();
      else navigateQuestion(currentKey() + 1);
      break;
    case 'flag': flags()[currentKey()] = !flags()[currentKey()]; save(); show('test', 'flag'); break;
    case 'elimination': eliminating = !eliminating; show('test', 'elimination'); break;
    case 'choose':
      responses()[currentKey()] = letter;
      save();
      show('test', 'choose', { letter });
      break;
    case 'cross': {
      const key = currentKey();
      const options = crossed()[key] ??= {};
      options[letter] = !options[letter];
      if (options[letter] && responses()[key] === letter) delete responses()[key];
      save();
      show('test', 'cross', { letter });
      break;
    }
    case 'submit-module': {
      const unanswered = currentModule().questions.filter((_, i) => !hasResponse(i)).length;
      confirmAction('Submit this module?', (unanswered ? `${unanswered} unanswered. ` : '') + 'Your answers will be locked when you submit.', 'confirm-submit', 'Submit module');
      break;
    }
    case 'confirm-submit': finishModule(); break;
    case 'result': result = history[Number(index)]; resultFilter = 'all'; show('results'); break;
  }
});

app.addEventListener('input', event => {
  const el = event.target;
  if (el.id === 'numeric-answer' && activeTimedView()) {
    if (Date.now() >= attempt.deadline) { clock(); return; }
    responses()[currentKey()] = el.value;
    save();
  }
  if (view !== 'builder' || !el.dataset.field || el.matches('select')) return;
  const field = el.dataset.field;
  if (field === 'title') draft.title = el.value;
  else if (field === 'breakMinutes') draft.breakMinutes = el.value;
  else if (field === 'minutes') activeModule().minutes = el.value;
  else if (field.startsWith('choice')) activeQuestion().choices[Number(field.slice(6))] = el.value;
  else activeQuestion()[field] = el.value;
});

app.addEventListener('change', event => {
  const el = event.target;
  if (el.id === 'result-filter') {
    resultFilter = el.value;
    show('results');
    document.querySelector('#result-filter')?.focus();
  }
  if (view !== 'builder' || !el.matches('select[data-field]')) return;
  const field = el.dataset.field;
  if (field === 'answer') activeQuestion().answer = el.value;
  else {
    if (field === 'section') activeModule().section = el.value;
    if (field === 'type') {
      activeQuestion().choices = el.value === 'mc' ? ['', '', '', ''] : [];
      activeQuestion().answer = '';
    }
    show('builder');
    app.querySelector(`select[data-field="${field}"]`)?.focus();
  }
});

window.addEventListener('focus', clock);
setInterval(clock, 250);
show('home');
