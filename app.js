import { DIFFICULTIES, EXAMPLE_EXAM, gradeAnswer, parseImport, templateCsv, validateExam } from './data.js';
import { openMathTool, resetMathTools } from './calculator.js';
import { icon, numericDirections } from './exam-ui.js';
import { MATH_QUESTIONS } from './math-bank.js';
import { RW_QUESTIONS } from './rw-bank.js';
import { customExam, dueItems, filterPool, importHistory, nextPracticeItem, normalizeFilters, questionPool, recordAnswer, recordModule, studyDay, studyState, timedExam, topicKey } from './practice.js';
import { createQuestionText } from './question-text.js';
import { createPracticeViews } from './practice-ui.js';
import { revealBuilderError } from './builder-ui.js';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { createAccountSync, requestApi } from './account-sync.js';
import { loadClerk } from './clerk-client.js';

const app = document.querySelector('#app');
const announcements = document.querySelector('#announcements');
const storageKey = 'module.sat-practice.v1';
const accountChangeKey = 'module.sat-account.changed';
const saved = load();
let exams = saved.exams ?? [];
let attempt = saved.attempt ?? null;
let history = saved.history ?? [];
let study = studyState(saved.study);
let account = null;
let accountSync = null;
let authAvailable = false;
let authBusy = false;
let publishableKey;
let clerk;
let clerkSessionChanged = false;
let accountRequest = 0;
let transferableGuest;
const builtIn = { rw: RW_QUESTIONS, math: MATH_QUESTIONS };
const starterBank = { modules: Object.entries(builtIn).map(([section, questions]) => ({ section, questions })) };
const defaultBanks = [starterBank, ...__DEFAULT_QUESTION_BANK__];
const defaultPool = questionPool(defaultBanks);
let poolCache;
let studyFilters = study.filters;
let generatedQuestionCount = 20;
let drillMode = 'free';
let replacementExam;
let view = 'boot';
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
let testPopover = '';
let splitPosition = 50;
let notesOpen = false;
let lineReader = { x: 0, y: 64 };
let lastWarning = '';
const letters = ['A', 'B', 'C', 'D'];
const sectionName = { rw: 'Reading and Writing', math: 'Math' };

