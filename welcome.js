const slopeGraph = `<svg class="slope-graph" viewBox="0 0 320 180" role="img" aria-label="A straight line passes through the points (0, 1) and (4, 3).">
  <defs>
    <pattern id="square-grid" width="24" height="24" patternUnits="userSpaceOnUse" x="90" y="14">
      <path d="M0 24V0H24" fill="none" stroke="#c2d8cf" stroke-width="1.2"/>
    </pattern>
  </defs>
  <rect x="4" y="2" width="312" height="176" fill="url(#square-grid)"/>
  <g fill="none" stroke="#567068" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10 134H308m-5-4 5 4-5 4M90 171V7m-4 5 4-5 4 5"/>
    <path d="M42 131v6m24-6v6m48-6v6m24-6v6m24-6v6m24-6v6m24-6v6m24-6v6m24-6v6m24-6v6M87 38h6m-6 24h6m-6 24h6m-6 24h6m-6 48h6"/>
  </g>
  <g fill="#395c51" font-family="Georgia,serif" font-size="14" font-style="italic">
    <text x="298" y="151">x</text><text x="99" y="18">y</text><text x="75" y="150">O</text>
  </g>
  <path d="M14 148 294 8" fill="none" stroke="#207355" stroke-width="3.3" stroke-linecap="round"/>
  <g fill="#104635" stroke="white" stroke-width="2"><circle cx="90" cy="110" r="5.4"/><circle cx="186" cy="62" r="5.4"/></g>
  <g font-family="Georgia,serif" font-size="16" fill="#143e32" stroke="#f7fbf8" stroke-width="5" paint-order="stroke">
    <text x="40" y="102">(0, 1)</text><text x="191" y="82">(4, 3)</text>
  </g>
  <g class="slope-steps" fill="none" stroke="#ad5d18" stroke-dasharray="4 4" stroke-width="2">
    <path d="M97 110H186V69"/>
  </g>
</svg>`;

const pencil = `<svg class="sheet-pencil" viewBox="0 0 32 310" aria-hidden="true">
  <path d="M3 29v235l13 45 13-45V29Z" fill="#f4cd97"/>
  <path d="M16 309 3 264l8-8Z" fill="#cea477"/>
  <path d="m12 295 4 14 4-14Z" fill="#273a34"/>
  <path d="M3 32h8v234l-4-4-4 4Z" fill="#d09328"/>
  <path d="M11 32h10v234l-5-4-5 4Z" fill="#f9c440"/>
  <path d="M21 32h8v234l-4-4-4 4Z" fill="#ffe280"/>
  <path d="M3 19V6Q3 1 8 1h16q5 0 5 5v13Z" fill="#db8473"/>
  <path d="M21 1h3q5 0 5 5v12h-8Z" fill="#ec9d87"/>
  <path d="M3 18h26v20H3Z" fill="#bcc6bd"/><path d="M3 18h7v20H3Z" fill="#86978e"/>
  <path d="M21 18h5v20h-5Z" fill="#e6ede1"/>
  <path d="M3 21h26M3 24h26M3 32h26M3 35h26" stroke="#66796e" stroke-width="1.2"/>
</svg>`;

const modes = [
  ['study-setup', 'Topic practice', 'Choose your topics and get feedback as you go.',
    '<circle cx="15" cy="15" r="11"/><circle cx="15" cy="15" r="6"/><path d="m15 15 11-11m-5 5V4l5-3v4h4l-4 4Z"/>'],
  ['start-full-sat', 'Full-length SAT', 'Take an adaptive test with 98 questions and a 10-minute break.',
    '<circle cx="15" cy="17" r="11"/><path d="M15 6V2m-4 0h8m4 7 3-3m-1-1 2 2M15 11v6l4 2"/>'],
  ['progress', 'Progress & review', 'See results by topic and revisit the questions you missed.',
    '<path d="M4 26h23M6 22v-4m8 4V12m8 10V8M4 12l8-7 5 2 8-6m-5 0h5v5"/>'],
];

