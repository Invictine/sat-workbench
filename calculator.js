const TOOL_ID = 'sat-math-tool-dialog';
const DESMOS_SAT_URL = 'https://www.desmos.com/testing/collegeboard/graphing';
let sharedDialog;

const REFERENCES = [
  ['Algebra', 'Slope: m = (y₂ − y₁)/(x₂ − x₁)', 'Line: y = mx + b', 'Quadratic formula: x = (−b ± √(b² − 4ac))/(2a)', 'Difference of squares: a² − b² = (a − b)(a + b)', 'Percent change: (new − original)/original × 100%'],
  ['Geometry', 'Rectangle: A = lw; P = 2l + 2w', 'Triangle: A = ½bh', 'Circle: A = πr²; C = 2πr', 'Rectangular prism: V = lwh', 'Cylinder: V = πr²h', 'Pythagorean theorem: a² + b² = c²'],
  ['Data & probability', 'Mean = sum of values / number of values', 'Range = maximum − minimum', 'Probability = favorable outcomes / total outcomes', 'A proportion a/b = c/d can be solved by cross-multiplying: ad = bc'],
  ['Useful rules', 'Exponent product: xᵃ · xᵇ = xᵃ⁺ᵇ', 'Power of a power: (xᵃ)ᵇ = xᵃᵇ', 'Percent of a number: p% of n = (p/100)n', 'Distance = rate × time']
];

const CSS = `
  #${TOOL_ID}{border:0;border-radius:18px;padding:0;width:min(1000px,calc(100vw - 24px));max-width:none;height:min(88vh,820px);max-height:calc(100dvh - 24px);color:#17212b;background:#fff;box-shadow:0 24px 80px #07132255;font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
  #${TOOL_ID}::backdrop{background:#10192799;backdrop-filter:blur(3px)}
  #${TOOL_ID} *{box-sizing:border-box}
  #${TOOL_ID} .mt-shell{height:100%;display:flex;flex-direction:column}
  #${TOOL_ID} .mt-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 18px;border-bottom:1px solid #e6ebef;flex:none}
  #${TOOL_ID} .mt-title-wrap{min-width:0} #${TOOL_ID} .mt-head h2{font-size:18px;margin:0;letter-spacing:-.02em}
  #${TOOL_ID} .mt-tabs{display:flex;gap:7px;margin-top:8px}
  #${TOOL_ID} .mt-tab,#${TOOL_ID} .mt-close{border:0;cursor:pointer;font-family:inherit;font-size:13px;font-weight:600;line-height:1.2}
  #${TOOL_ID} .mt-tab{border-radius:8px;padding:7px 11px;background:#f1f4f6;color:#42515e} #${TOOL_ID} .mt-tab[aria-selected="true"]{background:#152d42;color:#fff}
  #${TOOL_ID} .mt-close{flex:none;background:#f1f4f6;border-radius:50%;width:36px;height:36px;font:21px/1 system-ui;color:#364451}
  #${TOOL_ID} .mt-pane{flex:1;min-height:0;overflow:auto} #${TOOL_ID} .mt-pane[hidden]{display:none}
  #${TOOL_ID} .mt-calculator{display:flex;flex-direction:column;overflow:hidden;background:#f5f7f8}
  #${TOOL_ID} .mt-calculator iframe{border:0;width:100%;height:100%;min-height:280px;flex:1;background:#fff}
  #${TOOL_ID} .mt-fallback{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:#fff;border-top:1px solid #e4e9ec;font-size:13px;color:#586773}
  #${TOOL_ID} .mt-fallback a{color:#16715c;font-weight:650;white-space:nowrap}
  #${TOOL_ID} .mt-ref-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;padding:18px}
  #${TOOL_ID} .mt-card{border:1px solid #e3e9ed;border-radius:12px;padding:14px}
  #${TOOL_ID} .mt-card h3{font-size:14px;color:#18745f;margin:0 0 8px} #${TOOL_ID} .mt-card p{margin:7px 0;font-size:14px}
  @media(max-width:520px){#${TOOL_ID}{width:calc(100vw - 12px);height:calc(100dvh - 12px);max-height:calc(100dvh - 12px);border-radius:12px}#${TOOL_ID} .mt-head{padding:12px}#${TOOL_ID} .mt-fallback{padding:9px 11px;font-size:12px}}
`;

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = TOOL_ID;
  dialog.setAttribute('aria-labelledby', `${TOOL_ID}-title`);
  const cards = REFERENCES.map(([title, ...lines]) => `<article class="mt-card"><h3>${title}</h3>${lines.map(line => `<p>${line}</p>`).join('')}</article>`).join('');
  dialog.innerHTML = `<style>${CSS}</style><div class="mt-shell"><header class="mt-head"><div class="mt-title-wrap"><h2 id="${TOOL_ID}-title">Desmos SAT graphing calculator</h2><nav class="mt-tabs" aria-label="Math tools" role="tablist"><button class="mt-tab" type="button" data-pane="calculator" role="tab" aria-selected="true">Calculator</button><button class="mt-tab" type="button" data-pane="reference" role="tab" aria-selected="false">SAT math reference</button></nav></div><button class="mt-close" type="button" aria-label="Close">×</button></header><section class="mt-pane mt-calculator" data-section="calculator"><iframe src="${DESMOS_SAT_URL}" title="Desmos College Board SAT testing graphing calculator" loading="eager" allow="fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="mt-fallback"><span>If the calculator does not load here, open it directly.</span><a href="${DESMOS_SAT_URL}" target="_blank" rel="noopener noreferrer">Open Desmos SAT calculator ↗</a></div></section><section class="mt-pane" data-section="reference" hidden><div class="mt-ref-grid">${cards}</div></section></div>`;
  document.body.append(dialog);
  dialog.querySelector('.mt-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  dialog.querySelectorAll('.mt-tab').forEach(tab => tab.addEventListener('click', () => setPane(dialog, tab.dataset.pane)));
  return dialog;
}

function setPane(dialog, pane) {
  const reference = pane === 'reference';
  dialog.querySelector('[data-section="calculator"]').hidden = reference;
  dialog.querySelector('[data-section="reference"]').hidden = !reference;
  dialog.querySelectorAll('.mt-tab').forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.pane === pane)));
  dialog.querySelector(`#${TOOL_ID}-title`).textContent = reference ? 'SAT math reference' : 'Desmos SAT graphing calculator';
}

/** Open the SAT calculator or formulas. The Desmos frame survives close/reopen until resetMathTools(). */
export function openMathTool(kind = 'calculator') {
  if (kind !== 'calculator' && kind !== 'reference') throw new TypeError('Math tool must be calculator or reference.');
  if (!sharedDialog?.isConnected) sharedDialog = createDialog();
  setPane(sharedDialog, kind);
  if (!sharedDialog.open) sharedDialog.showModal();
  return sharedDialog;
}

/** Remove retained math tool state, including the Desmos iframe, for app/module teardown. */
export function resetMathTools() {
  if (sharedDialog?.open) sharedDialog.close();
  sharedDialog?.remove();
  sharedDialog = undefined;
}
