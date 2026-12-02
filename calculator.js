const TOOL_ID = 'sat-math-tool-dialog';
const DESMOS_SAT_URLS = {
  graphing: 'https://www.desmos.com/testing/collegeboard/graphing?lang=en',
  scientific: 'https://www.desmos.com/testing/collegeboard/scientific?lang=en',
};

let sharedDialog;
let returnFocusTarget;

const REFERENCES = [
  ['Area and circumference', ['Circle · A = πr², C = 2πr', 'Rectangle · A = ℓw', 'Triangle · A = ½bh']],
  ['Right triangles', ['Pythagorean theorem · a² + b² = c²', '30°–60°–90° · x, x√3, 2x', '45°–45°–90° · x, x, x√2']],
  ['Volume', ['Rectangular prism · V = ℓwh', 'Cylinder · V = πr²h', 'Sphere · V = (4/3)πr³', 'Cone · V = (1/3)πr²h', 'Rectangular pyramid · V = (1/3)ℓwh']],
  ['Angles', ['Full circle · 360° or 2π radians', 'Sum of angles in a triangle · 180°']],
];

const DIAGRAMS = [
  '<svg viewBox="0 0 126 52" role="img" aria-label="Circle radius r, rectangle length ℓ and width w, and triangle base b and height h"><circle cx="19" cy="24" r="13"/><path d="M19 24h13M46 14h26v20H46zM84 36h34L97 12zM97 12v24"/><text x="22" y="21">r</text><text x="57" y="45">ℓ</text><text x="74" y="26">w</text><text x="99" y="30">h</text><text x="100" y="47">b</text></svg>',
  '<svg viewBox="0 0 126 52" role="img" aria-label="30°–60°–90° triangle with sides x, x√3, and 2x, and 45°–45°–90° triangle with sides x, x, and x√2"><path d="M9 36h42V12zM44 36v-7h7M85 36h26V10zM104 36v-7h7"/><text x="53" y="27">x</text><text x="25" y="47">x√3</text><text x="21" y="23">2x</text><text x="113" y="26">x</text><text x="96" y="47">x</text><text x="85" y="22">x√2</text></svg>',
  '<svg viewBox="0 0 122 40" role="img" aria-label="Rectangular prism, cylinder, sphere, cone, and pyramid"><path d="M3 14h15v16H3zM3 14l5-5h15v16l-5 5m0-16 5-5M29 12v16m17-16v16"/><ellipse cx="37.5" cy="12" rx="8.5" ry="3"/><path d="M29 28a8.5 3 0 0 0 17 0"/><circle cx="60" cy="20" r="10"/><ellipse cx="60" cy="20" rx="10" ry="3.5"/><path d="M75 28 83 9l8 19a8 3 0 0 1-16 0zm20 0 10 4 13-4-9-4zm0 0 11-20 12 20m-12-20-1 24"/></svg>',
  '<svg viewBox="0 0 126 52" role="img" aria-label="A full circle measures 360 degrees, and the three interior triangle angles sum to 180 degrees"><circle cx="25" cy="21" r="14"/><path d="M74 33 88 8l18 25zM78 26l5 7m2-19a7 7 0 0 0 8 0m8 13-5 6"/><text x="15" y="47">360°</text><text x="78" y="47">180°</text></svg>',
];