function sampleQuestion() {
  return `<section class="sample-sheet" aria-labelledby="sample-title">
    <div class="sample-meta"><span>Math</span><span>Try a question</span></div>
    <h2 id="sample-title">What is the slope of the line shown?</h2>
    ${slopeGraph}
    <div class="sample-options" role="group" aria-label="Answer choices">${['−2', '½', '2', '3'].map((value, index) =>
      `<button type="button" data-action="sample-answer" data-index="${index}" aria-pressed="false"><span>${'ABCD'[index]}</span>${value}</button>`).join('')}</div>
    <div class="sample-feedback" role="status">Select an answer to check your work.</div>
    ${pencil}
  </section>`;
}

export function answerSample(trigger) {
  const sheet = trigger.closest('.sample-sheet');
  const correct = trigger.dataset.index === '1';
  for (const option of sheet.querySelectorAll('[data-action="sample-answer"]')) {
    option.setAttribute('aria-pressed', String(option === trigger));
  }
  sheet.dataset.result = correct ? 'correct' : 'retry';
  sheet.querySelector('.sample-feedback').textContent = correct
    ? 'Correct! The line rises 2 units over a run of 4. The slope is 2 ÷ 4 = ½.'
    : 'Try again. Divide the change in y by the change in x.';
}

export function welcomePage({ brand, button, skipLink, hosted, notice, signedIn, returning }) {
  return `<div class="welcome-page">${skipLink}
    <header class="welcome-header"><div class="welcome-width">
      <a class="brand" href="#main-content" aria-label="Greenbook home">${brand}</a>
      <nav aria-label="Main navigation"><a href="#practice-modes">Practice options</a><a href="#faq">FAQ</a></nav>
      <div class="welcome-access">${hosted ? button(signedIn ? 'Account' : 'Sign in', 'account', 'ghost') : ''}${button(returning ? 'Open practice' : 'Get started', 'home', 'primary')}</div>
    </div>${notice}</header>
    <main id="main-content" tabindex="-1">
      <section class="welcome-hero welcome-width">
        <div class="welcome-intro">
          <h1>Practice the<br>digital SAT.</h1>
          <p>Take a full test under exam timing, or work on one topic at a time. Get feedback as you go.</p>
          <div class="welcome-actions">${button(returning ? 'Return to practice' : 'Start practicing', 'home', 'primary')}${button('Try the preview', 'preview', 'secondary')}</div>
          <p class="guest-note">${signedIn ? 'You’re signed in to Greenbook.' : returning ? 'Guest progress stays in this browser.' : 'Free to use. No account required.'}</p>
        </div>
        <div class="exercise-book">${sampleQuestion()}</div>
      </section>
      <section class="mode-section" id="practice-modes" aria-label="Practice options">
        <div class="welcome-width">${modes.map(([action, title, detail, illustration]) => `
          <button class="mode-link" data-action="${action}" type="button">
            <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${illustration}</svg>
            <span><strong>${title}</strong><span>${detail}</span></span>
          </button>`).join('')}</div>
      </section>
      <section id="faq" class="welcome-faq welcome-width">
        <h2>Common questions</h2>
        <div>
          <details><summary>Do I need an account?</summary><p>Guest practice stays in this browser. ${hosted ? 'Sign in to sync across devices. You can copy your guest work into a new account.' : 'Open the hosted app to sign in and sync across devices.'}</p></details>
          <details><summary>What’s in the preview?</summary><p>Try 12 untimed questions across Reading and Writing and Math. Your preview answers won’t affect your results or daily goal.</p></details>
          <details><summary>How long is a full test?</summary><p>Standard timing includes 64 minutes for Reading and Writing, a 10-minute break, and 70 minutes for Math. You can choose extended time or extra breaks during setup.</p></details>
          <details><summary>Is this an official SAT score?</summary><p>No. Greenbook is an independent practice tool. Adaptive tests give you a score estimate based on your answers and the difficulty of your second modules.</p></details>
        </div>
      </section>
    </main>
    <footer class="library-footer"><span>Greenbook</span><span>Independent SAT practice</span></footer>
  </div>`;
}
