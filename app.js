import { DIFFICULTIES, EXAMPLE_EXAM, parseImport, templateCsv, validateExam } from './data.js';
import { openMathTool, resetMathTools } from './calculator.js';
import { icon, numericDirections } from './exam-ui.js';
import { MATH_QUESTIONS } from './math-bank.js';
import { RW_QUESTIONS } from './rw-bank.js';
import { MATH_EXPANSION } from './math-expansion.js';
import { RW_EXPANSION } from './rw-expansion.js';
import { customExam, dueItems, filterPool, importHistory, nextPracticeItem, normalizeFilters, questionPool, recordAnswer, recordModule, studyDay, studyState, timedExam, topicKey } from './practice.js';
import { createQuestionText } from './question-text.js';
import { createPracticeViews } from './practice-ui.js';
import { revealBuilderError } from './builder-ui.js';
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { createAccountSync, requestApi } from './account-sync.js';
import { loadClerk } from './clerk-client.js';
import { prepareGoogleSignIn, signInWithGoogle } from './google-client.js';
import { bookMark, signInContent, signInError } from './access-ui.js';
import { welcomePage, answerSample } from './welcome.js';
import { validSatResponse } from './numeric-response.js';
import { breakAfter, continueAttempt, followupQuestions, getSatReport, gradeExamQuestion, makeSatExam, pauseAttempt, practiceSettings, remainingBreakDeadline, routeSatModule, timedOut } from './sat-exam.js';
import { practiceShortcut, shortcutGuide, toggleEliminated } from './practice-controls.js';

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
let sessionIssue = false;
const hosted = /^https?:$/.test(location.protocol);
let authBusy = false;
let githubOAuth = false;
let googleOAuth;
let publishableKey;
let clerk;
let clerkSessionChanged = false;
let accountRequest = 0;
let transferableGuest;
const builtIn = { rw: [...RW_QUESTIONS, ...RW_EXPANSION], math: [...MATH_QUESTIONS, ...MATH_EXPANSION] };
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
let draftDirty = false;
let accountRefreshPending = false;
let editingModule = 0;
let editingQuestion = 0;
let result;
let resultFilter = 'all';
let satSetupSection = '';
let storageWarning = '';
let timerHidden = false;
let eliminating = false;
let readingGuide = false;
let testPopover = '';
let splitPosition = 50;
let notesOpen = false;
let lineReader = { x: 0, y: 64 };
let lastWarning = '';
let speech;
const letters = ['A', 'B', 'C', 'D'];
const sectionName = { rw: 'Reading and Writing', math: 'Math' };
const isPreview = () => attempt?.exam.mode === 'preview';
const canPause = () => attempt?.exam.mode === 'sat';
const satNumeric = () => ['sat', 'timed', 'preview'].includes(attempt?.exam.mode);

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
  try {
    localStorage.setItem(storageKey, JSON.stringify(snapshot));
    setStorageWarning('');
  } catch {
    setStorageWarning('Browser storage is unavailable or full. Keep this tab open and export any exams you want to keep.');
  }
}
function warnUnsavedProgress(event) {
  event.preventDefault();
  event.returnValue = true;
}
function setStorageWarning(message) {
  if (message === storageWarning) return;
  storageWarning = message;
  if (message) window.addEventListener('beforeunload', warnUnsavedProgress);
  else window.removeEventListener('beforeunload', warnUnsavedProgress);
  const notice = app.querySelector('[data-storage-warning]');
  if (notice) {
    notice.hidden = !message;
    notice.textContent = message;
  }
  const banner = app.querySelector('.practice-banner');
  if (banner) banner.textContent = practiceBanner();
  if (message) announce(message);
}
const practiceBanner = () => storageWarning ? 'Progress not saved. Keep this tab open.' : 'Practice test';
function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
const count = exam => exam.modules.reduce((sum, m) => sum + m.questions.length, 0);
const duration = exam => exam.modules.reduce((sum, m) => sum + m.minutes, 0);
const brand = bookMark + '<span class="brand-name">Greenbook</span>';
const skipLink = '<a class="skip-link" href="#main-content">Skip to content</a>';
const button = (label, action, cls = 'secondary', extra = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${label}</button>`;
const questionText = createQuestionText(escape);
const studyViews = createPracticeViews({ button, escape, imageMarkup, icon, questionText });
const accountButton = () => hosted ? button(account ? 'Account' : 'Sign in', 'account', 'secondary small account-button') : '';
const sessionNotice = () => sessionIssue ? `<aside class="session-notice" role="status">Account unavailable. You’re practicing as a guest. ${button('Reconnect', 'account', 'ghost small')}</aside>` : '';

function siteHeader() {
  const section = ['library', 'builder', 'results'].includes(view) ? 'library' : view === 'progress' ? 'progress' : 'home';
  const current = target => target === section ? 'aria-current="page"' : '';
  return `<header class="site-header"><div class="site-bar">
    <button type="button" class="brand" data-action="welcome" aria-label="Greenbook home">${brand}</button>
    <nav class="site-nav" aria-label="Main navigation">${button('Practice', 'home', 'ghost', current('home'))}${button('Your tests', 'library', 'ghost', current('library'))}${button('Progress', 'progress', 'ghost', current('progress'))}</nav>
    <div class="site-actions">${view === 'builder' ? '' : button(icon('upload') + '<span>Import</span>', 'import', 'ghost small site-import', 'aria-label="Import questions"')}${accountButton()}</div>
    </div>${account ? `<div class="site-sync"><span class="site-sync-status" data-site-sync-status role="status" tabindex="-1"></span>
    ${button('Sync now', 'account-sync-now', 'ghost small', 'data-sync-visible="pending" hidden')}
    ${button('Review sync', 'account', 'ghost small', 'data-sync-visible="conflict expired large" hidden')}</div>` : sessionNotice()}</header>`;
}

function siteFrame(content, mainClass) {
  return `<div class="library-shell">${skipLink}${siteHeader()}<main class="${mainClass}" id="main-content" tabindex="-1">
    <p data-storage-warning class="notice" ${storageWarning ? '' : 'hidden'}>${escape(storageWarning)}</p>${content}</main>
    <footer class="library-footer"><span>Greenbook</span><span>Independent SAT practice</span></footer></div>`;
}

const shell = content => siteFrame(content, 'page');

function libraryFrame(content) {
  return siteFrame(content, 'library-main');
}

function home() {
  return libraryFrame(`${studyViews.overview(study, dueItems(studyPool(), study.records).length, `<div data-resume-slot>${resumeCard()}</div>`)}
    <section class="home-library"><div><h2>Your test library</h2><p>${exams.length ? `${exams.length} saved ${exams.length === 1 ? 'test' : 'tests'}` : 'Build a test or bring your own questions.'}</p></div>
    <div class="actions">${button('Open your tests', 'library', 'secondary')}${button('Create test', 'new', 'ghost')}</div></section>`);
}

function resumeCard() {
  if (!attempt) return '';
  const status = { ready: 'Ready to begin', paused: 'Paused', break: 'On a break', test: 'In progress', 'module-review': 'Reviewing answers' }[attempt.phase];
  return `<div class="resume-strip"><div class="resume-icon">${icon('stopwatch')}</div><div><h2>${escape(attempt.exam.title)}</h2>
    <p>${status} · Module ${attempt.module + 1} of ${attempt.exam.modules.length}</p></div>${button(attempt.phase === 'ready' ? 'Open test' : 'Resume test', 'resume', 'primary')}</div>`;
}

function completedTests() {
  return history.map((item, index) => `<article class="library-card">${icon('exam')}<h3>${escape(item.exam.title)}</h3>
    <p>${escape(new Date(item.finished).toLocaleDateString())}</p>
    <div class="actions">${button('View results', 'result', 'secondary small', `data-index="${index}"`)}</div></article>`).join('')
    || '<p class="library-empty-message">Your results will appear here after you finish a timed test.</p>';
}

function testLibrary() {
  const examCards = exams.map(exam => `<article class="library-card">
    ${icon('exam')}<h3>${escape(exam.title)}</h3>
    <p>${count(exam)} questions · ${exam.modules.length} modules · ${duration(exam)} min</p>
    <div class="actions">${button('Start test', 'start', 'primary small', `data-id="${escape(exam.id)}"`)}
    ${button('Edit', 'edit', 'ghost small', `data-id="${escape(exam.id)}"`)}</div></article>`).join('');
  return libraryFrame(`<section class="study-page library-page"><div class="study-heading drill-heading"><div><h1>Your tests</h1><p>Start a saved test, edit your questions, or revisit a result.</p></div>
    <div class="actions">${button('Import questions', 'import', 'secondary')}${button('Create test', 'new', 'primary')}</div></div>
    <div data-resume-slot>${resumeCard()}</div><section class="library-section"><div class="library-heading"><h2>Saved tests</h2></div>
    <div class="library-cards">${examCards || `<article class="library-card library-empty"><h3>Make this library yours</h3><p>Import a question set or start with the sample test.</p><div class="actions">${button('Customize sample', 'edit', 'secondary', `data-id="${escape(EXAMPLE_EXAM.id)}"`)}${button('CSV template', 'template', 'ghost')}</div></article>`}</div></section>
    <section class="library-section"><div class="library-heading"><h2>Past practice</h2></div><div class="library-cards" data-completed-tests>${completedTests()}</div></section></section>`);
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
  app.querySelector('[data-due-summary]').textContent = studyViews.reviewSummary(due);
  app.querySelector('[data-action="study-review"]').disabled = !due && !study.reviewSession?.item;
}

const sessionKey = () => ({ review: 'reviewSession', targeted: 'targetedSession' })[drillMode] ?? 'session';
const drillSession = () => study[sessionKey()];
const drillPool = () => drillMode === 'review' ? studyPool() : filterPool(studyPool(), study.filters);

function nextDrill() {
  const session = drillSession();
  if (!session) return;
  const previous = session.item;
  if (previous) session.recent = [...session.recent, previous.key].slice(-3);
  session.item = drillMode === 'targeted' ? session.queue.shift()
    : nextPracticeItem(drillPool(), study.records, session.recent, drillMode === 'review');
  if (previous?.section !== session.item?.section) resetMathTools();
  session.checked = false;
  session.response = '';
  session.crossed = {};
  session.eliminating = false;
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

function startFilteredPractice() {
  if (study.session?.item) {
    const previous = normalizeFilters(study.filters);
    const sameFilters = previous.section === studyFilters.section
      && JSON.stringify([...previous.topics].sort()) === JSON.stringify([...studyFilters.topics].sort())
      && JSON.stringify(previous.difficulties) === JSON.stringify(normalizeFilters(studyFilters).difficulties);
    if (sameFilters) {
      drillMode = 'free';
      show('drill');
      return;
    }
    confirmAction('Start a new practice session?', 'Your checked answers stay in Progress. The current question and session count will reset.', 'replace-practice', 'Start new session');
  } else startDrill('free', studyFilters);
}

function startFollowup() {
  const queue = followupQuestions(getSatReport(result.exam, result.responses), studyPool());
  if (!queue.length) return;
  drillMode = 'targeted';
  study.targetedSession = { mode: drillMode, item: null, recent: [], checked: false, response: '', answered: 0, queue };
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
function warnUnsavedDraft(event) {
  event.preventDefault();
  event.returnValue = true;
}

function setDraftDirty(dirty) {
  if (draftDirty === dirty) return;
  draftDirty = dirty;
  if (dirty) window.addEventListener('beforeunload', warnUnsavedDraft);
  else window.removeEventListener('beforeunload', warnUnsavedDraft);
}

function openBuilder(exam, duplicate = false) {
  draft = exam ? structuredClone(exam) : {
    title: 'Untitled exam', breakMinutes: 10, modules: [{ section: 'rw', minutes: 32, questions: [emptyQuestion()] }],
  };
  editId = exam && !duplicate ? exam.id : null;
  if (duplicate) { delete draft.id; draft.title += ' copy'; }
  setDraftDirty(false);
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
      ${editId ? `<div class="import-strip"><p>Export the last saved version as an importable JSON file.</p><div class="actions">${button('Export JSON', 'export', 'secondary small')}${button('Delete test', 'delete', 'ghost small')}</div></div>` : ''}`);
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

