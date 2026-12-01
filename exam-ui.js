const drawings = {
  chevron: '<path d="m5 9 7 7 7-7"/>',
  up: '<path d="m5 15 7-7 7 7"/>',
  bookmark: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-6z"/>',
  calculator: '<rect x="6" y="2.5" width="12" height="19" rx="1"/><path d="M8.5 6h7M9 10h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/>',
  reference: '<path d="M3 17h2l2-8 3 11 4-15h7m-6 6 5 6m0-6-5 6"/>',
  more: '<circle cx="12" cy="5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="19" r="1" fill="currentColor"/>',
  notes: '<path d="m3 17 9-11 3 3-9 11H3zm0 3h8m6-16h5v13l-4 4h-5v-7m4-6h3m-3 4h3"/>',
  stopwatch: '<circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v4m6 1 2-2m-8 4v5l3 2"/>',
  split: '<path fill="currentColor" stroke="none" d="M10 3 1 12l9 9zm4 0 9 9-9 9z"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  eliminator: '<text x="1" y="16" font-size="11" font-weight="700" fill="currentColor" stroke="none">ABC</text><path d="m2 21 20-18"/>',
  exam: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M2 8h20M6 6h1m2 0h1m-4 6h3m3 0h6m-12 4h3m3 0h6"/>',
  upload: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="M7 17h10M12 14V7m-3 3 3-3 3 3"/>',
};

export function icon(name) {
  return `<svg class="test-icon ${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[name]}</svg>`;
}

export const numericDirections = `<div class="numeric-directions"><h2>Student-produced response directions</h2>
  <ul><li>Enter an integer, decimal, or fraction. Use up to 5 characters for positive answers or 6 characters, including the minus sign, for negative answers.</li><li>If more than one answer is correct, enter only one.</li>
  <li>Enter a fraction with a slash. If you have a mixed number, convert it to a decimal or improper fraction.</li>
  <li>If a fraction does not fit, enter its decimal equivalent. Round or truncate long decimals at the fourth digit.</li><li>Leave out units, commas, and percent signs.</li></ul>
  <table><caption>Examples</caption><thead><tr><th scope="col">Answer</th><th scope="col">Acceptable entries</th><th scope="col">Unacceptable entries</th></tr></thead>
  <tbody><tr><td>3.5</td><td>3.5, 3.50, 7/2</td><td>3 1/2</td></tr><tr><td>2/3</td><td>2/3, .6666, .6667, 0.666, 0.667</td><td>.66, .67, 0.66, 0.67</td></tr><tr><td>−1/3</td><td>−1/3, −.3333, −.333, −.33</td><td>−0.33</td></tr></tbody></table></div>`;