const CSS = `
  #${TOOL_ID}{position:fixed;z-index:40;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));left:auto;bottom:auto;margin:0;border:1px solid #779383;border-radius:8px;padding:0;width:min(640px,calc(100vw - 24px));min-width:min(320px,calc(100vw - 24px));max-width:calc(100vw - 12px);height:min(620px,calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));min-height:min(220px,calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));max-height:calc(100dvh - 12px - env(safe-area-inset-top) - env(safe-area-inset-bottom));resize:both;color:#162620;background:#fff;box-shadow:0 10px 36px #19392e2b;font:14px/1.45 var(--work-sans, Arial, sans-serif);overflow:hidden}
  #${TOOL_ID}::backdrop{background:transparent} #${TOOL_ID} *{box-sizing:border-box}
  #${TOOL_ID} .mt-shell{height:100%;display:flex;flex-direction:column;min-height:0}
  #${TOOL_ID} .mt-head{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:11px 14px;border-bottom:1px solid #c9d7c8;flex:none;background:#eaf0e5;user-select:none;cursor:move;touch-action:none}
  #${TOOL_ID} .mt-head:focus-visible{outline:3px solid #578332;outline-offset:-3px}
  #${TOOL_ID} .mt-head-actions{display:flex;align-items:center;gap:8px}
  #${TOOL_ID} .mt-title-wrap{min-width:0} #${TOOL_ID} .mt-head h2{font-size:18px;margin:0;letter-spacing:-.02em}
  #${TOOL_ID} .mt-tabs{display:flex;gap:7px;margin-top:8px}
  #${TOOL_ID} .mt-tab,#${TOOL_ID} .mt-close{border:1px solid #c9d7c8;cursor:pointer;font-family:inherit;font-size:13px;font-weight:600;line-height:1.2}
  #${TOOL_ID} .mt-tab{border-radius:7px;padding:7px 11px;background:#fff;color:#294237} #${TOOL_ID} .mt-tab[aria-pressed="true"]{background:#2d604a;border-color:#2d604a;color:#fff}
  #${TOOL_ID} button:focus-visible{outline:3px solid #578332;outline-offset:2px;z-index:1}
  #${TOOL_ID} .mt-calc-tabs{display:flex;gap:0;padding:7px 12px;background:#fff;border-bottom:1px solid #d7dfd2;flex:none}
  #${TOOL_ID} .mt-calc-tabs[hidden],#${TOOL_ID} .mt-reference-tools[hidden]{display:none}
  #${TOOL_ID} .mt-calc-tabs .mt-tab{border-radius:0;padding:6px 12px}.mt-calc-tabs .mt-tab:first-child{border-radius:7px 0 0 7px}.mt-calc-tabs .mt-tab:last-child{border-radius:0 7px 7px 0}#${TOOL_ID} .mt-calc-tabs .mt-tab[aria-pressed="true"]{background:#e7efdd;color:#28513d;border-color:#87a782}
  #${TOOL_ID} .mt-close{flex:none;background:#fff;border-radius:50%;width:40px;height:40px;font:21px/1 system-ui;color:#294237}
  #${TOOL_ID} .mt-pane{flex:1;min-height:0;overflow:auto} #${TOOL_ID} .mt-pane[hidden]{display:none}
  #${TOOL_ID} .mt-calculator{display:flex;flex-direction:column;overflow:hidden;background:#f3f5ec}
  #${TOOL_ID} .mt-frame-host{position:relative;display:flex;flex:1;min-height:0;background:#fff}
  #${TOOL_ID} .mt-frame-host iframe{display:block;border:0;width:100%;height:100%;min-height:0;flex:1;background:#fff} #${TOOL_ID} .mt-frame-host iframe[hidden]{display:none}
  #${TOOL_ID} .mt-fallback{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 14px;background:#fff;border-top:1px solid #d7dfd2;font-size:13px;color:#52675b;flex:none}
  #${TOOL_ID} .mt-fallback a{color:#2d604a;font-weight:650;white-space:nowrap}
  #${TOOL_ID} .mt-reference-tools{display:flex;justify-content:flex-end;padding:10px 18px 0}
  #${TOOL_ID} .mt-ref-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;padding:10px 18px 18px}
  #${TOOL_ID} .mt-card{border:1px solid #d7dfd2;border-radius:10px;padding:14px;background:#fff}
  #${TOOL_ID} .mt-card>svg{display:block;width:min(145px,100%);height:auto;fill:none;stroke:#2d604a;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
  #${TOOL_ID} .mt-card svg text{fill:#294237;stroke:none;font-size:8px}
  #${TOOL_ID} .mt-card h3{font-size:14px;color:#2d604a;margin:0 0 8px} #${TOOL_ID} .mt-card p{margin:7px 0;font-size:14px}
  #${TOOL_ID}.mt-compact .mt-ref-grid{grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:7px;padding:8px 12px}
  #${TOOL_ID}.mt-compact .mt-card{padding:9px;min-height:54px} #${TOOL_ID}.mt-compact .mt-card>svg{display:none}
  #${TOOL_ID}.mt-compact .mt-card h3{margin-bottom:4px;font-size:12px} #${TOOL_ID}.mt-compact .mt-card p{display:inline;margin:3px 7px 0 0;font-size:12px}
  @media(max-width:520px){#${TOOL_ID}{top:max(6px,env(safe-area-inset-top));right:max(6px,env(safe-area-inset-right));left:6px;width:auto;height:calc(100dvh - 12px - env(safe-area-inset-top) - env(safe-area-inset-bottom));max-height:calc(100dvh - 12px - env(safe-area-inset-top) - env(safe-area-inset-bottom));min-height:min(180px,calc(100dvh - 12px - env(safe-area-inset-top) - env(safe-area-inset-bottom)));border-radius:10px}#${TOOL_ID} .mt-head{padding:9px 11px}#${TOOL_ID} .mt-fallback{padding:8px 10px;font-size:12px}}
`;