function useSnapshot(snapshot = {}, destination = 'home') {
  exams = snapshot.exams ?? [];
  attempt = snapshot.attempt ?? null;
  history = snapshot.history ?? [];
  study = studyState(snapshot.study);
  studyFilters = study.filters;
  draft = editId = result = replacementExam = undefined;
  setDraftDirty(false);
  setStorageWarning('');
  resetModuleTools();
  if (importHistory(study, history) && history.length) save();
  show(destination);
}

function hasGuestProgress(guest) {
  return guest.exams?.length || guest.attempt || guest.history?.length || guest.study?.session
    || (guest.study && (guest.study.goal !== 15 || Object.keys(guest.study.records ?? {}).length));
}

function updateSyncStatus() {
  const state = accountSync?.status();
  const localCopy = accountSync?.canLeave();
  const message = {
    saved: 'Saved to your account.', saving: 'Syncing your changes…',
    pending: localCopy ? 'Changes are waiting to sync on this device.' : 'Changes are waiting to sync. Keep this tab open to avoid losing them.',
    conflict: 'Another device saved changes. Choose which progress to keep.',
    expired: 'Your session changed. Sign in again to continue syncing.', large: 'This snapshot is too large to sync. Remove large embedded images from your exams and try again.',
  }[state];
  const status = app.querySelector('[data-sync-status]');
  if (status && status.textContent !== message) status.textContent = message ?? '';
  const headerStatus = app.querySelector('[data-site-sync-status]');
  if (headerStatus) {
    const label = {
      saved: 'Account synced', saving: 'Syncing…', pending: localCopy ? 'Saved on this device · Sync pending' : 'Sync pending · Keep this tab open',
      conflict: 'Sync needs attention', expired: 'Sign in again to sync', large: 'Sync limit reached',
    }[state] ?? '';
    if (headerStatus.textContent !== label) headerStatus.textContent = label;
    headerStatus.dataset.state = state ?? '';
  }
  for (const node of app.querySelectorAll('[data-sync-visible]')) node.hidden = !node.dataset.syncVisible.split(' ').includes(state);
}

function accountDialog(message = '') {
  const close = button('Close', 'close', 'ghost small');
  if (!account) {
    const available = authAvailable && !sessionIssue;
    if (available && googleOAuth) void prepareGoogleSignIn(googleOAuth).catch(() => {});
    const modal = dialog(signInContent({ button, escape, message, available, passkeys: browserSupportsWebAuthn(),
      hasGoogle: Boolean(googleOAuth), hasGitHub: githubOAuth, hasClerk: Boolean(publishableKey) }), 'Sign in to Greenbook');
    modal.classList.add('account-modal', 'sign-in');
    modal.querySelector('.account-methods button')?.focus({ preventScroll: true });
    return;
  }
  dialog(`<div class="section-head"><h2>Your account</h2>${close}</div><p class="account-name">${escape(account.name)}</p>
    <p data-sync-status role="status"></p><p data-account-error class="notice error" role="alert" hidden></p>
    ${transferableGuest ? `<p>You have guest progress in this browser. You can copy it to your account.</p>${button('Copy guest progress', 'account-import', 'primary')}` : ''}
    <div class="actions account-actions">${button('Retry sync', 'account-retry', 'secondary', 'data-sync-visible="pending large" hidden')}
    ${button('Keep this device’s progress', 'account-keep', 'primary', 'data-sync-visible="conflict" hidden')}
    ${button('Use account progress', 'account-remote', 'secondary', 'data-sync-visible="conflict" hidden')}
    ${button('Sign in again', account.clerk ? 'clerk-login' : account.id.startsWith('google:') && googleOAuth ? 'google-login' : account.id.startsWith('github:') && githubOAuth ? 'github-login' : 'account-login', 'primary', 'data-sync-visible="expired" hidden')}
    ${button('Sign out', 'account-logout', 'ghost')}</div>`, 'Your account').classList.add('account-modal');
  updateSyncStatus();
}

async function openAccount(user, offerImport = false, getToken) {
  const request = ++accountRequest;
  const guest = load();
  const remote = await requestApi('/api/profile', { accountId: user.id, getToken });
  if (request !== accountRequest) return;
  if (draftDirty) {
    accountRefreshPending = true;
    return;
  }
  accountSync?.dispose();
  sessionIssue = false;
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
  useSnapshot(load(), 'welcome');
}

function announceAccountChange() {
  try { localStorage.setItem(accountChangeKey, makeId()); } catch { /* Session still applies to this tab. */ }
}

async function restoreClerkAccount(offerImport = false) {
  if (draftDirty) {
    clerkSessionChanged = true;
    return false;
  }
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
  await openAccount({ id, name: user.fullName || user.primaryEmailAddress?.emailAddress || 'Greenbook member', clerk: true }, offerImport, getToken);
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
  if (!clerkSessionChanged || draftDirty) return;
  clerkSessionChanged = false;
  void restoreClerkAccount(true).catch(() => announce('Sign-in could not open your account. Try again.'));
}

async function reopenSession(retry = false) {
  if ((authBusy && !retry) || account?.clerk || !hosted) return;
  if (draftDirty) {
    accountRefreshPending = true;
    return;
  }
  const request = ++accountRequest;
  const { user, clerkPublishableKey, githubOAuth: available, googleOAuth: google } = await requestApi('/api/auth/session');
  if (request !== accountRequest) return;
  authAvailable = true;
  sessionIssue = false;
  app.querySelector('.session-notice')?.remove();
  githubOAuth = available === true;
  googleOAuth = google;
  publishableKey = clerkPublishableKey;
  if (user && /^(github|google):/.test(user.id)) {
    if (user.id !== account?.id) await openAccount(user, retry);
    return;
  }
  if (publishableKey) {
    try {
      await connectClerk();
      if (await restoreClerkAccount(retry)) return;
    } catch (error) {
      if (clerk?.isSignedIn) throw error;
    }
  }
  if (user && user.id !== account?.id) await openAccount(user, retry);
  else if (!user && account) {
    if (draftDirty) accountRefreshPending = true;
    else openGuest();
  }
}

