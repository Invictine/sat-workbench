import { cleanText, solveNumericAnswer } from './question-normalizer.mjs';

const RW_DOMAINS = new Set(['INI', 'CAS', 'EOI', 'SEC']);
const RICH_ELEMENT = /<(?:math|svg|img|figure|table|ol|ul|blockquote|em|i|u|strong|b|sup|sub|cite)\b|<span\b[^>]*(?:style=|class=["'](?:italic|bold|underline)|aria-label=)/i;
const HIDDEN_ASSISTIVE_TEXT = /<span\b[^>]*class=["']sr-only["'][^>]*>[\s\S]*?<\/span>/gi;
const TOKEN = /<[^>]+>/g;
const FRACTION_WORDS = new Map([
  ['one half', '1/2'], ['three halves', '3/2'], ['five halves', '5/2'],
  ['one fifth', '1/5'], ['one sixth', '1/6'],
]);

function attribute(tag, name) {
  const value = new RegExp(`\\s${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i').exec(tag)?.[2];
  return cleanText(value);
}

function plainText(value) {
  return String(value ?? '')
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi, '')
    .replace(HIDDEN_ASSISTIVE_TEXT, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, svg => {
      const label = attribute(svg.slice(0, svg.indexOf('>') + 1), 'aria-label');
      return label ? ` [${label}] ` : ' [Figure] ';
    })
    .replace(/<img\b[^>]*>/gi, tag => attribute(tag, 'alt') || '[Image]')
    .replace(/<math\b([^>]*)>([\s\S]*?)<\/math>/gi, (_, attrs, body) =>
      attribute(attrs, 'alttext') || (/<\/(?:mn|mi|mo)\s*>/i.test(body) &&
        !/<(?:mfrac|msqrt|mroot|msup|msub|mover|mfenced|menclose)\b/i.test(body)
        ? body.replace(TOKEN, '').replace(/\s+/g, '') : '[Equation]'))
    .replace(/<\/(?:td|th)\s*>/gi, ' | ')
    .replace(/<\/(?:p|li|div|tr|h[1-6])\s*>|<br\s*\/?>/gi, '\n')
    .replace(TOKEN, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

// Legacy student-produced-response items publish their key in the first
// rationale sentence, including alternative answers and spoken fractions.
function legacyNumericKey(rationale) {
  const opening = /^The correct answer is (.+?)\.(?=\s|$)/i.exec(cleanText(plainText(rationale)))?.[1];
  if (!opening) return '';
  const alternatives = opening
    .replace(/^either\s+/i, '')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/,?\s+or\s+/gi, ',')
    .split(',')
    .map(term => {
      const value = term.trim().toLowerCase();
      return FRACTION_WORDS.get(value) ?? value.replace(/^(?:the fraction )?(\d+)\s+over\s+(\d+)$/, '$1/$2');
    });
  return solveNumericAnswer(alternatives.join(',')).value ?? '';
}

function choiceKey(rationale) {
  return /^Choice ([A-D]) is correct\b/i.exec(plainText(rationale))?.[1]?.toUpperCase() ?? '';
}

export function readQuestionBankRecord(record) {
  const { content } = record;
  const legacy = content.answer;
  const explanation = content.rationale ?? legacy?.rationale ?? '';
  const options = content.answerOptions ?? [];
  const keys = content.keys ?? [];
  const matches = options.flatMap((option, index) => keys.includes(option.id) ? ['ABCD'[index]] : []);
  const choiceFragments = legacy?.style === 'Multiple Choice'
    ? ['a', 'b', 'c', 'd'].map(letter => legacy.choices?.[letter]?.body ?? '')
    : options.map(option => option.content ?? '');
  let answer = '';
  if (legacy?.style === 'Multiple Choice') answer = String(legacy.correct_choice ?? '').trim().toUpperCase() || choiceKey(explanation);
  if (legacy?.style === 'SPR') answer = legacyNumericKey(explanation);
  if (content.type === 'mcq' && keys.length === 1 && matches.length === 1) answer = matches[0];
  if (content.type === 'spr') answer = keys.join(', ');

  const prompt = content.stem || content.prompt;
  const stimulus = content.stimulus || content.body || '';
  // Some legacy exports put the entire question in the body.
  const fragments = { prompt: prompt || stimulus, passage: prompt ? stimulus : '', explanation };
  const rich = Object.fromEntries(Object.entries(fragments).filter(([, fragment]) => RICH_ELEMENT.test(fragment)));
  if (choiceFragments.some(fragment => RICH_ELEMENT.test(fragment))) rich.choices = choiceFragments;
  return {
    questionBank: true,
    id: `sat-qb-${record.questionId}`,
    rich: Object.keys(rich).length ? rich : undefined,
    raw: {
      ...Object.fromEntries(Object.entries(fragments).map(([field, fragment]) => [field, plainText(fragment)])),
      choices: choiceFragments.map(fragment => ({ text: plainText(fragment) })),
      answer,
      section: RW_DOMAINS.has(record.primary_class_cd) ? 'rw' : 'math',
      skill: record.primary_class_cd_desc,
      difficulty: record.difficulty,
    },
  };
}