function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = TOOL_ID;
  dialog.setAttribute('aria-labelledby', `${TOOL_ID}-title`);
  const cards = REFERENCES.map(([title, lines], index) => `<article class="mt-card"><h3>${title}</h3>${DIAGRAMS[index]}${lines.map(line => `<p>${line}</p>`).join('')}</article>`).join('');
  dialog.innerHTML = `<style>${CSS}</style><div class="mt-shell"><header class="mt-head" tabindex="0" aria-label="Math tools window. Use arrow keys to move; hold Shift to move farther."><div class="mt-title-wrap"><h2 id="${TOOL_ID}-title">Desmos SAT calculator</h2><div class="mt-tabs" aria-label="Math tools"><button class="mt-tab" type="button" data-pane="calculator" aria-pressed="true">Calculator</button><button class="mt-tab" type="button" data-pane="reference" aria-pressed="false">Reference sheet</button></div></div><div class="mt-head-actions"><button class="mt-tab mt-compact-toggle" type="button" aria-pressed="false" hidden>Compact view</button><button class="mt-close" type="button" aria-label="Close math tools">×</button></div></header><div class="mt-calc-tabs" aria-label="Calculator type" data-calculator-tabs><button class="mt-tab" type="button" data-calculator="graphing" aria-pressed="true">Graphing</button><button class="mt-tab" type="button" data-calculator="scientific" aria-pressed="false">Scientific</button></div><section class="mt-pane mt-calculator" data-section="calculator" aria-label="SAT calculator"><div class="mt-frame-host" data-frame-host></div><div class="mt-fallback"><span>Calculator not loading?</span><a data-direct-link href="${DESMOS_SAT_URLS.graphing}" target="_blank" rel="noopener noreferrer">Open Desmos in a new tab ↗</a></div></section><section class="mt-pane" data-section="reference" aria-label="SAT math reference" hidden><div class="mt-reference-tools"><button class="mt-tab mt-compact-toggle" type="button" aria-pressed="false">Compact view</button></div><div class="mt-ref-grid">${cards}</div></section></div>`;
  document.body.append(dialog);
  dialog.querySelector('.mt-close').addEventListener('click', () => dialog.close());
  dialog.querySelectorAll('[data-pane]').forEach(tab => tab.addEventListener('click', () => setPane(dialog, tab.dataset.pane)));
  dialog.querySelectorAll('[data-calculator]').forEach(tab => tab.addEventListener('click', () => setCalculator(dialog, tab.dataset.calculator)));
  dialog.querySelectorAll('.mt-compact-toggle').forEach(button => button.addEventListener('click', () => {
    dialog.classList.toggle('mt-compact');
    const compact = dialog.classList.contains('mt-compact');
    dialog.querySelectorAll('.mt-compact-toggle').forEach(toggle => {
      toggle.setAttribute('aria-pressed', String(compact));
      toggle.textContent = compact ? 'Comfortable view' : 'Compact view';
    });
  }));

  const header = dialog.querySelector('.mt-head');
  header.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button,.mt-tabs')) return;
    const rect = dialog.getBoundingClientRect();
    const startX = event.clientX, startY = event.clientY;
    const move = moveEvent => {
      dialog.style.left = `${clamp(rect.left + moveEvent.clientX - startX, 0, Math.max(0, innerWidth - dialog.offsetWidth))}px`;
      dialog.style.top = `${clamp(rect.top + moveEvent.clientY - startY, 0, Math.max(0, innerHeight - dialog.offsetHeight))}px`;
      dialog.style.right = 'auto';
    };
    const stop = () => {
      header.removeEventListener('pointermove', move);
      header.removeEventListener('pointerup', stop);
      header.removeEventListener('pointercancel', stop);
      header.removeEventListener('lostpointercapture', stop);
    };
    header.setPointerCapture(event.pointerId);
    header.addEventListener('pointermove', move);
    header.addEventListener('pointerup', stop, { once: true });
    header.addEventListener('pointercancel', stop, { once: true });
    header.addEventListener('lostpointercapture', stop, { once: true });
  });
  header.addEventListener('keydown', event => {
    const vector = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!vector || event.target.closest('button')) return;
    event.preventDefault();
    const rect = dialog.getBoundingClientRect(), step = event.shiftKey ? 40 : 12;
    dialog.style.left = `${clamp(rect.left + vector[0] * step, 0, Math.max(0, innerWidth - rect.width))}px`;
    dialog.style.top = `${clamp(rect.top + vector[1] * step, 0, Math.max(0, innerHeight - rect.height))}px`;
    dialog.style.right = 'auto';
  });

  const keepInView = () => {
    if (!dialog.open || dialog.style.left === '') return;
    const rect = dialog.getBoundingClientRect();
    dialog.style.left = `${clamp(rect.left, 0, Math.max(0, innerWidth - rect.width))}px`;
    dialog.style.top = `${clamp(rect.top, 0, Math.max(0, innerHeight - rect.height))}px`;
  };
  window.addEventListener('resize', keepInView);
  const resizeObserver = new ResizeObserver(keepInView);
  resizeObserver.observe(dialog);
  dialog._mathToolCleanup = () => { window.removeEventListener('resize', keepInView); resizeObserver.disconnect(); };
  dialog.addEventListener('close', () => {
    const target = returnFocusTarget;
    returnFocusTarget = undefined;
    if (target?.isConnected && typeof target.focus === 'function') target.focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.close(); });
  return dialog;
}