function finishGitHubSignIn() {
  const url = new URL(location.href);
  const status = url.searchParams.get('auth');
  if (!['github', 'github_failed', 'github_cancelled'].includes(status)) return;
  const reason = url.searchParams.get('reason');
  url.searchParams.delete('auth');
  url.searchParams.delete('reason');
  window.history.replaceState(window.history.state, '', url);
  if (status === 'github' && account?.id.startsWith('github:')) {
    announceAccountChange();
    announce('Signed in with GitHub.');
    if (transferableGuest) accountDialog();
    return;
  }
  const messages = {
    state: 'Start GitHub sign-in again and keep this tab open until you return.',
    expired: 'Your GitHub sign-in expired. Start again to get a fresh link.',
    incomplete: 'GitHub did not complete the sign-in. Start again to retry.',
    retry: 'GitHub could not exchange this sign-in. Start again to get a fresh link.',
    'verify-email': 'Verify your primary email on GitHub before signing in again.',
    provider: 'GitHub sign-in is temporarily unavailable. Try again in a moment.',
    configuration: 'GitHub sign-in has a configuration problem. Choose another sign-in method for now.',
    disabled: 'GitHub sign-in is unavailable. Choose another sign-in method for now.',
  };
  const message = status === 'github_cancelled' ? 'GitHub sign-in was cancelled.' : Object.hasOwn(messages, reason) ? messages[reason] : 'GitHub sign-in could not finish. Try again.';
  if (!account) accountDialog(message);
  else announce(message);
}

