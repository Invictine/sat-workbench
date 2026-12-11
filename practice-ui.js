import { DIFFICULTIES } from './data.js';
import { MAX_CUSTOM_QUESTIONS, SAT_FORMAT, dueItems, filterPool, normalizeFilters, skillStats, studyDay, studyWeek, topicKey } from './practice.js';

const titleCase = value => value.charAt(0).toUpperCase() + value.slice(1);
const letters = ['A', 'B', 'C', 'D'];

export function createPracticeViews({ button, escape, imageMarkup, icon, questionText }) {
  const sectionLabel = section => SAT_FORMAT[section]?.name;
  const option = (value, label, selected) => `<option value="${escape(value)}" ${value === selected ? 'selected' : ''}>${escape(label)}</option>`;

  function reviewAction(study, due) {
    const resumable = Boolean(study.reviewSession?.item);
    return button(resumable ? 'Resume review' : 'Review questions', 'study-review', 'secondary small', due || resumable ? '' : 'disabled');
  }

  function reviewEmpty(study, due) {
    if (due || study.reviewSession?.item) return '';
    return `<div class="review-empty"><p>No questions are due yet. Missed questions return here after a short delay.</p>${button('Choose questions', 'study-setup', 'secondary small')}</div>`;
  }

  function overview(study, due, resume = '') {
    const done = study.days[studyDay()] ?? 0;
    return `<section class="study-overview" aria-labelledby="study-title">
      ${resume}
      <header class="practice-welcome"><h1 id="study-title">Practice</h1></header>
      <section class="full-test-card" aria-labelledby="full-test-title">
        <div class="full-test-copy"><h2 id="full-test-title">Full-length digital SAT</h2>
          <p>Take four timed modules. The second module in each section adapts to your answers. You can choose extended time and extra breaks.</p>
          <div class="actions">${button('Set up full-length SAT', 'start-full-sat', 'primary full-test-start')}${button('Try the preview', 'preview', 'ghost full-test-preview')}</div></div>
        <div class="full-test-facts" aria-label="Full-length SAT format">
          <div><strong>98</strong><span>questions</span></div><div><strong>2h 14m</strong><span>testing time</span></div>
          <p><span>Reading &amp; Writing</span><strong>64 min</strong></p><p><span>Math</span><strong>70 min</strong></p>
          <p class="full-test-break"><span>Break between sections</span><strong>10 min</strong></p>
        </div>
      </section>
      <div class="practice-desk"><section aria-labelledby="practice-options"><h2 id="practice-options">Choose your practice</h2><div class="study-paths">
        <div class="practice-path"><span class="path-icon">${icon('exam')}</span><div><h3>Topic practice</h3><p>Choose your topics and get feedback as you go.</p></div><div class="actions">${button(study.session?.mode === 'free' ? 'Resume practice' : 'Choose questions', study.session?.mode === 'free' ? 'study-resume' : 'study-setup', 'secondary small')}${study.session?.mode === 'free' ? button('Change filters', 'study-setup', 'ghost small') : ''}</div></div>
        <div class="practice-path"><span class="path-icon">${icon('stopwatch')}</span><div><h3>Timed practice</h3><p>Practice a module, a section, or with extended time.</p></div>${button('Timing options', 'timed-setup', 'secondary small')}</div>
        <div class="practice-path"><span class="path-icon">${icon('bookmark')}</span><div><h3>Spaced review</h3><p data-due-summary>${reviewSummary(due)}</p></div>${reviewAction(study, due)}</div>
        ${study.targetedSession?.item ? `<div class="practice-path"><span class="path-icon">${icon('pin')}</span><div><h3>Follow-up practice</h3><p>Return to the questions picked from your results.</p></div>${button('Resume follow-up', 'targeted-resume', 'secondary small')}</div>` : ''}
      </div></section>
      <section class="goal-card" aria-label="Daily question goal"><h2>Daily goal</h2><div class="goal-figure"><strong data-today-count>${done}</strong><span>of ${study.goal} questions</span></div>
      <progress value="${Math.min(done, study.goal)}" max="${study.goal}" aria-label="Daily question goal progress"></progress>
      <form data-study-form="goal" class="goal-form"><label for="study-goal">Questions per day</label><div><input id="study-goal" name="goal" type="number" min="1" max="500" value="${study.goal}" required><button class="btn secondary small" type="submit">Save goal</button></div></form></section></div></section>`;
  }

  function setup(items, filters, questionCount = 20) {
    const normalized = normalizeFilters(filters);
    const { section, topics: selectedTopics, difficulties } = normalized;
    const selected = new Set(selectedTopics);
    const sections = section ? [section] : Object.keys(SAT_FORMAT);
    const matching = filterPool(items, normalized).length;
    const maxCount = Math.min(matching, MAX_CUSTOM_QUESTIONS);
    const count = Math.max(1, Math.min(maxCount, questionCount));
    const levels = [...DIFFICULTIES, 'unrated'];
    const topicGroups = sections.map(key => {
      const topics = [...new Set(items.filter(item => item.section === key).map(item => item.skill))].sort((a, b) => a.localeCompare(b));
      const checkedCount = topics.filter(topic => selected.has(topicKey(key, topic))).length;
      return `<fieldset class="topic-group" data-topic-section="${key}"><legend>${escape(sectionLabel(key))}</legend>
        <div class="topic-group-actions"><span>${checkedCount} of ${topics.length} selected</span>
          <button type="button" class="topic-action" data-topic-action="all" data-topic-section="${key}">Select all</button>
          <button type="button" class="topic-action" data-topic-action="none" data-topic-section="${key}">Clear</button></div>
        <div class="topic-options">${topics.map(topic => {
          const value = topicKey(key, topic);
          return `<label class="topic-option"><input type="checkbox" name="topics" value="${escape(value)}" ${selected.has(value) ? 'checked' : ''}><span>${escape(topic)}</span></label>`;
        }).join('')}</div></fieldset>`;
    }).join('');
    return `<section class="study-page" aria-labelledby="study-title"><div class="study-heading"><h1 id="study-title">Choose questions</h1><p>Filter by section, topic, or difficulty. If you leave the visible topics or difficulty options unchecked, Greenbook includes them all.</p></div>
      <form class="study-settings" data-study-form="practice"><div class="study-fields">
      <div class="field"><label for="practice-section">Section</label><select id="practice-section" name="section">${option('', 'Both sections', section)}${Object.entries(SAT_FORMAT).map(([key, format]) => option(key, format.name, section)).join('')}</select></div>
      <fieldset class="topic-group"><legend>Difficulty</legend><div class="topic-options">${levels.map(value => `<label class="topic-option"><input type="checkbox" name="difficulties" value="${value}" ${difficulties.includes(value) ? 'checked' : ''}><span>${titleCase(value)}</span></label>`).join('')}</div></fieldset></div>
      <p class="study-caption topic-hint">Choose topics</p>
      <div class="topic-picker" aria-label="Choose topics">${topicGroups}</div>
      <div class="study-settings-footer"><p role="status">${matching ? `${matching} matching ${matching === 1 ? 'question' : 'questions'}` : 'No matches. Choose another topic or difficulty.'}</p>
      <button type="submit" name="mode" value="practice" formnovalidate class="btn primary" ${matching ? '' : 'disabled'}>Start practice</button></div>
      <div class="study-settings-footer"><label class="field" for="practice-question-count">Questions in generated test<input id="practice-question-count" name="questionCount" type="number" min="1" max="${maxCount || 1}" value="${count}" required ${matching ? '' : 'disabled'}></label>
      <button type="submit" name="mode" value="generate" class="btn secondary" ${matching ? '' : 'disabled'}>Generate test with selected length</button></div></form></section>`;
  }

  function timed() {
    return `<section class="study-page" aria-labelledby="study-title"><div class="study-heading"><h1 id="study-title">Timed practice</h1><p>Practice one module, an adaptive section, or the full SAT.</p></div>
      <div class="timed-options">${Object.entries(SAT_FORMAT).map(([section, format]) => `<article class="timed-option"><h2>${format.name}</h2>
      <p>${format.count} questions and ${format.minutes} minutes per module. A full section is ${format.count * 2} questions and ${format.minutes * 2} minutes.</p>
      <div class="actions">${button('One module', 'start-timed', 'secondary', `data-section="${section}" data-count="1" aria-label="One ${format.name} module"`)}${button('Full section', 'start-timed', 'primary', `data-section="${section}" data-count="2" aria-label="Full ${format.name} section"`)}</div></article>`).join('')}</div>
      <div class="study-settings-footer"><p>98 questions across four modules with a 10-minute break.</p>${button('Set up full-length SAT', 'start-full-sat', 'secondary')}</div>
      </section>`;
  }

  function drill(session, study, due, canSkip, drillMode) {
    if (!session?.item) return `<section class="study-page study-heading">${drillMode === 'targeted'
      ? `<h1>Follow-up complete</h1>${button('Back to practice', 'home', 'primary')}` : drillMode === 'review'
      ? `<h1>Review complete</h1><p>You’re caught up on due questions. Missed answers return after a short delay.</p>${button('Back to practice', 'home', 'primary')}`
      : `<h1>No matching questions</h1><p>Choose a different topic or difficulty to continue.</p>${button('Change filters', 'study-setup', 'primary')}`}</section>`;
    const { item, response, checked, correct, mode, answered } = session;
    const { question, section, skill } = item;
    const record = study.records[item.key];
    const selectedAnswer = question.choices.length ? `${escape(question.answer)}. ${questionText(question, 'choices', letters.indexOf(question.answer))}` : escape(question.answer);
    const done = study.days[studyDay()] ?? 0;
    const title = { review: 'Spaced review', targeted: 'Follow-up practice', free: 'Free-range practice' }[mode];
    const eliminating = Boolean(session.eliminating) && !checked;
    return `<section class="study-page drill-page"><div class="study-heading drill-heading"><div><h1>${title}</h1><p>${sectionLabel(section)} · ${escape(skill)} · ${escape(titleCase(question.difficulty || 'unrated'))}</p></div>
      <div class="actions">${section === 'math' ? button(icon('calculator') + '<span>Calculator</span>', 'calculator', 'secondary small') + button(icon('reference') + '<span>Reference</span>', 'reference', 'secondary small') : ''}${button('Finish for now', 'home', 'ghost small')}</div></div>
      <div class="drill-summary"><span>${answered} answered this session</span><span>${done} / ${study.goal} today${mode === 'review' ? ` · ${due} due` : ''}</span></div>
      <div class="drill-work ${question.passage || question.rich?.passage || question.image ? 'has-context' : ''}">${question.passage || question.rich?.passage || question.image ? `<aside class="drill-context" aria-label="Question context">${question.passage || question.rich?.passage ? `<div class="passage-text">${questionText(question, 'passage')}</div>` : ''}${imageMarkup(question)}</aside>` : ''}
      <form data-study-form="answer" class="drill-form"><h2 id="drill-prompt" tabindex="-1">${questionText(question, 'prompt')}</h2>
      ${question.choices.length ? `${!checked ? `<div class="drill-tools">${button(icon('eliminator') + '<span>Eliminate choices</span>', 'elimination', 'secondary small', `aria-pressed="${eliminating}" aria-keyshortcuts="Control+Alt+O"`)}${button('Shortcuts', 'shortcuts', 'ghost small')}</div>` : ''}
      <fieldset class="drill-choices" aria-labelledby="drill-prompt" ${checked ? 'disabled' : ''}>${question.choices.map((_, i) => {
        const letter = letters[i];
        const status = checked && (letter === question.answer ? 'drill-right' : letter === response ? 'drill-wrong' : '');
        const removed = Boolean(session.crossed?.[letter]);
        return `<div class="drill-choice-row ${removed ? 'crossed' : ''}"><label class="choice ${status || ''}"><input type="radio" name="response" value="${letter}" ${letter === response ? 'checked' : ''} ${removed && !checked ? 'disabled' : ''} required><span class="letter" aria-hidden="true">${letter}</span><span class="choice-text">${questionText(question, 'choices', i)}</span></label>${eliminating ? button(removed ? 'Undo' : '×', 'cross', 'secondary small drill-cross', `data-letter="${letter}" aria-label="${removed ? 'Restore' : 'Eliminate'} choice ${letter}"`) : ''}</div>`;
      }).join('')}</fieldset>` : `<label class="field numeric drill-number">Your answer<input name="response" value="${escape(response)}" required maxlength="100" autocomplete="off" spellcheck="false" ${checked ? 'readonly' : ''}></label>`}
      ${checked ? `<div class="drill-feedback ${correct ? 'drill-right' : 'drill-wrong'}" role="status"><strong>${correct ? 'Correct' : 'Incorrect'}</strong>${correct ? '' : `<div>Correct answer: ${selectedAnswer}</div>`}
      ${question.explanation || question.rich?.explanation ? `<div>${questionText(question, 'explanation')}</div>` : ''}${record?.missed ? `<p class="study-caption">${correct ? `Next review ${escape(new Date(record.due).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }))}.` : 'This question will be due again in 10 minutes.'}</p>` : ''}</div>` : ''}
      <div class="actions drill-actions">${checked ? button('Next question', 'study-next', 'primary') : `<button type="submit" class="btn primary">Check answer</button>${mode === 'free' && canSkip ? button('Skip', 'study-next', 'ghost') : ''}`}</div></form></div></section>`;
  }

  function progress(study, items) {
    const rows = skillStats(study.records, items);
    const available = new Set(items.map(item => JSON.stringify([item.section, item.skill])));
    const week = studyWeek(study.days);
    const chartMax = Math.max(study.goal, ...week.map(day => day.count));
    const due = dueItems(items, study.records).length;
    const answered = Object.values(study.days).reduce((sum, day) => sum + day, 0);
    const accuracyStatus = ({ accuracy, unique }) => unique < 5 ? 'Keep practicing' : accuracy >= 80 ? 'Strength' : accuracy < 60 ? 'Focus area' : 'Developing';
    return `<section class="study-page" aria-labelledby="study-title"><div class="study-heading drill-heading"><div><h1 id="study-title">Your progress</h1><p>${answered} answers recorded · ${due} due for review</p></div>${reviewAction(study, due)}</div>
      ${reviewEmpty(study, due)}
      <section class="progress-week"><div class="goal-top"><h2>Last 7 days</h2><p>${study.goal} questions per day</p></div>
      <figure class="study-chart" aria-label="Questions answered over the last seven days"><div class="chart-goal" style="--height:${100 * study.goal / chartMax}%" aria-hidden="true"></div>
      ${week.map((day, i) => `<div class="chart-day ${i === 6 ? 'chart-today' : ''}" aria-label="${escape(day.label)}, ${day.count} answers"><div class="chart-bar" style="--height:${100 * day.count / chartMax}%"><span>${day.count}</span></div><span class="chart-day-label">${i === 6 ? 'Today' : escape(day.label)}</span></div>`).join('')}</figure></section>
      <section class="skill-section"><h2>Skills by topic</h2><p>Accuracy uses your first answer to each question. Strengths and focus areas appear after five different questions in a topic.</p>
      ${Object.entries(SAT_FORMAT).map(([section, format]) => `<div class="skill-group"><h3>${format.name}</h3><ul>${rows.filter(row => row.section === section).map(row => {
        const status = accuracyStatus(row);
        const key = JSON.stringify([section, row.skill]);
        return `<li class="skill-row"><div class="skill-name"><strong>${escape(row.skill)}</strong><span>${row.unique} ${row.unique === 1 ? 'question' : 'questions'} · ${row.answers} ${row.answers === 1 ? 'answer' : 'answers'}</span></div>
        <div class="skill-accuracy"><span>${row.accuracy === null ? '—' : `${row.accuracy}%`}</span><progress value="${row.accuracy ?? 0}" max="100" aria-label="${escape(row.skill)} first-attempt accuracy"></progress></div>
        <span class="skill-status" data-status="${status}">${row.unique ? status : 'Start here'}</span>
        ${available.has(key) ? button('Practice', 'study-skill', 'secondary small', `data-section="${section}" data-skill="${escape(row.skill)}" aria-label="Practice ${escape(row.skill)}"`) : ''}</li>`;
      }).join('')}</ul></div>`).join('')}</section></section>`;
  }

  return { overview, setup, timed, drill, progress, reviewSummary };
}

function reviewSummary(due) {
  return due ? `${due} ${due === 1 ? 'question' : 'questions'} due for review.` : 'Missed questions appear here when they’re due.';
}
