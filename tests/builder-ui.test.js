import test from 'node:test';
import assert from 'node:assert/strict';
import { revealBuilderError } from '../builder-ui.js';

test('builder validation errors become visible, scroll into view, and receive focus', () => {
  const calls = [];
  const error = {
    hidden: true,
    textContent: '',
    scrollIntoView(options) { calls.push(['scroll', options]); },
    focus(options) { calls.push(['focus', options]); },
  };

  revealBuilderError(error, 'Question prompt is required.');

  assert.equal(error.hidden, false);
  assert.equal(error.textContent, 'Question prompt is required.');
  assert.deepEqual(calls, [
    ['scroll', { block: 'center' }],
    ['focus', { preventScroll: true }],
  ]);
});