function load() {
  try { return JSON.parse(localStorage.getItem(storageKey)) ?? {}; }
  catch { return {}; }
}
function save() {
  const snapshot = { exams, attempt, history, study };
  if (accountSync) {
    transferableGuest = undefined;
    accountSync.queue(snapshot);
    return;
  }
  try { localStorage.setItem(storageKey, JSON.stringify(snapshot)); }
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
const questionText = createQuestionText(escape);
const studyViews = createPracticeViews({ button, escape, imageMarkup, icon, questionText });
const accountButton = () => authAvailable ? button(account ? 'Account' : 'Sign in', 'account', 'secondary small account-button') : '';
const shell = content => `<header class="shell-header"><div class="shell-inner">
  <button type="button" class="brand" data-action="home" aria-label="Module home">${brand}</button>
  <nav class="shell-nav" aria-label="Main navigation">${button('Exam library', 'home', 'ghost small')}${button('Import questions', 'import', 'secondary small')}${accountButton()}</nav>
  </div></header><main class="page" id="main-content">${storageWarning ? `<p class="notice">${escape(storageWarning)}</p>` : ''}${content}</main>
  <footer class="site-footer"><span>Module · Independent SAT practice</span><span>${account ? 'Account progress and exams sync when online' : 'Exams and results saved in this browser'}</span></footer>`;

function libraryFrame(content) {
  return `<div class="library-shell"><header class="library-header"><button type="button" class="brand" data-action="home" aria-label="Module home">${brand}</button>
    <nav class="library-header-actions" aria-label="Practice navigation">${button('Practice', 'home', 'ghost small', view === 'home' ? 'aria-current="page"' : '')}${button('Progress', 'progress', 'ghost small', view === 'progress' ? 'aria-current="page"' : '')}${button('Import questions', 'import', 'ghost small')}${accountButton()}</nav></header>
    <main class="library-main" id="main-content">${storageWarning ? `<p class="notice">${escape(storageWarning)}</p>` : ''}${content}</main>
    <footer class="library-footer">Module · Independent SAT practice</footer></div>`;
}
function home() {
  const examCards = exams.map(exam => `<article class="library-card">
    ${icon('exam')}<h3>${escape(exam.title)}</h3>
    <p>${count(exam)} questions · ${exam.modules.length} modules · ${duration(exam)} min</p>
    <div class="actions">${button('Start exam', 'start', 'primary small', `data-id="${escape(exam.id)}"`)}
    ${button('Edit', 'edit', 'ghost small', `data-id="${escape(exam.id)}"`)}</div></article>`).join('');
  const results = history.map((item, index) => `<article class="library-card">${icon('exam')}<h3>${escape(item.exam.title)}</h3>
    <p>${escape(new Date(item.finished).toLocaleDateString())}</p>
    <div class="actions">${button('View results', 'result', 'secondary small', `data-index="${index}"`)}</div></article>`).join('');
  return libraryFrame(`${studyViews.overview(study, dueItems(studyPool(), study.records).length)}<section class="library-section"><div class="library-heading"><h2>Your Tests</h2>${button('Create test', 'new', 'secondary small')}</div>
    <div class="library-cards">
    ${attempt ? `<article class="library-card library-resume">${icon('stopwatch')}<h3>${escape(attempt.exam.title)}</h3>
      <p>In progress · Module ${attempt.module + 1} of ${attempt.exam.modules.length}</p><div class="actions">${button('Resume exam', 'resume', 'primary small')}</div></article>` : ''}
    ${examCards || (!attempt ? '<article class="library-card library-empty"><h3>You have no custom tests</h3><p>Import your questions or build an exam from scratch.</p></article>' : '')}</div>
    </section>
    <section class="library-section"><div class="library-heading"><h2>Practice and Prepare</h2></div><div class="library-cards">
      <article class="library-card">${icon('exam')}<h3>Test Preview</h3><p>${count(EXAMPLE_EXAM)} sample questions · ${duration(EXAMPLE_EXAM)} min</p>
      <div class="actions">${button('Start exam', 'start', 'primary small', `data-id="${escape(EXAMPLE_EXAM.id)}"`)}${button('Customize', 'edit', 'ghost small', `data-id="${escape(EXAMPLE_EXAM.id)}"`)}</div></article>
      <article class="library-card">${icon('upload')}<h3>Import Questions</h3><p>Upload or paste a CSV or JSON question bank.</p>
      <div class="actions">${button('Import', 'import', 'secondary small', 'aria-label="Import questions"')}${button('CSV template', 'template', 'ghost small')}</div></article>
    </div></section>
    ${history.length ? `<section class="library-section"><div class="library-heading"><h2>Past Practice</h2></div><div class="library-cards">${results}</div></section>` : ''}`);
}

function studyPool() {
  if (poolCache?.exams !== exams || poolCache.history !== history) {
    poolCache = { exams, history, items: exams.length || history.length
      ? questionPool([...defaultBanks, ...exams, ...history.map(item => item.exam)])
      : defaultPool };
  }
  return poolCache.items;
}

function updateStudyOverview() {
  if (view !== 'home') return;
  const done = study.days[studyDay()] ?? 0;
  const due = dueItems(studyPool(), study.records).length;
  app.querySelector('[data-today-count]').textContent = done;
  app.querySelector('.goal-card progress').value = Math.min(done, study.goal);
  app.querySelector('[data-due-count]').textContent = due;
  app.querySelector('[data-action="study-review"]').disabled = !due && !study.reviewSession?.item;
}

const sessionKey = () => drillMode === 'review' ? 'reviewSession' : 'session';
const drillSession = () => study[sessionKey()];
const drillPool = () => drillMode === 'review' ? studyPool() : filterPool(studyPool(), study.filters);

function nextDrill() {
  const session = drillSession();
  if (!session) return;
  const previous = session.item;
  if (previous) session.recent = [...session.recent, previous.key].slice(-3);
  session.item = nextPracticeItem(drillPool(), study.records, session.recent, drillMode === 'review');
  if (previous?.section !== session.item?.section) resetMathTools();
  session.checked = false;
  session.response = '';
  if (!session.item) study[sessionKey()] = null;
  save();
  show('drill');
  app.querySelector('#drill-prompt')?.focus();
}

function startDrill(mode, filters = {}) {
  drillMode = mode;
  if (mode === 'free') study.filters = filters;
  if (mode === 'review' && drillSession()?.item) { show('drill'); return; }
  study[sessionKey()] = { mode, item: null, recent: [], checked: false, response: '', answered: 0 };
  nextDrill();
}

function openStudySetup(filters) {
  const normalized = normalizeFilters(filters);
  const selected = new Set(normalized.topics);
  const topics = studyPool().flatMap(item => {
    const key = topicKey(item.section, item.skill);
    return selected.has(key) || selected.has(topicKey('*', item.skill)) ? [key] : [];
  });
  studyFilters = { ...normalized, topics: [...new Set(topics)] };
  show('study-setup');
}

function updateTopics(form) {
  const checkboxes = [...form.querySelectorAll('[name="topics"]')];
  const displayed = new Set(checkboxes.map(input => input.value));
  studyFilters.topics = [...studyFilters.topics.filter(key => !displayed.has(key)), ...checkboxes.filter(input => input.checked).map(input => input.value)];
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
  return shell(`<div class="section-head"><h1>${editId ? 'Edit test' : 'Create a test'}</h1>
    <div class="actions">${button('Cancel', 'cancel-edit', 'ghost small')}${button('Save test', 'save', 'primary')}</div></div>
    <div class="panel fields">${input('Test title', 'title', draft.title, 'required maxlength="160"')}${input('Section break (minutes)', 'breakMinutes', draft.breakMinutes, 'type="number" min="0" max="60" step="any"')}</div>
    <p id="builder-error" class="notice error" role="alert" tabindex="-1" hidden></p>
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
      ${textarea('Question prompt', 'prompt', question.prompt, 2)}
      <label class="field">Response type<select data-field="type"><option value="mc">Multiple choice</option><option value="numeric" ${isMC ? '' : 'selected'}>Numeric response</option></select></label>
      ${isMC ? `<div class="fields editor-options">${letters.map((letter, i) => input('Choice ' + letter, 'choice' + i, question.choices[i])).join('')}</div>
      <label class="field">Correct choice<select data-field="answer"><option value="">Select an answer</option>${letters.map(l => `<option ${question.answer === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : input('Correct answer (decimal or fraction)', 'answer', question.answer)}
      ${textarea('Passage or context (optional)', 'passage', question.passage, 3)}
      ${input('Image URL or image data URI (optional)', 'image', question.image)}
      ${input('Image description (optional)', 'imageAlt', question.imageAlt)}
      <div class="fields">${input('Skill (optional)', 'skill', question.skill)}<label class="field">Difficulty<select data-field="difficulty"><option value="">Unrated</option>${DIFFICULTIES.map(level => `<option value="${level}" ${question.difficulty === level ? 'selected' : ''}>${level[0].toUpperCase() + level.slice(1)}</option>`).join('')}</select></label></div>
      ${textarea('Answer explanation (optional)', 'explanation', question.explanation, 2)}</div></section></div>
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

function useSnapshot(snapshot = {}) {
  exams = snapshot.exams ?? [];
  attempt = snapshot.attempt ?? null;
  history = snapshot.history ?? [];
  study = studyState(snapshot.study);
  studyFilters = study.filters;
  draft = editId = result = replacementExam = undefined;
  storageWarning = '';
  resetModuleTools();
  if (importHistory(study, history) && history.length) save();
  show('home');
}

function hasGuestProgress(guest) {
  return guest.exams?.length || guest.attempt || guest.history?.length || guest.study?.session
    || (guest.study && (guest.study.goal !== 15 || Object.keys(guest.study.records ?? {}).length));
}

function updateSyncStatus() {
  const state = accountSync?.status();
  const message = {
    saved: 'Saved to your account.', saving: 'Syncing your changes…',
    pending: 'Changes are waiting to sync on this device.', conflict: 'Another device saved changes. Choose which progress to keep.',
    expired: 'Your session changed. Sign in again to continue syncing.', large: 'This snapshot is too large to sync. Remove large embedded images from your exams and try again.',
  }[state];
  const status = app.querySelector('[data-sync-status]');
  if (status) status.textContent = message ?? '';
  for (const node of app.querySelectorAll('[data-sync-visible]')) node.hidden = !node.dataset.syncVisible.split(' ').includes(state);
}

function accountDialog() {
  const close = button('Close', 'close', 'ghost small');
  if (!account) {
    const passkeys = browserSupportsWebAuthn();
    const clerkActions = publishableKey ? `<div class="actions account-actions">${button('Continue with Clerk', 'clerk-login', 'primary')}</div>` : '';
    const legacy = passkeys ? publishableKey
      ? `<details class="account-register"><summary>Already have a Module passkey?</summary><div class="actions">${button('Use existing passkey', 'account-login', 'secondary')}</div></details>`
      : `<div class="actions account-actions">${button('Sign in with a passkey', 'account-login', 'primary')}</div>
      <form data-account-form="register" class="account-register"><h3>New to Module?</h3>
        <label class="field" for="account-name">Display name<input id="account-name" name="name" maxlength="60" autocomplete="nickname" required></label>
        <button type="submit" class="btn secondary">Create account with a passkey</button></form>`
      : '';
    dialog(`<div class="section-head"><h2>Sign in to Module</h2>${close}</div>
      <p>${publishableKey || passkeys ? 'Sync your tests and practice progress across devices.' : 'This browser does not support passkeys. You can still practice as a guest.'}</p>
      ${clerkActions}${legacy}
      <p data-account-error class="notice error" role="alert" hidden></p>`, 'Sign in to Module');
    return;
  }
  dialog(`<div class="section-head"><h2>Your account</h2>${close}</div><p class="account-name">${escape(account.name)}</p>
    <p data-sync-status role="status"></p><p data-account-error class="notice error" role="alert" hidden></p>
    ${transferableGuest ? `<p>You have guest progress in this browser. You can copy it to your account.</p>${button('Copy guest progress', 'account-import', 'primary')}` : ''}
    <div class="actions account-actions">${button('Retry sync', 'account-retry', 'secondary', 'data-sync-visible="pending large" hidden')}
    ${button('Keep this device’s progress', 'account-keep', 'primary', 'data-sync-visible="conflict" hidden')}
    ${button('Use account progress', 'account-remote', 'secondary', 'data-sync-visible="conflict" hidden')}
    ${button('Sign in again', account.clerk ? 'clerk-login' : 'account-login', 'primary', 'data-sync-visible="expired" hidden')}
    ${button('Sign out', 'account-logout', 'ghost')}</div>`, 'Your account');
  updateSyncStatus();
}

async function openAccount(user, offerImport = false, getToken) {
  const request = ++accountRequest;
  const guest = load();
  const remote = await requestApi('/api/profile', { accountId: user.id, getToken });
  if (request !== accountRequest) return;
  accountSync?.dispose();
  account = user;
  accountSync = createAccountSync({ userId: user.id, remote, getToken, onChange: updateSyncStatus });
  const snapshot = accountSync.getSnapshot();
  transferableGuest = !snapshot && hasGuestProgress(guest) ? guest : undefined;
  useSnapshot(snapshot ?? {});
  if (offerImport && transferableGuest) accountDialog();
  void accountSync.flush();
}

function openGuest() {
  accountRequest++;
  accountSync?.dispose();
  accountSync = account = null;
  transferableGuest = undefined;
  useSnapshot(load());
}

function announceAccountChange() {
  try { localStorage.setItem(accountChangeKey, makeId()); } catch { /* Session still applies to this tab. */ }
}

async function restoreClerkAccount(offerImport = false) {
  const user = clerk?.user;
  const session = clerk?.session;
  if (!user || !session || !clerk.isSignedIn) {
    if (account?.clerk) openGuest();
    return false;
  }
  const id = `clerk:${user.id}`;
  if (account?.id === id) return true;
  if (account) openGuest();
  const getToken = async () => {
    const current = clerk.session;
    if (!current || clerk.user?.id !== user.id) return null;
    const token = await current.getToken();
    return clerk.session?.id === current.id && clerk.user?.id === user.id ? token : null;
  };
  await openAccount({ id, name: user.fullName || user.primaryEmailAddress?.emailAddress || 'Module member', clerk: true }, offerImport, getToken);
  if (account?.id === id) {
    clerk.closeSignIn();
    clerk.closeSignUp();
  }
  return true;
}

async function connectClerk() {
  if (clerk) return clerk;
  const loaded = await loadClerk(publishableKey);
  if (clerk) return clerk;
  clerk = loaded;
  let observedSession = clerk.session?.id;
  clerk.addListener(({ session }) => {
    if (observedSession === session?.id) return;
    observedSession = session?.id;
    accountRequest++;
    clerkSessionChanged = true;
    if (!authBusy) applyClerkSessionChange();
  }, { skipInitialEmit: true });
  return clerk;
}

function applyClerkSessionChange() {
  if (!clerkSessionChanged) return;
  clerkSessionChanged = false;
  void restoreClerkAccount(true).catch(() => announce('Sign-in could not open your account. Try again.'));
}

async function reopenSession() {
  if (authBusy || account?.clerk || !/^https?:$/.test(location.protocol)) return;
  const { user, clerkPublishableKey } = await requestApi('/api/auth/session');
  authAvailable = true;
  publishableKey = clerkPublishableKey;
  if (publishableKey) {
    try {
      await connectClerk();
      if (await restoreClerkAccount()) return;
    } catch {
      if (clerk?.isSignedIn) return;
    }
  }
  if (user && user.id !== account?.id) await openAccount(user);
  else if (!user && account) openGuest();
}

async function runAccountAction(modal, action) {
  if (authBusy) return;
  authBusy = true;
  const errorNode = modal.querySelector('[data-account-error]');
  errorNode.hidden = true;
  const buttons = [...modal.querySelectorAll('button')];
  buttons.forEach(control => { control.disabled = true; });
  try {
    await action();
  } catch (error) {
    if (modal.isConnected) {
      errorNode.textContent = error.name === 'NotAllowedError' || error.name === 'WebAuthnError'
        ? 'The passkey request did not finish. Try again on this device or choose another passkey.' : error.message;
      errorNode.hidden = false;
    }
  } finally {
    authBusy = false;
    buttons.forEach(control => { control.disabled = false; });
    updateSyncStatus();
    applyClerkSessionChange();
  }
}

async function authenticate(mode, name) {
  const endpoint = `/api/auth/${mode}`;
  const { options } = await requestApi(`${endpoint}/options`, { method: 'POST', body: mode === 'register' ? { name } : {} });
  const response = mode === 'register' ? await startRegistration({ optionsJSON: options }) : await startAuthentication({ optionsJSON: options });
  const { user } = await requestApi(`${endpoint}/verify`, { method: 'POST', body: response });
  await openAccount(user, true);
  announceAccountChange();
  announce(`Signed in as ${user.name}.`);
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
    replacementExam = exam;
    dialog(`<h2>Another exam is in progress</h2><p>Resume ${escape(attempt.exam.title)} or discard it before starting a new attempt.</p>
      <div class="actions">${button('Resume current exam', 'resume', 'secondary')}${button('Discard and start new', 'replace-attempt', 'primary')}</div>`, 'Exam in progress');
    return;
  }
  beginAttempt(exam);
}
function beginAttempt(exam) {
  replacementExam = undefined;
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
  timerHidden = eliminating = readingGuide = notesOpen = false;
  testPopover = '';
  splitPosition = 50;
  lineReader = { x: 0, y: 64 };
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
  if (!attempt) { show('home'); return; }
  resetModuleTools();
  if (attempt.deadline && Date.now() >= attempt.deadline &&
      ['test', 'module-review'].includes(attempt.phase)) finishModule({ answeredAt: attempt.deadline });
  else show(attempt.phase);
}
function launchModule() {
  attempt.phase = 'test';
  attempt.deadline = Date.now() + currentModule().minutes * 60000;
  save();
  show('test');
}
function finishModule({ background = false, answeredAt = Date.now() } = {}) {
  const previousSection = currentModule().section;
  for (let index = attempt.trackedModules ?? 0; index <= attempt.module; index++) {
    recordModule(study, attempt.exam.modules[index], attempt.responses[index], answeredAt);
  }
  attempt.trackedModules = attempt.module + 1;
  attempt.module++;
  attempt.question = 0;
  if (attempt.module >= attempt.exam.modules.length) {
    const completed = { exam: attempt.exam, responses: attempt.responses, finished: answeredAt };
    history = [completed, ...history].slice(0, 12);
    attempt = null;
    save();
    if (background) {
      if (view === 'home' && !app.querySelector('dialog[open]')) show('home');
    } else {
      result = completed;
      resultFilter = 'all';
      resetModuleTools();
      show('results');
    }
    return;
  }
  const breakMinutes = attempt.exam.breakMinutes;
  const takeBreak = previousSection === 'rw' && currentModule().section === 'math' && breakMinutes > 0;
  attempt.phase = takeBreak ? 'break' : 'ready';
  attempt.deadline = takeBreak ? Date.now() + breakMinutes * 60000 : 0;
  if (!background) resetModuleTools();
  save();
  if (!background) show(attempt.phase);
  else if (view === 'home' && !app.querySelector('dialog[open]')) show('home');
}
function clockText() {
  const remaining = Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
  return Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
}
function clock() {
  if (view === 'boot' || !attempt) return;
  if (['test', 'module-review'].includes(attempt.phase) && Date.now() >= attempt.deadline) {
    announce('Time is up. Your module has been submitted.');
    finishModule({ background: !activeTimedView(), answeredAt: attempt.deadline });
    return;
  }
  const clockNode = document.querySelector('#clock');
  if (!clockNode) return;
  const seconds = Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
  const threshold = currentModule().minutes > 5 ? 300 : 60;
  if (activeTimedView() && seconds <= threshold && lastWarning !== 'warned') {
    lastWarning = 'warned';
    timerHidden = false;
    const toggle = app.querySelector('[data-action="timer"]');
    if (toggle) toggle.textContent = 'Hide';
    announce(seconds > 60 ? 'Five minutes or less remaining.' : 'One minute or less remaining.');
  }
  clockNode.classList.toggle('urgent', seconds <= threshold && view !== 'break');
  if (timerHidden && view !== 'break') {
    if (!clockNode.firstElementChild) clockNode.innerHTML = icon('stopwatch');
  } else {
    clockNode.textContent = clockText();
  }
}
function ready() {
  const m = currentModule();
  return libraryFrame(`<section class="transition-screen"><h1>${sectionName[m.section]}</h1>
    <div class="transition-card"><p><strong>${escape(attempt.exam.title)}</strong></p>
    <p>Module ${attempt.module + 1} of ${attempt.exam.modules.length} · ${m.questions.length} questions · ${m.minutes} minutes</p>
    <p>You can move between questions within this module, mark them for review, and change your answers before submitting. The timer keeps running if you leave this screen during the module.</p>
    <div class="actions">${button('Begin module', 'launch', 'primary')}${button('Exit to library', 'home', 'ghost')}</div></div></section>`);
}
function breakPage() {
  return libraryFrame(`<section class="transition-screen"><h1>Take a Break</h1>
    <div class="transition-card break-card"><p>Reading and Writing is complete. In practice, you can resume early.</p>
    <p class="break-clock" id="clock" role="timer">${clockText()}</p>
    <div class="actions">${button('Resume Testing', 'end-break', 'primary')}${button('Back to library', 'home', 'ghost')}</div></div></section>`);
}
function imageMarkup(question) {
  return question.image ? `<img class="question-image" src="${escape(question.image)}" alt="${escape(question.imageAlt || 'Figure for this question')}" referrerpolicy="no-referrer">` : '';
}
function tiles(showCurrent = false) {
  return `<div class="legend">${showCurrent ? '<span>' + icon('pin') + ' Current</span>' : ''}<span><i class="legend-unanswered"></i> Unanswered</span><span>${icon('bookmark')} For Review</span></div>
    <div class="question-grid">${currentModule().questions.map((_, i) => {
      const current = showCurrent && i === currentKey();
      const state = (hasResponse(i) ? 'answered' : '') + (flags()[i] ? ' flagged' : '') + (current ? ' current' : '');
      return button(String(i + 1) + (flags()[i] ? icon('bookmark') : '') + (current ? icon('pin') : ''), 'jump', 'question-tile ' + state,
        `data-index="${i}" aria-label="Question ${i + 1}, ${hasResponse(i) ? 'answered' : 'unanswered'}${flags()[i] ? ', marked for review' : ''}"`);
    }).join('')}</div>`;
}

function questionAnnotation(create = false) {
  if (!create) return attempt.annotations?.[attempt.module]?.[currentKey()];
  const module = (attempt.annotations ??= {})[attempt.module] ??= {};
  return module[currentKey()] ??= { note: '', highlights: [] };
}
function annotatedText(value, part) {
  const highlights = (questionAnnotation()?.highlights ?? []).filter(item => item.part === part);
  let cursor = 0;
  let html = '';
  for (const { start, end } of highlights) {
    html += escape(value.slice(cursor, start)) + '<mark>' + escape(value.slice(start, end)) + '</mark>';
    cursor = end;
  }
  return html + escape(value.slice(cursor));
}
function notesPane() {
  const annotation = questionAnnotation();
  return `<aside class="notes-popover" aria-label="Highlights and Notes"><div class="popover-head"><strong>Highlights &amp; Notes</strong>
    ${button(icon('close'), 'notes', 'popover-close', 'aria-label="Close highlights and notes"')}</div>
    <p>Select text in the passage or question to highlight it.</p>
    <div class="notes-actions">${button('Highlight', 'highlight', 'secondary small')}
    ${annotation?.highlights.length ? button('Clear highlights', 'clear-highlights', 'ghost small') : ''}</div>
    <p class="notes-status" aria-live="polite"></p>
    <label class="field">Note for this question<textarea id="question-note" rows="4" maxlength="1500">${escape(annotation?.note)}</textarea></label></aside>`;
}

const testSection = () => currentModule().section === 'rw' ? 'I' : 'II';
const sectionModuleNumber = () => attempt.exam.modules.slice(0, attempt.module + 1).filter(item => item.section === currentModule().section).length;
const questionsTitle = () => `Section ${testSection()}, Module ${sectionModuleNumber()}: ${sectionName[currentModule().section]} Questions`;
const toolsButton = (label, action, art, extra = '') => button(icon(art) + `<span>${label}</span>`, action, 'tool-button', extra);
function testHeader(inReview) {
  const m = currentModule();
  const sectionModule = sectionModuleNumber();
  return `<header class="test-header">
    <div class="test-label"><strong title="Section ${testSection()}, Module ${sectionModule}: ${sectionName[m.section]}">Section ${testSection()}, Module ${sectionModule}: ${sectionName[m.section]}</strong>
    ${button('Directions ' + icon('chevron'), 'directions', 'directions-toggle', `aria-expanded="${testPopover === 'directions'}"`)}</div>
    <div class="timer-box"><span id="clock" role="timer">${timerHidden ? icon('stopwatch') : clockText()}</span>${button(timerHidden ? 'Show' : 'Hide', 'timer', 'timer-toggle')}</div>
    <div class="test-tools">${m.section === 'math' ? toolsButton('Calculator', 'calculator', 'calculator') + toolsButton('Reference', 'reference', 'reference') :
      inReview ? '' : toolsButton('Highlights &amp; Notes', 'notes', 'notes', `aria-expanded="${notesOpen}"`)}
    ${toolsButton('More', 'tools', 'more', `aria-expanded="${testPopover === 'tools'}"`)}</div>
    ${testPopover === 'directions' ? `<section class="directions-popover" aria-label="Directions"><div class="popover-head"><strong>${sectionName[m.section]} Directions</strong>${button(icon('close'), 'directions', 'popover-close', 'aria-label="Close directions"')}</div>
      <p>${m.section === 'math' ? 'Solve each problem and choose the best answer or enter your response. You may use the calculator throughout this section.' : 'Read each passage and question carefully. Choose the best answer from the four choices.'}</p>
      <p>Review any questions in this module before moving on.</p></section>` : ''}
    ${testPopover === 'tools' ? `<section class="more-popover" aria-label="More testing tools">
      ${!inReview ? button(readingGuide ? 'Turn Off Line Reader' : 'Line Reader', 'guide', 'ghost') : ''}
      ${!inReview && m.section === 'math' ? button('Highlights &amp; Notes', 'notes', 'ghost') : ''}
      ${button('Exit to exam library', 'home', 'ghost')}</section>` : ''}</header>
    <div class="practice-banner">THIS IS A PRACTICE TEST</div>`;
}
function testFooter(inReview) {
  const length = currentModule().questions.length;
  return `<footer class="test-footer"><div class="test-wordmark">Module</div>
    <div class="navigator">${inReview ? '' : button(`<span>Question ${currentKey() + 1} of ${length}</span>${icon(testPopover === 'navigator' ? 'chevron' : 'up')}`, 'navigator', 'navigator-toggle', `aria-expanded="${testPopover === 'navigator'}"`)}</div>
    <div class="test-controls">${inReview ? button('Back', 'back-test', 'primary') : currentKey() > 0 ? button('Back', 'previous', 'primary') : ''}
    ${button('Next', inReview ? 'submit-module' : 'next', 'primary')}</div></footer>
    ${testPopover === 'navigator' && !inReview ? `<section class="question-popover" aria-label="Question navigator">
      <div class="question-popover-head"><strong>${questionsTitle()}</strong>${button(icon('close'), 'navigator', 'popover-close', 'aria-label="Close question navigator"')}</div>
      ${tiles(true)}${button('Go to Review Page', 'module-review', 'navigator-review')}</section>` : ''}`;
}
function reviewModule() {
  return `<div class="exam-shell exam-review">${testHeader(true)}<main class="check-work" id="main-content">
    <h1>Check Your Work</h1><p>Review your answers, revisit marked questions, and answer anything you skipped. There’s no penalty for guessing.</p>
    <p>When the timer reaches zero, you’ll move on automatically.</p>
    <section class="check-work-panel" aria-label="Module questions"><h2>${questionsTitle()}</h2>${tiles()}</section>
    </main>${testFooter(true)}</div>`;
}
function testPage() {
  const m = currentModule();
  const q = m.questions[attempt.question];
  const key = currentKey();
  const selected = responses()[key];
  const flagged = Boolean(flags()[key]);
  const isMC = q.choices.length > 0;
  const isNumericMath = m.section === 'math' && !isMC;
  const visual = m.section === 'rw' || isNumericMath || q.passage || q.rich?.passage || q.image;
  const passage = q.rich?.passage
    ? `<div class="passage-text">${questionText(q, 'passage')}</div>`
    : `<div class="passage-text" data-annotate="passage">${annotatedText(q.passage, 'passage')}</div>`;
  const displayedSplit = Math.min(75, splitPosition + (notesOpen ? 17 : 0));
  return `<div class="exam-shell">${testHeader(false)}
    <main id="main-content" class="test-main ${visual ? '' : 'no-passage'}" style="--split:${displayedSplit}%">
    ${visual ? `<section class="test-passage" id="passage-panel" aria-label="Question context"><div class="passage-content">
      ${isNumericMath ? numericDirections : passage + imageMarkup(q)}
      </div>${notesOpen ? notesPane() : ''}</section>
      <button type="button" class="split-handle" role="separator" aria-label="Resize reading and question panels" aria-controls="passage-panel" aria-orientation="vertical" aria-valuemin="${notesOpen ? 42 : 25}" aria-valuemax="75" aria-valuenow="${displayedSplit}">${icon('split')}</button>` : ''}
    <section class="test-question" aria-label="Question ${key + 1}"><div class="question-bar"><span class="number-tag">${key + 1}</span>
    ${button(icon('bookmark') + '<span>Mark for Review</span>', 'flag', 'flag-button', `aria-pressed="${flagged}"`)}
    ${isMC ? button(icon('eliminator'), 'elimination', 'eliminate-toggle', `aria-label="Toggle option eliminator" aria-pressed="${eliminating}"`) : ''}</div>
    ${isNumericMath ? passage + imageMarkup(q) : ''}
    ${q.rich?.prompt ? `<div class="prompt" role="heading" aria-level="1">${questionText(q, 'prompt')}</div>`
      : `<h1 class="prompt" data-annotate="prompt">${annotatedText(q.prompt, 'prompt')}</h1>`}
    ${isMC ? `<div class="choice-list" role="group" aria-label="Answer choices">${q.choices.map((_, i) => {
      const letter = letters[i];
      const removed = Boolean(crossed()[key]?.[letter]);
      return `<div class="choice-row ${removed ? 'crossed' : ''}">
        ${button(`<span class="letter">${letter}</span><span class="choice-text">${questionText(q, 'choices', i)}</span>`, 'choose', `choice ${selected === letter ? 'selected' : ''}`,
          `data-letter="${letter}" aria-pressed="${selected === letter}" ${removed ? 'disabled' : ''}`)}
        ${eliminating ? button(removed ? 'Undo' : `<span class="eliminate-letter">${letter}</span>`, 'cross', `eliminate ${removed ? 'undo' : ''}`, `data-letter="${letter}" aria-label="${removed ? 'Restore' : 'Eliminate'} choice ${letter}"`) : ''}</div>`;
    }).join('')}</div>` : `<label class="field numeric"><span class="sr-only">Your answer</span><input autocomplete="off" spellcheck="false" id="numeric-answer" value="${escape(selected)}" maxlength="100" aria-describedby="numeric-hint">
      <span id="numeric-hint">Answer Preview: <output id="answer-preview">${escape(selected)}</output></span></label>`}
    ${notesOpen && !visual ? notesPane() : ''}</section></main>
    ${readingGuide ? `<aside class="reading-guide" aria-label="Line Reader" style="left:${lineReader.x}px;top:${lineReader.y}px">
    <div class="reader-toolbar"><button type="button" class="reader-handle" aria-label="Move line reader with arrow keys">⠿</button>
    ${button(icon('close'), 'guide', 'popover-close', 'aria-label="Close Line Reader"')}</div>
    <div class="reader-shade"><span>Drag the handle or use the arrow keys to move the line reader.</span></div><div class="reader-slot"></div><div class="reader-shade"></div></aside>` : ''}
    ${testFooter(false)}</div>`;
}

function navigateQuestion(index) {
  const m = currentModule();
  if (index < 0 || index >= m.questions.length) return;
  attempt.question = index;
  testPopover = '';
  attempt.phase = 'test';
  save();
  show('test');
}
function goToReview() {
  attempt.phase = 'module-review';
  testPopover = '';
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
      const answer = value => q.choices.length && letters.includes(value)
        ? `${value}. ${questionText(q, 'choices', letters.indexOf(value))}` : escape(value);
      return `<details class="review-item"><summary><span>Module ${mi + 1} · Q${qi + 1} · ${escape(q.skill || sectionName[m.section])}${q.difficulty ? ` · <span class="question-difficulty">${escape(q.difficulty)}</span>` : ''}</span><span class="badge ${right ? 'correct' : 'incorrect'}">${right ? 'Correct' : response ? 'Incorrect' : 'Skipped'}</span></summary>
      <div class="review-content">${q.passage || q.rich?.passage ? `<div class="passage-text">${questionText(q, 'passage')}</div>` : ''}${imageMarkup(q)}
      <div class="prompt">${questionText(q, 'prompt')}</div>${q.choices.length ? `<ol type="A">${q.choices.map((_, i) => `<li>${questionText(q, 'choices', i)}</li>`).join('')}</ol>` : ''}
      <div><strong>Your answer:</strong> ${response ? answer(response) : 'Skipped'}</div><div><strong>Correct answer:</strong> ${answer(q.answer)}</div>
      ${q.explanation || q.rich?.explanation ? `<div class="passage-text">${questionText(q, 'explanation')}</div>` : ''}</div></details>`;
    }).join('') : '<p class="notice">No questions match this filter.</p>'}</div></section>`);
}


const views = {
  home, builder, ready, break: breakPage, test: testPage, 'module-review': reviewModule, results: reviewResults,
  'study-setup': () => libraryFrame(studyViews.setup(studyPool(), studyFilters, generatedQuestionCount)),
  'timed-setup': () => libraryFrame(studyViews.timed()),
  drill: () => libraryFrame(studyViews.drill(drillSession(), study, dueItems(studyPool(), study.records).length, drillMode === 'free' && drillPool().length > 1, drillMode)),
  progress: () => libraryFrame(studyViews.progress(study, studyPool())),
};
function show(next, focusAction, focusAttributes = {}) {
  const changed = view !== next;
  if (changed && view === 'drill') resetMathTools();
  const keepPosition = !changed && next === 'test' && focusAction;
  const panels = ['.test-main', '.test-passage', '.test-question'];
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
    revealBuilderError(error, err.message);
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
  const topicAction = event.target.closest('button[data-topic-action]');
  if (topicAction) {
    const { topicAction: choice, topicSection } = topicAction.dataset;
    const group = topicAction.closest('fieldset');
    group.querySelectorAll('[name="topics"]').forEach(input => { input.checked = choice === 'all'; });
    updateTopics(group.form);
    show('study-setup');
    app.querySelector(`button[data-topic-action="${choice}"][data-topic-section="${topicSection}"]`)?.focus();
    return;
  }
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
    case 'home': if (activeTimedView()) { testPopover = ''; resetMathTools(); } show('home'); break;
    case 'progress': show('progress'); break;
    case 'timed-setup': show('timed-setup'); break;
    case 'start-timed': {
      const { section, count } = trigger.dataset;
      const exam = timedExam(section, Number(count), defaultPool.filter(item => item.section === section).map(item => item.question), makeId());
      if (exam) startExam(exam);
      break;
    }
    case 'start-full-sat': {
      const id = makeId();
      const rw = timedExam('rw', 2, defaultPool.filter(item => item.section === 'rw').map(item => item.question), id);
      const math = timedExam('math', 2, defaultPool.filter(item => item.section === 'math').map(item => item.question), id);
      if (rw && math) startExam({ id, title: 'Full SAT practice test', breakMinutes: 10, modules: [...rw.modules, ...math.modules] });
      break;
    }
    case 'study-setup': openStudySetup(study.filters); break;
    case 'study-skill': openStudySetup({ section: trigger.dataset.section, topics: [topicKey(trigger.dataset.section, trigger.dataset.skill)] }); break;
    case 'study-resume': drillMode = 'free'; if (drillSession()?.item) show('drill'); break;
    case 'study-review': startDrill('review'); break;
    case 'study-next': nextDrill(); break;
    case 'account': accountDialog(); break;
    case 'clerk-login': void runAccountAction(modal, async () => {
      await connectClerk();
      if (await restoreClerkAccount(true)) {
        if (accountSync?.status() === 'expired' && !await accountSync.flush()) {
          throw new Error('Sign out and back in to reconnect your account.');
        }
        return;
      }
      modal.close();
      clerk.openSignIn();
    }); break;
    case 'account-login': void runAccountAction(modal, () => authenticate('login')); break;
    case 'account-import': {
      if (!transferableGuest) break;
      useSnapshot(transferableGuest);
      save();
      announce('Guest progress copied to your account.');
      break;
    }
    case 'account-logout': void runAccountAction(modal, async () => {
      await accountSync.flush();
      if (!accountSync.canLeave()) throw new Error('Your unsynced changes could not be saved on this device. Sync before signing out.');
      if (account.clerk) await clerk.signOut();
      else await requestApi('/api/auth/logout', { method: 'POST', accountId: account.id });
      openGuest();
      announceAccountChange();
      announce('Signed out.');
    }); break;
    case 'account-retry': void runAccountAction(modal, () => accountSync.flush()); break;
    case 'account-keep': void runAccountAction(modal, () => accountSync.replaceRemote()); break;
    case 'account-remote': void runAccountAction(modal, async () => {
      const snapshot = await accountSync.useRemote();
      if (accountSync.status() === 'saved') useSnapshot(snapshot ?? {});
    }); break;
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
    case 'replace-attempt': if (replacementExam) beginAttempt(replacementExam); break;
    case 'resume': replacementExam = undefined; modal?.close(); resumeAttempt(); break;
    case 'launch': launchModule(); break;
    case 'end-break': attempt.phase = 'ready'; attempt.deadline = 0; save(); show('ready'); break;
    case 'timer': timerHidden = !timerHidden; trigger.textContent = timerHidden ? 'Show' : 'Hide'; clock(); break;
    case 'calculator': case 'reference': openMathTool(action); break;
    case 'directions': case 'tools': case 'navigator':
      testPopover = testPopover === action ? '' : action;
      show(view, action);
      break;
    case 'notes':
      notesOpen = !notesOpen;
      testPopover = '';
      show('test', currentModule().section === 'rw' ? 'notes' : 'tools');
      break;
    case 'highlight': highlightSelection(); break;
    case 'clear-highlights':
      questionAnnotation(true).highlights = [];
      save();
      show('test', 'highlight');
      break;
    case 'guide':
      readingGuide = !readingGuide;
      testPopover = '';
      show('test', 'tools');
      if (readingGuide) app.querySelector('.reader-handle')?.focus();
      break;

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
      if (responses()[currentKey()] === letter) delete responses()[currentKey()];
      else responses()[currentKey()] = letter;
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
  if (view === 'drill' && el.name === 'response' && !drillSession()?.checked) {
    drillSession().response = el.value;
    save();
  }
  if (el.id === 'numeric-answer' && activeTimedView()) {
    if (Date.now() >= attempt.deadline) { clock(); return; }
    responses()[currentKey()] = el.value;
    app.querySelector('#answer-preview').textContent = el.value;
    save();
  }
  if (el.id === 'question-note' && view === 'test') { questionAnnotation(true).note = el.value; save(); }
  if (view !== 'builder' || !el.dataset.field || el.matches('select')) return;
  const field = el.dataset.field;
  if (field === 'title') draft.title = el.value;
  else if (field === 'breakMinutes') draft.breakMinutes = el.value;
  else if (field === 'minutes') activeModule().minutes = el.value;
  else {
    const question = activeQuestion();
    if (field.startsWith('choice')) {
      const index = Number(field.slice(6));
      question.choices[index] = el.value;
      if (question.rich?.choices) question.rich.choices[index] = null;
    } else {
      question[field] = el.value;
      if (question.rich) delete question.rich[field];
    }
  }
});

app.addEventListener('change', event => {
  const el = event.target;
  const practiceForm = el.closest('[data-study-form="practice"]');
  if (practiceForm) {
    if (el.name === 'questionCount') {
      if (el.validity.valid) generatedQuestionCount = el.valueAsNumber;
      return;
    }
    if (el.name === 'topics') updateTopics(practiceForm);
    else if (el.name === 'difficulties') studyFilters.difficulties = new FormData(practiceForm).getAll('difficulties');
    else studyFilters[el.name] = el.value;
    show('study-setup');
    const control = el.type === 'checkbox'
      ? [...app.querySelectorAll(`input[name="${el.name}"]`)].find(input => input.value === el.value)
      : app.querySelector(`[data-study-form="practice"] select[name="${el.name}"]`);
    control?.focus({ preventScroll: true });
    return;
  }
  if (el.id === 'result-filter') {
    resultFilter = el.value;
    show('results');
    document.querySelector('#result-filter')?.focus();
  }
  if (view !== 'builder' || !el.matches('select[data-field]')) return;
  const field = el.dataset.field;
  if (field === 'answer' || field === 'difficulty') activeQuestion()[field] = el.value;
  else {
    if (field === 'section') activeModule().section = el.value;
    if (field === 'type') {
      activeQuestion().choices = el.value === 'mc' ? ['', '', '', ''] : [];
      activeQuestion().answer = '';
      if (activeQuestion().rich) delete activeQuestion().rich.choices;
    }
    show('builder');
    app.querySelector(`select[data-field="${field}"]`)?.focus();
  }
});

app.addEventListener('submit', event => {
  const form = event.target;
  const kind = form.dataset.studyForm;
  if (form.dataset.accountForm === 'register') {
    event.preventDefault();
    const name = String(new FormData(form).get('name') ?? '').trim();
    void runAccountAction(form.closest('dialog'), () => authenticate('register', name));
    return;
  }
  if (!kind) return;
  event.preventDefault();
  const fields = new FormData(form);
  if (kind === 'goal') {
    const goal = Number(fields.get('goal'));
    if (!Number.isInteger(goal) || goal < 1 || goal > 500) return;
    study.goal = goal;
    save();
    show('home');
    app.querySelector('[data-study-form="goal"] button').focus();
    announce(`Daily goal saved. ${goal} questions per day.`);
  }
  if (kind === 'practice') {
    const matching = filterPool(studyPool(), studyFilters);
    if (event.submitter?.value === 'generate') {
      const requested = Number(fields.get('questionCount'));
      const exam = customExam(matching, requested, makeId());
      if (!exam) return;
      generatedQuestionCount = requested;
      study.filters = studyFilters;
      exams = [...exams, exam];
      save();
      startExam(exam);
    } else if (matching.length) startDrill('free', studyFilters);
  }
  if (kind === 'answer') {
    const session = drillSession();
    const response = String(fields.get('response') ?? '').trim();
    if (!session?.item || session.checked || !response) return;
    session.correct = recordAnswer(study, session.item, response);
    session.response = response;
    session.checked = true;
    session.answered++;
    save();
    show('drill', 'study-next');
    announce(session.correct ? 'Correct.' : 'Incorrect. The correct answer and explanation are available.');
  }
});

function highlightSelection() {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const container = range?.startContainer.parentElement?.closest('[data-annotate]');
  if (!container || range.collapsed || !container.contains(range.endContainer)) {
    const status = app.querySelector('.notes-status');
    if (status) status.textContent = 'Select text in one passage or question first.';
    return;
  }
  const before = document.createRange();
  before.selectNodeContents(container);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  const end = start + range.toString().length;
  const part = container.dataset.annotate;
  const annotation = questionAnnotation(true);
  const spans = [...annotation.highlights.filter(item => item.part === part), { part, start, end }].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  annotation.highlights = [...annotation.highlights.filter(item => item.part !== part), ...merged];
  selection.removeAllRanges();
  save();
  show('test', 'highlight');
}

function resizeSplit(main, handle, position) {
  const effective = Math.round(Math.min(75, Math.max(25, position)));
  splitPosition = Math.max(25, effective - (notesOpen ? 17 : 0));
  const displayed = Math.min(75, splitPosition + (notesOpen ? 17 : 0));
  main.style.setProperty('--split', displayed + '%');
  handle.setAttribute('aria-valuenow', displayed);
}
function positionReader(reader, x, y) {
  lineReader = {
    x: Math.max(0, Math.min(window.innerWidth - reader.offsetWidth, x)),
    y: Math.max(0, Math.min(window.innerHeight - reader.offsetHeight, y)),
  };
  reader.style.left = lineReader.x + 'px';
  reader.style.top = lineReader.y + 'px';
}
app.addEventListener('pointerdown', event => {
  if (event.target.closest('[data-action="highlight"]')) event.preventDefault();
  const readerHandle = event.target.closest('.reader-handle');
  if (readerHandle && event.button === 0) {
    const reader = readerHandle.closest('.reading-guide');
    const startX = event.clientX - lineReader.x;
    const startY = event.clientY - lineReader.y;
    readerHandle.setPointerCapture(event.pointerId);
    const move = drag => positionReader(reader, drag.clientX - startX, drag.clientY - startY);
    readerHandle.addEventListener('pointermove', move);
    readerHandle.addEventListener('lostpointercapture', () => readerHandle.removeEventListener('pointermove', move), { once: true });
    return;
  }
  const handle = event.target.closest('.split-handle');
  if (!handle || event.button !== 0) return;
  const main = handle.closest('.test-main');
  handle.setPointerCapture(event.pointerId);
  const move = drag => {
    const bounds = main.getBoundingClientRect();
    resizeSplit(main, handle, (drag.clientX - bounds.left) / bounds.width * 100);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true });
});
app.addEventListener('keydown', event => {
  if (event.key === 'Escape' && testPopover) {
    const action = testPopover;
    testPopover = '';
    show(view, action);
    return;
  }
  if (event.target.matches('.reader-handle') && event.key.startsWith('Arrow')) {
    event.preventDefault();
    const x = event.key === 'ArrowLeft' ? -12 : event.key === 'ArrowRight' ? 12 : 0;
    const y = event.key === 'ArrowUp' ? -12 : event.key === 'ArrowDown' ? 12 : 0;
    positionReader(event.target.closest('.reading-guide'), lineReader.x + x, lineReader.y + y);
    return;
  }
  if (!event.target.matches('.split-handle')) return;
  const current = Number(event.target.getAttribute('aria-valuenow'));
  const positions = { ArrowLeft: current - 3, ArrowRight: current + 3, Home: 25, End: 75 };
  if (!(event.key in positions)) return;
  event.preventDefault();
  resizeSplit(event.target.closest('.test-main'), event.target, positions[event.key]);
});


window.addEventListener('focus', clock);
window.addEventListener('focus', updateStudyOverview);
window.addEventListener('focus', () => { if (!authBusy) void accountSync?.flush(); });
window.addEventListener('online', () => { void accountSync?.flush(); });
window.addEventListener('storage', event => {
  if (event.key === accountChangeKey) void reopenSession().catch(() => {});
});
setInterval(clock, 250);
setInterval(updateStudyOverview, 15_000);
app.innerHTML = '<main class="page" aria-busy="true"><p role="status">Opening Module…</p></main>';
void reopenSession().catch(() => {}).finally(() => {
  if (view === 'boot') useSnapshot(saved);
});
