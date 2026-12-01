const tags = new Set(`
  b blockquote br caption cite col colgroup div em figcaption figure i li ol p span strong sub sup
  table tbody td tfoot th thead tr u ul
  math menclose mfenced mfrac mi mn mo mover mroot mrow msqrt mstyle msub msup mtext
`.trim().split(/\s+/));
const voidTags = new Set(['br', 'col']);
const ignored = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template']);
const attributes = [
  'alttext', 'accent', 'columnspan', 'colspan', 'close', 'displaystyle', 'fence', 'linethickness',
  'lspace', 'mathvariant', 'notation', 'open', 'rowspan', 'rspace', 'scope', 'separators', 'stretchy',
];
const classes = new Set(['sr-only', 'italic', 'bold', 'underline', 'math-container', 'math-img']);

export function createQuestionText(escape) {
  function render(node) {
    if (node.nodeType === 3) return escape(node.textContent);
    if (node.nodeType !== 1) return '';
    const tag = node.localName;
    if (ignored.has(tag)) return '';
    if (tag === 'svg') {
      const source = new XMLSerializer().serializeToString(node);
      const alt = node.getAttribute('aria-label') || node.querySelector('title')?.textContent || 'Question figure';
      // The browser loads the isolated SVG in image mode.
      return `<img class="question-figure" src="data:image/svg+xml,${escape(encodeURIComponent(source))}" alt="${escape(alt)}">`;
    }
    if (tag === 'img') {
      const src = node.getAttribute('src') ?? '';
      const alt = escape(node.getAttribute('alt') ?? '');
      if (!/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src)) return alt;
      return `<img class="${node.classList.contains('math-img') ? 'math-img' : 'question-figure'}" src="${escape(src)}" alt="${alt}">`;
    }
    const children = [...node.childNodes].map(render).join('');
    if (!tags.has(tag)) return children;
    const classNames = new Set([...node.classList].filter(name => classes.has(name)));
    if (/\btext-decoration\s*:\s*underline\b/i.test(node.getAttribute('style') ?? '')) classNames.add('underline');
    let attrs = classNames.size ? ` class="${[...classNames].join(' ')}"` : '';
    if (node.getAttribute('aria-hidden') === 'true') attrs += ' aria-hidden="true"';
    for (const name of attributes) {
      if (node.hasAttribute(name)) attrs += ` ${name}="${escape(node.getAttribute(name))}"`;
    }
    return voidTags.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${children}</${tag}>`;
  }

  return (question, field, index) => {
    const markup = field === 'choices' ? question.rich?.choices?.[index] : question.rich?.[field];
    const text = field === 'choices' ? question.choices[index] : question[field];
    if (typeof markup !== 'string' || !markup) return escape(text);
    const template = document.createElement('template');
    template.innerHTML = markup;
    const safe = [...template.content.childNodes].map(render).join('');
    return safe ? `<span class="question-rich">${safe}</span>` : escape(text);
  };
}