function setCalculator(dialog, type) {
  if (type !== 'graphing' && type !== 'scientific') return;
  dialog.dataset.calculator = type;
  const host = dialog.querySelector('[data-frame-host]');
  let frame = host.querySelector(`[data-calculator-frame="${type}"]`);
  if (!frame) {
    frame = document.createElement('iframe');
    frame.dataset.calculatorFrame = type;
    frame.title = `Desmos College Board SAT ${type} calculator`;
    frame.loading = 'eager'; frame.allow = 'fullscreen'; frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = DESMOS_SAT_URLS[type]; host.append(frame);
  }
  host.querySelectorAll('[data-calculator-frame]').forEach(candidate => { candidate.hidden = candidate.dataset.calculatorFrame !== type; });
  dialog.querySelectorAll('[data-calculator]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.calculator === type)));
  dialog.querySelector('[data-direct-link]').href = DESMOS_SAT_URLS[type];
}

function setPane(dialog, pane) {
  const reference = pane === 'reference';
  dialog.querySelector('[data-section="calculator"]').hidden = reference;
  dialog.querySelector('[data-section="reference"]').hidden = !reference;
  dialog.querySelectorAll('[data-pane]').forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.pane === pane)));
  dialog.querySelector('[data-calculator-tabs]').hidden = reference;
  dialog.querySelector('.mt-head-actions .mt-compact-toggle').hidden = !reference;
  dialog.querySelector(`#${TOOL_ID}-title`).textContent = reference ? 'SAT math reference' : 'Desmos SAT calculator';
  if (!reference) setCalculator(dialog, dialog.dataset.calculator || 'graphing');
}

/** Open the SAT calculator or reference sheet. Desmos state survives close/reopen until resetMathTools(). */
export function openMathTool(kind = 'calculator') {
  if (kind !== 'calculator' && kind !== 'reference') throw new TypeError('Math tool must be calculator or reference.');
  if (!sharedDialog?.isConnected) sharedDialog = createDialog();
  if (!sharedDialog.open) {
    const active = document.activeElement;
    returnFocusTarget = active && active !== document.body ? active : undefined;
    sharedDialog.show();
  }
  setPane(sharedDialog, kind);
  sharedDialog.querySelector(kind === 'reference' ? '[data-pane="reference"]' : '[data-calculator][aria-pressed="true"]').focus({ preventScroll: true });
  return sharedDialog;
}

/** Remove retained math tool state, including mounted Desmos iframes, on module teardown. */
export function resetMathTools() {
  if (sharedDialog?.open) sharedDialog.close();
  sharedDialog?._mathToolCleanup?.(); sharedDialog?.remove(); sharedDialog = undefined; returnFocusTarget = undefined;
}