async function runAccountAction(modal, action, { keepsDraft = false } = {}) {
  if (authBusy) return;
  const errorNode = modal.querySelector('[data-account-error]');
  if (draftDirty && !keepsDraft) {
    errorNode.textContent = 'Save or discard your test edits before changing accounts or replacing progress.';
    errorNode.hidden = false;
    return;
  }
  authBusy = true;
  errorNode.hidden = true;
  const pending = modal.querySelector('.auth-pending');
  if (pending) {
    pending.hidden = false;
    pending.textContent = sessionIssue ? 'Reconnecting…' : 'Waiting for sign-in…';
  }
  modal.setAttribute('aria-busy', 'true');
  const buttons = [...modal.querySelectorAll('button')];
  buttons.forEach(control => { control.disabled = true; });
  try {
    await action();
  } catch (error) {
    if (modal.isConnected) {
      errorNode.textContent = signInError(error);
      errorNode.hidden = false;
    }
  } finally {
    authBusy = false;
    modal.removeAttribute('aria-busy');
    if (pending) pending.hidden = true;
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
  await finishSessionLogin(user);
}

async function finishSessionLogin(user) {
  // Once the server has issued a session, retry profile loading without
  // prompting for another credential or registering a second passkey.
  announceAccountChange();
  try {
    if (account?.id === user.id) await accountSync.flush();
    else await openAccount(user, true);
  } catch (error) {
    if (account) throw error;
    sessionIssue = true;
    app.querySelector('dialog.sign-in')?.close();
    accountDialog(error.status === 401
      ? 'Allow cookies for this site to keep your sign-in, then try again.'
      : 'Sign-in finished, but your progress couldn’t load. Retry to open your account.');
    return;
  }
  app.querySelector('dialog.sign-in')?.close();
  announce(`Signed in as ${user.name}.`);
}
function importDialog() {
  dialog(`<div class="section-head"><div><p class="eyebrow">EXAM LIBRARY</p><h2>Import questions</h2></div>${button('✕', 'close', 'ghost small', 'aria-label="Close import"')}</div>
    <p>Upload a CSV or JSON file, or paste its contents below. Imported questions appear as editable tests in Your tests.</p>
    <label class="field">Choose a file<input id="import-file" type="file" accept=".csv,.json,text/csv,application/json"></label>
    <label class="field">Paste CSV or JSON<textarea id="import-text" rows="6" placeholder="section,module,minutes,prompt,a,b,c,d,answer"></textarea></label>
    <details class="import-pdf"><summary>Using a PDF?</summary><p>Use the <a href="https://github.com/Invictine/sat-workbench/blob/main/resources/README.md#pipeline" target="_blank" rel="noopener noreferrer">PDF import tools</a> to extract and review questions, then match them to a separate answer-key CSV. Upload the resulting JSON or CSV here.</p></details>
    <p id="import-error" class="notice error" role="alert" hidden></p>
    <div class="actions">${button('Import test', 'import-confirm', 'primary')}${button('Download CSV template', 'template', 'ghost small')}</div>`, 'Import questions');
}
async function importExams(modal, trigger) {
  const error = modal.querySelector('#import-error');
  const file = modal.querySelector('#import-file').files[0];
  const pasted = modal.querySelector('#import-text').value.trim();
  trigger.disabled = true;
  try {
    if (file && pasted) throw new Error('Choose either a file or pasted contents, then try again.');
    const source = pasted || (file && await file.text());
    if (!source) throw new Error('Choose a file or paste CSV or JSON to import.');
    const imported = parseImport(source, pasted ? '' : file.name);
    if (!modal.open || !modal.isConnected) return;
    exams = [...imported.map(exam => ({ ...exam, id: makeId() })), ...exams];
    save();
    modal.close();
    show('library');
    announce(`Imported ${imported.length === 1 ? imported[0].title : imported.length + ' tests'}.`);
  } catch (err) {
    error.hidden = false;
    error.textContent = err.message;
    error.tabIndex = -1;
    error.focus();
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
function confirmAction(title, message, action, label, attributes = '') {
  dialog(`<h2>${escape(title)}</h2><p>${escape(message)}</p><div class="actions">${button('Cancel', 'close', 'secondary', 'autofocus')}${button(label, action, 'primary', attributes)}</div>`, title);
}


function startExam(exam) {
  if (attempt) {
    replacementExam = exam;
    dialog(`<h2>Another exam is in progress</h2><p>Resume ${escape(attempt.exam.title)} or discard it before starting a new attempt.</p>
      <div class="actions">${button('Cancel', 'close', 'ghost', 'autofocus')}${button('Open current test', 'resume', 'secondary')}${button('Discard and start new', 'replace-attempt', 'primary')}</div>`, 'Exam in progress');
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
  stopSpeech();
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
const hasResponse = i => {
  const response = String(responses()[i] ?? '');
  return response.trim() && (!satNumeric() || currentModule().questions[i].choices.length || validSatResponse(response));
};

function resumeAttempt() {
  if (!attempt) { show('home'); return; }
  resetModuleTools();
  if (timedOut(attempt) &&
      ['test', 'module-review'].includes(attempt.phase)) finishModule({ answeredAt: attempt.deadline });
  else show(attempt.phase);
}

function finishBreak() {
  attempt.phase = 'ready';
  attempt.deadline = 0;
  save();
  if (view === 'break') show('ready');
  else refreshAttemptSummary();
}

function refreshAttemptSummary() {
  const slot = app.querySelector('[data-resume-slot]');
  if (!slot) return;
  const wasFocused = slot.contains(document.activeElement);
  slot.innerHTML = resumeCard();
  if (wasFocused) (slot.querySelector('button') ?? app.querySelector('main'))?.focus({ preventScroll: true });
  const results = app.querySelector('[data-completed-tests]');
  if (results && !attempt) results.innerHTML = completedTests();
  updateStudyOverview();
}

function launchModule() {
  attempt.phase = 'test';
  attempt.deadline = isPreview() ? 0 : Date.now() + currentModule().minutes * 60000;
  save();
  show('test');
}
function finishModule({ background = false, answeredAt = Date.now() } = {}) {
  const preview = isPreview();
  const breakMinutes = breakAfter(attempt.exam, attempt.module);
  if (!preview) {
    for (let index = attempt.trackedModules ?? 0; index <= attempt.module; index++) {
      recordModule(study, attempt.exam.modules[index], attempt.responses[index], answeredAt,
        (question, response) => gradeExamQuestion(attempt.exam, question, response));
    }
  }
  attempt.trackedModules = attempt.module + 1;
  routeSatModule(attempt.exam, attempt.module, responses(), builtIn);
  attempt.module++;
  attempt.question = 0;
  if (attempt.module >= attempt.exam.modules.length) {
    if (preview) {
      attempt = null;
      save();
      resetModuleTools();
      show('preview-complete');
      return;
    }
    const completed = { exam: attempt.exam, responses: attempt.responses, finished: answeredAt };
    history = [completed, ...history].slice(0, 12);
    attempt = null;
    save();
    if (background) refreshAttemptSummary();
    else {
      result = completed;
      resultFilter = 'all';
      resetModuleTools();
      show('results');
    }
    return;
  }
  attempt.deadline = remainingBreakDeadline(breakMinutes, answeredAt);
  attempt.phase = attempt.deadline ? 'break' : 'ready';
  if (!background) resetModuleTools();
  save();
  if (!background) show(attempt.phase);
  else refreshAttemptSummary();
}
function clockText() {
  const remaining = Math.max(0, Math.ceil((attempt.deadline - Date.now()) / 1000));
  return Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
}
function clock() {
  if (view === 'boot' || !attempt) return;
  if (['test', 'module-review'].includes(attempt.phase) && timedOut(attempt)) {
    announce('Time is up. Your module has been submitted.');
    finishModule({ background: !activeTimedView(), answeredAt: attempt.deadline });
    return;
  }
  if (attempt.phase === 'break' && timedOut(attempt)) {
    if (view === 'break') announce('Break finished. The next module is ready.');
    finishBreak();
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
  const toggle = app.querySelector('[data-action="timer"]');
  if (toggle) toggle.disabled = seconds <= threshold;
  clockNode.classList.toggle('urgent', seconds <= threshold && view !== 'break');
  if (timerHidden && view !== 'break') {
    if (!clockNode.firstElementChild) clockNode.innerHTML = icon('stopwatch');
  } else {
    const remaining = clockText();
    if (clockNode.textContent !== remaining) clockNode.textContent = remaining;
  }
}
function ready() {
  const m = currentModule();
  return libraryFrame(`<section class="transition-screen"><h1>${sectionName[m.section]}</h1>
    <div class="transition-card"><p><strong>${escape(attempt.exam.title)}</strong></p>
    <p>Module ${attempt.module + 1} of ${attempt.exam.modules.length} · ${m.questions.length} questions · ${isPreview() ? 'Untimed' : `${m.minutes} minutes`}</p>
    <p>You can move between questions, mark them for review, and change your answers before submitting.${canPause() ? ' Use Pause to save your remaining time.' : isPreview() ? ' Try the tools as you go.' : ' The timer keeps running if you leave during the module.'}</p>
    <div class="actions">${button('Begin module', 'launch', 'primary')}${button('Back to your tests', 'library', 'ghost')}</div></div></section>`);
}
function breakPage() {
  const previousSection = attempt.exam.modules[attempt.module - 1]?.section;
  return libraryFrame(`<section class="transition-screen"><h1>Take a break</h1>
    <div class="transition-card break-card"><p>${previousSection !== currentModule().section ? `${sectionName[previousSection]} is complete.` : 'This module is complete.'} The next module starts when you select Begin module.</p>
    <p class="break-clock" id="clock" role="timer">${clockText()}</p>
    <div class="actions">${button('End break early', 'end-break', 'primary')}${canPause() ? button('Pause break', 'pause', 'secondary') : ''}${button('Back to your tests', 'library', 'ghost')}</div></div></section>`);
}

function pausedPage() {
  const seconds = Math.ceil(attempt.paused.remaining / 1000);
  const remaining = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return libraryFrame(`<section class="transition-screen"><h1>Practice paused</h1><div class="transition-card"><p>${escape(attempt.exam.title)} · Module ${attempt.module + 1} of ${attempt.exam.modules.length}</p><p>${remaining} remaining ${attempt.paused.phase === 'break' ? 'in this break' : 'in this module'}. Your answers and remaining time are saved.</p><div class="actions">${button(attempt.paused.phase === 'break' ? 'Continue break' : 'Continue practice', 'continue-timer', 'primary')}${button('Back to your tests', 'library', 'ghost')}</div></div></section>`);
}

function previewComplete() {
  return libraryFrame(`<section class="transition-screen"><h1>Preview complete</h1><div class="transition-card"><p>Try a timed module or a full-length SAT when you’re ready.</p><div class="actions">${button('Back to practice', 'home', 'primary')}</div></div></section>`);
}

function satSetup() {
  const title = satSetupSection ? `Adaptive ${sectionName[satSetupSection]} practice` : 'Full-length SAT practice';
  const summary = satSetupSection === 'rw' ? '54 questions · 64 minutes' : satSetupSection === 'math' ? '44 questions · 70 minutes' : '98 questions · 2 hours 14 minutes · 10-minute break';
  return libraryFrame(`<section class="study-page"><div class="study-heading"><h1>${title}</h1><p>${summary} with standard timing.</p></div>
    <form class="study-settings" data-study-form="sat"><div class="study-fields"><label class="field">Time per module<select name="timeMultiplier"><option value="1">Standard time</option><option value="1.5">Time and a half</option><option value="2">Double time</option></select></label>
    <label class="field">Breaks<select name="breaks"><option value="standard">Standard breaks</option><option value="extended" ${satSetupSection ? 'disabled' : ''}>20-minute section break</option><option value="extra">Extra 5-minute breaks between modules</option></select></label></div>
    <label class="read-aloud-option"><input type="checkbox" name="readAloud"> Enable read aloud in the test tools</label>
    <p class="study-caption">You can pause the test and return with your remaining time saved.</p><div class="actions"><button type="submit" class="btn primary">Continue to test</button>${button('Back to timing options', 'timed-setup', 'ghost')}</div></form></section>`);
}
function startSat(settings, section) {
  const exam = makeSatExam(builtIn, makeId(), settings, section ? [section] : undefined);
  if (exam) startExam(exam);
  else announce('There are too few questions to build this test.');
}

function imageMarkup(question) {
  if (!question.image) return '';
  const alt = escape(question.imageAlt || 'Figure for this question');
  return `<figure class="question-figure"><button type="button" class="figure-open" data-action="figure" aria-label="Enlarge figure. ${alt}"><img class="question-image" src="${escape(question.image)}" alt="${alt}" referrerpolicy="no-referrer"><span aria-hidden="true">Enlarge</span></button></figure>`;
}

function openFigure(trigger) {
  const source = trigger.querySelector('img') ?? trigger.parentElement.querySelector('.choice .question-figure');
  if (!source) return;
  const modal = dialog(`<header class="figure-dialog-header"><h2>Question figure</h2>${button('Close', 'close', 'secondary small')}</header>
    <div class="figure-controls" aria-label="Figure zoom"><button type="button" class="btn secondary small" data-zoom="out" aria-label="Zoom out">−</button>
    <output class="figure-scale" aria-live="polite">100%</output><button type="button" class="btn secondary small" data-zoom="in" aria-label="Zoom in">+</button><button type="button" class="btn ghost small" data-zoom="reset">Reset</button></div>
    <div class="figure-viewport" tabindex="0" aria-label="Scrollable figure"><img src="${escape(source.currentSrc || source.src)}" alt="${escape(source.alt)}" referrerpolicy="no-referrer"></div>`, 'Question figure');
  modal.classList.add('figure-dialog');
  const viewport = modal.querySelector('.figure-viewport');
  const image = viewport.querySelector('img');
  image.draggable = false;
  const output = modal.querySelector('output');
  let zoom = 1;
  modal.addEventListener('click', event => {
    const command = event.target.closest('[data-zoom]')?.dataset.zoom;
    if (!command) return;
    const previous = zoom;
    zoom = command === 'reset' ? 1 : Math.max(1, Math.min(4, zoom + (command === 'in' ? 0.5 : -0.5)));
    const position = (viewport.scrollLeft + viewport.clientWidth / 2) / previous;
    image.style.width = `${zoom * 100}%`;
    viewport.scrollLeft = position * zoom - viewport.clientWidth / 2;
    if (zoom === 1) viewport.scrollTop = 0;
    output.value = `${zoom * 100}%`;
  });
  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || zoom === 1 || event.target !== image) return;
    const { clientX, clientY, pointerId } = event;
    const { scrollLeft, scrollTop } = viewport;
    viewport.setPointerCapture(pointerId);
    const pan = move => viewport.scrollTo(scrollLeft + clientX - move.clientX, scrollTop + clientY - move.clientY);
    viewport.addEventListener('pointermove', pan);
    viewport.addEventListener('lostpointercapture', () => viewport.removeEventListener('pointermove', pan), { once: true });
  });
}

function stopSpeech() {
  if (!speech) return;
  speech = undefined;
  window.speechSynthesis?.cancel();
  updateSpeechButton();
}

function updateSpeechButton() {
  const control = app.querySelector('[data-action="speak"]');
  if (!control) return;
  control.setAttribute('aria-pressed', String(Boolean(speech)));
  control.textContent = speech ? 'Stop reading' : 'Read aloud';
}

function speakQuestion() {
  if (speech) { stopSpeech(); return; }
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    announce('Read aloud is unavailable in this browser.');
    return;
  }
  const question = currentModule().questions[currentKey()];
  const content = [question.passage, question.prompt, question.imageAlt, ...question.choices.map((choice, index) => `Choice ${letters[index]}. ${choice}`)];
  const utterance = new SpeechSynthesisUtterance(content.filter(Boolean).join('\n'));
  utterance.lang = 'en-US';
  speech = utterance;
  const done = () => {
    if (speech !== utterance) return;
    speech = undefined;
    updateSpeechButton();
  };
  utterance.onend = done;
  utterance.onerror = () => {
    if (speech === utterance) announce('Read aloud is unavailable right now.');
    done();
  };
  window.speechSynthesis.speak(utterance);
  updateSpeechButton();
}
function tiles(showCurrent = false) {
  return `<div class="legend">${showCurrent ? '<span>' + icon('pin') + ' Current</span>' : ''}<span><i class="legend-unanswered"></i> Unanswered</span><span>${icon('bookmark')} Marked for review</span></div>
    <div class="question-grid">${currentModule().questions.map((_, i) => {
      const current = showCurrent && i === currentKey();
      const state = (hasResponse(i) ? 'answered' : '') + (flags()[i] ? ' flagged' : '') + (current ? ' current' : '');
      return button(String(i + 1) + (flags()[i] ? icon('bookmark') : '') + (current ? icon('pin') : ''), 'jump', 'question-tile ' + state,
        `data-index="${i}" ${current ? 'aria-current="step"' : ''} aria-label="Question ${i + 1}, ${hasResponse(i) ? 'answered' : 'unanswered'}${flags()[i] ? ', marked for review' : ''}"`);
    }).join('')}</div>`;
}

function questionAnnotation(create = false) {
  if (!create) return attempt.annotations?.[attempt.module]?.[currentKey()];
  const module = (attempt.annotations ??= {})[attempt.module] ??= {};
  return module[currentKey()] ??= { note: '', highlights: [] };
}
function annotatedText(value, part) {
  value = String(value ?? '');
  const highlights = (questionAnnotation()?.highlights ?? []).filter(item => item.part === part);
  let cursor = 0;
  let html = '';
  for (const { start, end } of highlights) {
    html += escape(value.slice(cursor, start)) + '<mark>' + escape(value.slice(start, end)) + '</mark>';
    cursor = end;
  }
  return html + escape(value.slice(cursor));
}

function annotationContent(question, part) {
  if (!question.rich?.[part]) return annotatedText(question[part], part);
  const markup = questionText(question, part);
  const highlights = (questionAnnotation()?.highlights ?? []).filter(item => item.part === part);
  if (!highlights.length) return markup;
  const fragment = document.createElement('template');
  fragment.innerHTML = markup;
  const walker = document.createTreeWalker(fragment.content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
  let start = 0;
  for (const node of nodes) {
    const end = start + node.length;
    if (!node.parentElement?.closest('math, [aria-hidden="true"], .sr-only')) {
      for (const highlight of [...highlights].reverse()) {
        const left = Math.max(0, highlight.start - start);
        const right = Math.min(node.length, highlight.end - start);
        if (left >= right) continue;
        const range = document.createRange();
        range.setStart(node, left);
        range.setEnd(node, right);
        range.surroundContents(document.createElement('mark'));
      }
    }
    start = end;
  }
  return fragment.innerHTML;
}

function highlightOptions(question) {
  return ['passage', 'prompt'].flatMap(part => {
    let content = question[part];
    if (question.rich?.[part]) {
      const template = document.createElement('template');
      template.innerHTML = questionText(question, part);
      content = template.content.textContent;
    }
    if (!content?.trim()) return [];
    const segments = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('en', { granularity: 'sentence' }).segment(content)
      : [{ index: 0, segment: content }];
    return [...segments].filter(({ segment }) => segment.trim()).map(({ index, segment }) => {
      const label = segment.trim().replace(/\s+/g, ' ');
      return `<option value="${part}:${index}:${index + segment.length}">${part === 'passage' ? 'Passage' : 'Question'} · ${escape(label.slice(0, 92))}${label.length > 92 ? '…' : ''}</option>`;
    });
  }).join('');
}

function notesPane() {
  const annotation = questionAnnotation();
  const options = highlightOptions(currentModule().questions[currentKey()]);
  return `<aside class="notes-popover" aria-label="Highlights and Notes"><div class="popover-head"><strong>Highlights &amp; Notes</strong>
    ${button(icon('close'), 'notes', 'popover-close', 'aria-label="Close highlights and notes"')}</div>
    <p>Select text in the passage or question to highlight it.</p>
    <div class="notes-actions">${button('Highlight', 'highlight', 'secondary small')}
    ${annotation?.highlights.length ? button('Clear highlights', 'clear-highlights', 'ghost small') : ''}</div>
    ${options ? `<label class="field">Highlight with the keyboard<select id="highlight-range">${options}</select></label>${button('Highlight selected text', 'highlight-range', 'secondary small')}` : ''}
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
    ${isPreview() ? '<span class="timer-box preview-status">Untimed preview</span>' : `<div class="timer-box"><span id="clock" role="timer">${timerHidden ? icon('stopwatch') : clockText()}</span>${button(timerHidden ? 'Show' : 'Hide', 'timer', 'timer-toggle')}</div>`}
    <div class="test-tools">${m.section === 'math' ? toolsButton('Calculator', 'calculator', 'calculator') + toolsButton('Reference', 'reference', 'reference') :
      inReview ? '' : toolsButton('Highlights &amp; Notes', 'notes', 'notes', `aria-expanded="${notesOpen}"`)}
    ${toolsButton('More', 'tools', 'more', `aria-expanded="${testPopover === 'tools'}"`)}</div>
    ${testPopover === 'directions' ? `<section class="directions-popover" aria-label="Directions"><div class="popover-head"><strong>${sectionName[m.section]} Directions</strong>${button(icon('close'), 'directions', 'popover-close', 'aria-label="Close directions"')}</div>
      <p>${m.section === 'math' ? 'Solve each problem and choose the best answer or enter your response. You may use the calculator throughout this section.' : 'Read each passage and question carefully. Choose the best answer from the four choices.'}</p>
      <p>Review any questions in this module before moving on.</p></section>` : ''}
    ${testPopover === 'tools' ? `<section class="more-popover" aria-label="More testing tools">
      ${!inReview ? button(readingGuide ? 'Turn Off Line Reader' : 'Line Reader', 'guide', 'ghost') : ''}
      ${!inReview && m.section === 'math' ? button('Highlights &amp; Notes', 'notes', 'ghost') : ''}
      ${!inReview && (isPreview() || attempt.exam.accommodations?.readAloud) ? button(speech ? 'Stop reading' : 'Read aloud', 'speak', 'ghost', `aria-pressed="${Boolean(speech)}"`) : ''}
      ${canPause() ? button('Pause practice', 'pause', 'ghost') : ''}
      ${button('Keyboard shortcuts', 'shortcuts', 'ghost')}
      ${button('Exit to your tests', 'library', 'ghost')}</section>` : ''}</header>
    <div class="practice-banner">${practiceBanner()}</div>`;
}
function testFooter(inReview) {
  const length = currentModule().questions.length;
  return `<footer class="test-footer"><div class="test-wordmark">Greenbook</div>
    <div class="navigator">${inReview ? '' : button(`<span>Question ${currentKey() + 1} of ${length}</span>${icon(testPopover === 'navigator' ? 'chevron' : 'up')}`, 'navigator', 'navigator-toggle', `aria-expanded="${testPopover === 'navigator'}"`)}</div>
    <div class="test-controls">${inReview ? button('Back', 'back-test', 'secondary', 'aria-label="Back to question"') : currentKey() > 0 ? button('Back', 'previous', 'secondary') : ''}
    ${button(inReview ? 'Submit module' : currentKey() + 1 === length ? 'Review' : 'Next', inReview ? 'submit-module' : 'next', 'primary')}</div></footer>
    ${testPopover === 'navigator' && !inReview ? `<section class="question-popover" aria-label="Question navigator">
      <div class="question-popover-head"><strong>${questionsTitle()}</strong>${button(icon('close'), 'navigator', 'popover-close', 'aria-label="Close question navigator"')}</div>
      ${tiles(true)}${button('Review module', 'module-review', 'navigator-review')}</section>` : ''}`;
}
function reviewModule() {
  return `<div class="exam-shell exam-review">${skipLink}${testHeader(true)}<main class="check-work" id="main-content" tabindex="-1">
    <h1>Check your work</h1><p>Review your answers, revisit marked questions, and answer anything you skipped. There’s no penalty for guessing.</p>
    ${isPreview() ? '' : '<p>When the timer reaches zero, you’ll move on automatically.</p>'}
    <section class="check-work-panel" aria-label="Module questions"><div><h2>${questionsTitle()}</h2><p class="check-work-count">${currentModule().questions.filter((_, index) => !hasResponse(index)).length} unanswered · ${Object.values(flags()).filter(Boolean).length} marked for review</p></div>${tiles()}</section>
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
  const passage = `<div class="passage-text" data-annotate="passage">${annotationContent(q, 'passage')}</div>`;
  const displayedSplit = Math.min(75, splitPosition + (notesOpen ? 17 : 0));
  return `<div class="exam-shell">${skipLink}${testHeader(false)}
    <main id="main-content" tabindex="-1" class="test-main ${visual ? '' : 'no-passage'}" style="--split:${displayedSplit}%">
    ${visual ? `<section class="test-passage" id="passage-panel" aria-label="Question context"><div class="passage-content">
      ${isNumericMath ? numericDirections : passage + imageMarkup(q)}
      </div>${notesOpen ? notesPane() : ''}</section>
      <button type="button" class="split-handle" role="separator" aria-label="Resize reading and question panels" aria-controls="passage-panel" aria-orientation="vertical" aria-valuemin="${notesOpen ? 42 : 25}" aria-valuemax="75" aria-valuenow="${displayedSplit}">${icon('split')}</button>` : ''}
    <section class="test-question" aria-label="Question ${key + 1}"><div class="question-bar"><span class="number-tag">${key + 1}</span>
    ${button(icon('bookmark') + '<span>Mark for Review</span>', 'flag', 'flag-button', `aria-pressed="${flagged}"`)}
    ${isMC ? button(icon('eliminator') + '<span>Eliminate</span>', 'elimination', 'eliminate-toggle', `aria-label="Toggle option eliminator" aria-keyshortcuts="Control+Alt+O" aria-pressed="${eliminating}"`) : ''}</div>
    ${isNumericMath ? passage + imageMarkup(q) : ''}
    ${q.rich?.prompt ? `<div class="prompt" role="heading" aria-level="1" data-annotate="prompt">${annotationContent(q, 'prompt')}</div>` : `<h1 class="prompt" data-annotate="prompt">${annotationContent(q, 'prompt')}</h1>`}
    ${isMC ? `<div class="choice-list" role="group" aria-label="Answer choices">${q.choices.map((_, i) => {
      const letter = letters[i];
      const removed = Boolean(crossed()[key]?.[letter]);
      return `<div class="choice-row ${removed ? 'crossed' : ''}">
        ${button(`<span class="letter">${letter}</span><span class="choice-text">${questionText(q, 'choices', i)}</span>`, 'choose', `choice ${selected === letter ? 'selected' : ''}`,
          `data-letter="${letter}" aria-pressed="${selected === letter}" ${removed ? 'disabled' : ''}`)}
        ${eliminating ? button(removed ? 'Undo' : `<span class="eliminate-letter">${letter}</span>`, 'cross', `eliminate ${removed ? 'undo' : ''}`, `data-letter="${letter}" aria-label="${removed ? 'Restore' : 'Eliminate'} choice ${letter}"`) : ''}</div>`;
    }).join('')}</div>` : `<label class="field numeric"><span class="sr-only">Your answer</span><input autocomplete="off" spellcheck="false" id="numeric-answer" value="${escape(selected)}" maxlength="${satNumeric() ? 6 : 100}" aria-describedby="numeric-hint numeric-format" aria-invalid="${Boolean(satNumeric() && selected && !validSatResponse(selected))}">
      <span id="numeric-hint">Answer preview <output id="answer-preview">${escape(selected)}</output></span><span id="numeric-format" class="numeric-format" aria-live="polite">${numericFormat(selected)}</span></label>`}
    ${notesOpen && !visual ? notesPane() : ''}</section></main>
    ${readingGuide ? `<aside class="reading-guide" aria-label="Line Reader" style="left:${lineReader.x}px;top:${lineReader.y}px">
    <div class="reader-toolbar"><button type="button" class="reader-handle" aria-label="Move line reader with arrow keys">⠿</button>
    ${button(icon('close'), 'guide', 'popover-close', 'aria-label="Close Line Reader"')}</div>
    <div class="reader-shade"><span>Drag the handle or use the arrow keys to move the line reader.</span></div><div class="reader-slot"></div><div class="reader-shade"></div></aside>` : ''}
    ${testFooter(false)}</div>`;
}

function numericFormat(value) {
  if (!satNumeric()) return '';
  return value && !validSatResponse(value) ? 'Enter an integer, decimal, or fraction. Use up to 5 characters, or 6 with a minus sign.' : '';
}

function navigateQuestion(index) {
  const m = currentModule();
  if (index < 0 || index >= m.questions.length) return;
  stopSpeech();
  attempt.question = index;
  testPopover = '';
  attempt.phase = 'test';
  save();
  show('test');
}
function goToReview() {
  stopSpeech();
  attempt.phase = 'module-review';
  testPopover = '';
  timerHidden = false;
  save();
  show('module-review');
}
function announce(message) {
  announcements.textContent = message;
}

function openShortcuts() {
  dialog(`<h2>Keyboard shortcuts</h2><dl class="shortcut-guide">${shortcutGuide.map(([label, keys]) => `<div><dt>${label}</dt><dd><kbd>${keys}</kbd></dd></div>`).join('')}</dl><div class="actions">${button('Close', 'close', 'primary')}</div>`, 'Keyboard shortcuts');
}

function crossChoice(letter) {
  if (!letters.includes(letter)) return;
  if (view === 'drill') {
    const session = drillSession();
    if (!session?.item?.question.choices.length || session.checked) return;
    const removed = toggleEliminated(session.crossed ??= {}, letter);
    session.eliminating = true;
    if (removed && session.response === letter) session.response = '';
  } else {
    if (view !== 'test' || !currentModule().questions[currentKey()].choices.length) return;
    const key = currentKey();
    const removed = toggleEliminated(crossed()[key] ??= {}, letter);
    eliminating = true;
    if (removed && responses()[key] === letter) delete responses()[key];
  }
  save();
  show(view, 'cross', { letter });
}
function reviewResults() {
  const exam = result.exam;
  const report = getSatReport(exam, result.responses);
  const { rows, sections, total } = report;
  const correct = rows.filter(row => row.correct).length;
  const estimate = total ?? (sections.length === 1 ? sections[0].estimate : null);
  const filtered = rows.filter(row => resultFilter === 'all' || (resultFilter === 'missed' ? !row.correct : row.module.section === resultFilter));
  const targeted = followupQuestions(report, studyPool());
  return shell(`<section class="panel results-summary"><p class="eyebrow">Practice complete</p><h1>${escape(exam.title)}</h1>
    ${estimate === null ? `<div class="score-figure">${correct}<span> / ${rows.length}</span></div>` : `<div class="score-figure">${estimate}<span> / ${total === null ? 800 : 1600}</span></div><p>Greenbook score estimate</p>`}
    <p>${estimate === null ? 'Correct answers' : `${correct} of ${rows.length} correct`} · ${Math.round(correct / rows.length * 100)}% accuracy</p>
    <div class="score-grid">${sections.map(({ section, correct, count, estimate }) => `<div><strong>${sectionName[section]}</strong><span>${estimate === null ? '' : `${estimate} / 800 estimated · `}${correct} / ${count} correct</span></div>`).join('')}</div>
    ${estimate === null ? '' : '<p class="study-caption">Greenbook estimates your score from question difficulty, accuracy, and the second-module route. Two pretest items per module are excluded.</p>'}
    <div class="actions">${targeted.length ? button(`Practice ${targeted.length} follow-up questions`, 'targeted-start', 'primary') : ''}${button('Download score report', 'report-download', 'secondary')}${button('Back to your tests', 'library', 'ghost')}</div></section>
    <section class="panel domain-report" aria-label="Performance by domain"><h2>Performance by domain</h2>${domainSummary(sections)}</section>
    <section class="library"><div class="section-head"><h2>Answer review</h2>
    <label class="field">Filter<select id="result-filter"><option value="all">All questions</option><option value="missed" ${resultFilter === 'missed' ? 'selected' : ''}>Missed or skipped</option>${sections.map(({ section }) =>
      `<option value="${section}" ${resultFilter === section ? 'selected' : ''}>${sectionName[section]}</option>`).join('')}</select></label></div>
    <div class="review-list">${filtered.length ? filtered.map(({ question: q, module: m, moduleIndex: mi, questionIndex: qi, response, correct: right, scored }) => {
      const answer = value => q.choices.length && letters.includes(value)
        ? `${value}. ${questionText(q, 'choices', letters.indexOf(value))}` : escape(value);
      return `<details class="review-item"><summary><span>Module ${mi + 1} · Q${qi + 1} · ${escape(q.skill || sectionName[m.section])}${q.difficulty ? ` · <span class="question-difficulty">${escape(q.difficulty)}</span>` : ''}${scored ? '' : ' · Pretest item'}</span><span class="badge ${right ? 'correct' : 'incorrect'}">${right ? 'Correct' : response ? 'Incorrect' : 'Skipped'}</span></summary>
      <div class="review-content">${q.passage || q.rich?.passage ? `<div class="passage-text">${questionText(q, 'passage')}</div>` : ''}${imageMarkup(q)}
      <div class="prompt">${questionText(q, 'prompt')}</div>${q.choices.length ? `<ol type="A" class="option-review">${q.choices.map((_, i) => `<li><div>${questionText(q, 'choices', i)}</div><small>${letters[i] === q.answer ? 'Correct answer' : 'Incorrect option'}${letters[i] === response ? ' · Your choice' : ''}</small>${q.rationales?.[i] ? `<p>${escape(q.rationales[i])}</p>` : ''}</li>`).join('')}</ol>` : ''}
      <div><strong>Your answer:</strong> ${response ? answer(response) : 'Skipped'}</div><div><strong>Correct answer:</strong> ${answer(q.answer)}</div>
      ${q.explanation || q.rich?.explanation ? `<div class="passage-text">${questionText(q, 'explanation')}</div>` : ''}</div></details>`;
    }).join('') : '<p class="notice">No questions match this filter.</p>'}</div></section>`);
}

function domainSummary(sections) {
  return `<div class="domain-grid">${sections.map(({ section, domains }) => `<section><h3>${sectionName[section]}</h3><ul>${domains.map(({ skill, correct, count }) => `<li><span>${escape(skill)}</span><strong>${correct} / ${count}</strong></li>`).join('')}</ul></section>`).join('')}</div>`;
}

function downloadReport() {
  const { exam, responses, finished } = result;
  const { rows, sections, total } = getSatReport(exam, responses);
  const title = escape(exam.title);
  const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
    <style>body{font:16px/1.5 system-ui;max-width:850px;margin:2rem auto;padding:0 1rem;color:#182833}h1,h2{line-height:1.2}table{border-collapse:collapse;width:100%;margin-bottom:2rem}caption{text-align:left;font-weight:700}td,th{text-align:left;padding:.45rem;border-bottom:1px solid #ccc}.domain-grid li span{margin-inline-end:1rem}@media print{tr{break-inside:avoid}}</style>
    <h1>${title}</h1><p>${escape(new Date(finished).toLocaleDateString())} · ${rows.filter(row => row.correct).length} of ${rows.length} correct</p>
    ${total === null ? '' : `<p><strong>Greenbook score estimate</strong> ${total} / 1600</p>`}
    <ul>${sections.map(({ section, correct, count, estimate }) => `<li>${sectionName[section]} · ${correct} / ${count} correct${estimate === null ? '' : ` · ${estimate} / 800 estimated`}</li>`).join('')}</ul>
    <h2>Performance by domain</h2>${domainSummary(sections)}
    <h2>Answer summary</h2><table><thead><tr><th>Module</th><th>Question</th><th>Domain</th><th>Entered</th><th>Answer</th><th>Result</th></tr></thead><tbody>${rows.map(({ moduleIndex, questionIndex, question, response, correct, scored }) => `<tr><td>${moduleIndex + 1}</td><td>${questionIndex + 1}</td><td>${escape(question.skill)}</td><td>${escape(response || 'Skipped')}</td><td>${escape(question.answer)}</td><td>${correct ? 'Correct' : response ? 'Incorrect' : 'Skipped'}${scored ? '' : ' · Pretest'}</td></tr>`).join('')}</tbody></table>
    <p>Independent SAT practice by Greenbook</p></html>`;
  download(body, 'greenbook-sat-score-report.html', 'text/html;charset=utf-8');
}


const views = {
  welcome: () => welcomePage({ brand, button, skipLink, hosted, notice: sessionNotice(), signedIn: Boolean(account),
    returning: Boolean(account || hasGuestProgress({ exams, attempt, history, study })) }),
  home, library: testLibrary, builder, ready, break: breakPage, paused: pausedPage, 'preview-complete': previewComplete, 'sat-setup': satSetup, test: testPage, 'module-review': reviewModule, results: reviewResults,
  'study-setup': () => libraryFrame(studyViews.setup(studyPool(), studyFilters, generatedQuestionCount)),
  'timed-setup': () => libraryFrame(studyViews.timed()),
  drill: () => libraryFrame(studyViews.drill(drillSession(), study, dueItems(studyPool(), study.records).length, drillMode === 'free' && drillPool().length > 1, drillMode)),
  progress: () => libraryFrame(studyViews.progress(study, studyPool())),
};
function show(next, focusAction, focusAttributes = {}) {
  const changed = view !== next;
  if (changed && view === 'test') stopSpeech();
  if (changed && view === 'drill') resetMathTools();
  const keepPosition = !changed && next === 'test' && focusAction;
  const panels = ['.test-main', '.test-passage', '.test-question'];
  const positions = keepPosition ? panels.map(selector => app.querySelector(selector)?.scrollTop ?? 0) : [];
  view = next;
  app.innerHTML = views[view]();
  if (accountSync) updateSyncStatus();
  for (const image of app.querySelectorAll('.question-rich .question-figure')) {
    const choice = image.closest('.choice');
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'figure-open';
    control.dataset.action = 'figure';
    control.setAttribute('aria-label', `Enlarge figure. ${image.alt}`);
    if (choice) {
      if (choice.parentElement.querySelector('.figure-open')) continue;
      control.textContent = 'Enlarge figure';
      control.classList.add('figure-choice');
      choice.parentElement.append(control);
    } else if (!image.closest('button, label')) {
      image.replaceWith(control);
      control.append(image);
    }
  }
  if (keepPosition) panels.forEach((selector, i) => {
    const panel = app.querySelector(selector);
    if (panel) panel.scrollTop = positions[i];
  });
  if (changed) window.scrollTo(0, 0);
  if (focusAction) {
    const target = [...app.querySelectorAll('[data-action]')].find(node =>
      node.dataset.action === focusAction && Object.entries(focusAttributes).every(([k, v]) => node.dataset[k] === v));
    target?.focus({ preventScroll: true });
  } else if (changed || next === 'test') {
    const heading = app.querySelector('main h1, main [role="heading"][aria-level="1"]');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }
  clock();
}
function storeDraft() {
  try {
    const updated = validateExam({ ...draft, id: editId ?? makeId() });
    exams = editId ? exams.map(item => item.id === editId ? updated : item) : [updated, ...exams];
    save();
    leaveBuilder('library');
    announce('Test saved.');
  } catch (err) {
    const match = /^modules\[(\d+)\](?:\.questions\[(\d+)\])?\./.exec(err.message);
    if (match) {
      editingModule = Number(match[1]);
      editingQuestion = Number(match[2] ?? 0);
      show('builder');
    }
    const message = match ? err.message.replace(match[0], `Module ${editingModule + 1}${match[2] === undefined ? '' : `, question ${editingQuestion + 1}`} · `) : err.message;
    revealBuilderError(app.querySelector('#builder-error'), message);
  }
}

function leaveBuilder(destination) {
  draft = editId = undefined;
  setDraftDirty(false);
  show(destination);
  applyClerkSessionChange();
  if (accountRefreshPending) {
    accountRefreshPending = false;
    void reopenSession().catch(() => {});
  }
}

function navigateSite(destination) {
  if (view === 'builder') {
    if (draftDirty) confirmAction('Leave the editor?', 'Your unsaved test edits will be discarded.', 'discard-edit', 'Discard edits', `data-destination="${destination}"`);
    else leaveBuilder(destination);
    return;
  }
  if (canPause() && (activeTimedView() || view === 'break') && pauseAttempt(attempt)) save();
  if (activeTimedView()) {
    testPopover = '';
    resetMathTools();
  }
  show(destination);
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
  if (action !== 'module-edit' && action !== 'question-edit') setDraftDirty(true);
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
  if (activeTimedView() && timedOut(attempt)) {
    clock();
    return;
  }
  if (draftActions.has(action)) {
    mutateDraft(action, Number(index), Number(dir));
    return;
  }
  switch (action) {
    case 'welcome': case 'home': case 'library': case 'progress':
      if (action === 'library' && activeTimedView() && !canPause() && !isPreview()) {
        confirmAction('Leave this timed module?', 'Your answers are saved. The timer keeps running and Greenbook will submit the module when time runs out.', 'exit-timed', 'Leave module');
      } else navigateSite(action);
      break;
    case 'exit-timed': navigateSite('library'); break;
    case 'timed-setup': show('timed-setup'); break;
    case 'start-timed': {
      const { section, count } = trigger.dataset;
      if (Number(count) === 2) { satSetupSection = section; show('sat-setup'); break; }
      const exam = timedExam(section, 1, defaultPool.filter(item => item.section === section).map(item => item.question), makeId());
      if (exam) startExam({ ...exam, mode: 'timed' });
      break;
    }
    case 'start-full-sat':
    case 'sat-accommodations': {
      satSetupSection = '';
      show('sat-setup');
      break;
    }
    case 'study-setup': openStudySetup(study.filters); break;
    case 'study-skill': openStudySetup({ section: trigger.dataset.section, topics: [topicKey(trigger.dataset.section, trigger.dataset.skill)] }); break;
    case 'study-resume': drillMode = 'free'; if (drillSession()?.item) show('drill'); break;
    case 'study-review': startDrill('review'); break;
    case 'replace-practice': startDrill('free', studyFilters); break;
    case 'study-next': nextDrill(); break;
    case 'targeted-start': startFollowup(); break;
    case 'targeted-resume': drillMode = 'targeted'; if (drillSession()?.item) show('drill'); break;
    case 'report-download': downloadReport(); break;
    case 'sample-answer': answerSample(trigger); break;
    case 'account': accountDialog(); break;
    case 'account-reconnect': void runAccountAction(modal, async () => {
      try { await reopenSession(true); }
      catch (error) { sessionIssue = true; throw error; }
      if (!account && modal.open) {
        modal.close();
        accountDialog();
      }
    }); break;
    case 'account-sync-now':
      app.querySelector('[data-site-sync-status]')?.focus({ preventScroll: true });
      void accountSync?.flush();
      break;
    case 'google-login': void runAccountAction(modal, async () => {
      const { user } = await signInWithGoogle(googleOAuth, idToken => requestApi('/api/auth/google/session', { method: 'POST', body: { idToken } }));
      await finishSessionLogin(user);
      if (account && modal.open) modal.close();
    }); break;
    case 'github-login': void runAccountAction(modal, async () => {
      const { authorizationUrl } = await requestApi('/api/auth/github/start', { method: 'POST' });
      const destination = new URL(authorizationUrl);
      if (destination.origin !== 'https://github.com' || destination.pathname !== '/login/oauth/authorize') {
        throw new Error('GitHub sign-in could not start. Try again.');
      }
      window.location.assign(destination.href);
    }); break;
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
      void runAccountAction(modal, () => {
        useSnapshot(transferableGuest);
        save();
        announce('Guest progress copied to your account.');
      });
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
    case 'account-retry': void runAccountAction(modal, () => accountSync.flush(), { keepsDraft: true }); break;
    case 'account-keep': void runAccountAction(modal, () => accountSync.replaceRemote(), { keepsDraft: true }); break;
    case 'account-remote': void runAccountAction(modal, async () => {
      const snapshot = await accountSync.useRemote();
      if (accountSync.status() === 'saved') useSnapshot(snapshot ?? {});
    }); break;
    case 'close': modal?.close(); break;
    case 'import': importDialog(); break;
    case 'import-confirm': void importExams(modal, trigger); break;
    case 'template': download(templateCsv, 'greenbook-question-template.csv', 'text/csv;charset=utf-8'); break;
    case 'new': openBuilder(null); break;
    case 'edit': { const exam = getExam(id); if (exam) openBuilder(exam, exam === EXAMPLE_EXAM); break; }
    case 'cancel-edit': navigateSite('library'); break;
    case 'discard-edit': leaveBuilder(trigger.dataset.destination); break;
    case 'save': storeDraft(); break;
    case 'export': {
      const exam = getExam(editId);
      const filename = exam.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'greenbook-test';
      download(JSON.stringify(exam, null, 2), filename + '.json', 'application/json');
      break;
    }
    case 'delete': confirmAction('Delete this test?', `This removes the saved test ${account ? 'from your account' : 'from this browser'}. Previous attempts stay in your results.`, 'confirm-delete', 'Delete test'); break;
    case 'confirm-delete': exams = exams.filter(exam => exam.id !== editId); save(); leaveBuilder('library'); break;
    case 'start': { const exam = getExam(id); if (exam) startExam(exam); break; }
    case 'preview': startExam({
      ...EXAMPLE_EXAM, title: 'SAT test preview', mode: 'preview', breakMinutes: 0,
      modules: Object.keys(sectionName).map(section => ({ section, minutes: 1, questions: EXAMPLE_EXAM.modules.filter(module => module.section === section).flatMap(module => module.questions) })),
    }); break;
    case 'replace-attempt': if (replacementExam) beginAttempt(replacementExam); break;
    case 'resume': replacementExam = undefined; modal?.close(); resumeAttempt(); break;
    case 'launch': launchModule(); break;
    case 'end-break': finishBreak(); break;
    case 'pause':
      if (pauseAttempt(attempt)) { testPopover = ''; resetMathTools(); save(); show('paused'); }
      break;
    case 'continue-timer':
      if (continueAttempt(attempt)) { save(); show(attempt.phase); }
      break;
    case 'timer': timerHidden = !timerHidden; trigger.textContent = timerHidden ? 'Show' : 'Hide'; clock(); break;
    case 'calculator': case 'reference': openMathTool(action); break;
    case 'figure': openFigure(trigger); break;
    case 'speak': speakQuestion(); break;
    case 'shortcuts': openShortcuts(); break;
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
    case 'highlight-range': {
      const [part, start, end] = app.querySelector('#highlight-range').value.split(':');
      addHighlight(part, Number(start), Number(end));
      show('test', 'highlight-range');
      app.querySelector('#highlight-range').value = `${part}:${start}:${end}`;
      announce('Selected text highlighted.');
      break;
    }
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
    case 'elimination':
      if (view === 'drill') {
        drillSession().eliminating = !drillSession().eliminating;
        save();
      } else eliminating = !eliminating;
      show(view, 'elimination');
      break;
    case 'choose':
      if (responses()[currentKey()] === letter) delete responses()[currentKey()];
      else responses()[currentKey()] = letter;
      save();
      show('test', 'choose', { letter });
      break;
    case 'cross': {
      crossChoice(letter);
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
    el.setCustomValidity('');
    drillSession().response = el.value;
    save();
  }
  if (el.id === 'numeric-answer' && activeTimedView()) {
    if (timedOut(attempt)) { clock(); return; }
    responses()[currentKey()] = el.value;
    app.querySelector('#answer-preview').textContent = el.value;
    app.querySelector('#numeric-format').textContent = numericFormat(el.value);
    el.setAttribute('aria-invalid', String(Boolean(numericFormat(el.value))));
    save();
  }
  if (el.id === 'question-note' && view === 'test') { questionAnnotation(true).note = el.value; save(); }
  if (view !== 'builder' || !el.dataset.field || el.matches('select')) return;
  setDraftDirty(true);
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
  setDraftDirty(true);
  const field = el.dataset.field;
  if (field === 'answer' || field === 'difficulty') activeQuestion()[field] = el.value;
  else {
    if (field === 'section') activeModule().section = el.value;
    if (field === 'type') {
      const question = activeQuestion();
      question.choices = el.value === 'mc' ? ['', '', '', ''] : [];
      question.answer = '';
      delete question.rationales;
      if (question.rich) delete question.rich.choices;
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
    } else if (matching.length) startFilteredPractice();
  }
  if (kind === 'sat') {
    const settings = practiceSettings({
      timeMultiplier: fields.get('timeMultiplier'), breaks: fields.get('breaks'), readAloud: fields.has('readAloud'),
    });
    startSat(settings, satSetupSection);
  }
  if (kind === 'answer') {
    const session = drillSession();
    const response = String(fields.get('response') ?? '').trim();
    if (!session?.item || session.checked || !response || session.crossed?.[response]) return;
    const question = session.item.question;
    if (session.mode === 'targeted' && !question.choices.length && !validSatResponse(response)) {
      const input = form.elements.response;
      input.setCustomValidity('Use up to five characters, or six including a minus sign. Enter an integer, decimal, or fraction.');
      input.reportValidity();
      return;
    }
    const correct = session.mode === 'targeted' ? gradeExamQuestion({ mode: 'sat' }, question, response) : undefined;
    session.correct = recordAnswer(study, session.item, response, Date.now(), correct);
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
  addHighlight(part, start, end);
  selection.removeAllRanges();
  show('test', 'highlight');
}

function addHighlight(part, start, end) {
  const annotation = questionAnnotation(true);
  const spans = [...annotation.highlights.filter(item => item.part === part), { part, start, end }].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  annotation.highlights = [...annotation.highlights.filter(item => item.part !== part), ...merged];
  save();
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

document.addEventListener('keydown', event => {
  if (!['test', 'module-review', 'drill', 'break', 'paused'].includes(view) || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape' && testPopover) {
    event.preventDefault();
    const trigger = testPopover;
    testPopover = '';
    show(view, trigger);
    return;
  }
  if (event.key === 'F1') { event.preventDefault(); openShortcuts(); return; }
  const shortcut = practiceShortcut(event);
  if (!shortcut) return;
  let { action, letter } = shortcut;
  if (view === 'paused' && action === 'pause') action = 'continue-timer';
  if (view === 'module-review') action = ({ previous: 'back-test', next: 'submit-module' })[action] ?? action;
  if (action === 'cross' && !timedOut(attempt ?? {}) && (view === 'test' || view === 'drill')) {
    event.preventDefault();
    crossChoice(letter);
    return;
  }
  if (view === 'drill' && action === 'choose') {
    const input = app.querySelector(`input[name="response"][value="${letter}"]:not(:disabled)`);
    if (input) { event.preventDefault(); input.click(); input.focus(); }
    return;
  }
  const direct = app.querySelector(`[data-action="${action}"]${letter ? `[data-letter="${letter}"]` : ''}:not(:disabled)`);
  if (direct) { event.preventDefault(); direct.click(); return; }
  const inMore = view === 'test' && ['guide', 'notes', 'speak', 'pause'].includes(action);
  if (inMore || view === 'module-review' && action === 'pause') {
    const tools = app.querySelector('[data-action="tools"]');
    if (testPopover !== 'tools') tools?.click();
    const control = app.querySelector(`[data-action="${action}"]`);
    if (control) { event.preventDefault(); control.click(); }
  }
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
app.innerHTML = '<main class="page" aria-busy="true"><p role="status">Opening Greenbook…</p></main>';
void reopenSession().catch(() => { sessionIssue = true; }).finally(() => {
  if (view === 'boot') useSnapshot(saved, hasGuestProgress(saved) ? 'home' : 'welcome');
  finishGitHubSignIn();
});
