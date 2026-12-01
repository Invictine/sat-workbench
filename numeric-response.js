const RESPONSE_PATTERN = /^-?(?:\d+|\d+\.\d+|\.\d+|\d+\/\d+)$/;

/** True when text fits the SAT student-produced response field. */
export function validSatResponse(text) {
  if (typeof text !== 'string' || !RESPONSE_PATTERN.test(text)) return false;
  const negative = text.startsWith('-');
  if (text.length > (negative ? 6 : 5)) return false;
  const fraction = text.match(/^-?\d+\/(\d+)$/);
  return !fraction || BigInt(fraction[1]) !== 0n;
}

function gcd(a, b) {
  a = a < 0n ? -a : a; b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}
function reduce(n, d) {
  if (d < 0n) { n = -n; d = -d; }
  const divisor = gcd(n, d);
  return [n / divisor, d / divisor];
}
function rational(text) {
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  let n, d;
  if (unsigned.includes('/')) {
    const [numerator, denominator] = unsigned.split('/');
    n = BigInt(numerator); d = BigInt(denominator);
  } else if (unsigned.includes('.')) {
    const [whole, decimal] = unsigned.split('.');
    d = 10n ** BigInt(decimal.length);
    n = BigInt((whole || '0') + decimal);
  } else { n = BigInt(unsigned); d = 1n; }
  return reduce(negative ? -n : n, d);
}
function same([a, b], [c, d]) { return a === c && b === d; }

function decimalAt(value, places, rounding) {
  const [n, d] = value;
  const scale = 10n ** BigInt(places);
  const scaled = n * scale;
  let whole = scaled / d;
  const remainder = scaled % d;
  if (rounding && (remainder < 0n ? -remainder : remainder) * 2n >= d) whole += scaled < 0n ? -1n : 1n;
  const negative = whole < 0n;
  const digits = (negative ? -whole : whole).toString().padStart(places + 1, '0');
  if (!places) return `${negative ? '-' : ''}${digits}`;
  return `${negative ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

function equivalentForLongAnswer(expected, response, allowShortPrecision) {
  if (!response.includes('.') || response.includes('/')) return false;
  const decimals = response.replace(/^-/, '').split('.')[1].length;
  if (decimals > 4 || decimals < (allowShortPrecision ? 2 : 3)) return false;
  const matches = value => value === response || value.replace(/^(-?)0\./, '$1.') === response;
  return matches(decimalAt(expected, decimals, false)) || matches(decimalAt(expected, decimals, true));
}

/** Grade against official accepted answers separated by commas, semicolons, pipes, or newlines. */
export function gradeSatResponse(acceptedAnswerString, response) {
  if (typeof acceptedAnswerString !== 'string' || !validSatResponse(response)) return false;
  const actual = rational(response);
  const accepted = acceptedAnswerString.split(/[,|;\n]/).map(value => value.trim()).filter(Boolean);
  return accepted.some(text => {
    if (!RESPONSE_PATTERN.test(text)) return false;
    const expected = rational(text);
    if (expected[1] === 0n) return false;
    const answerExceedsField = text.length > (text.startsWith('-') ? 6 : 5);
    return same(expected, actual) || equivalentForLongAnswer(expected, response, answerExceedsField);
  });
}
