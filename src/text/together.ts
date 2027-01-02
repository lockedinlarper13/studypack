// Keeps "0.4 A" and "3 : 6" on one line. Split over two lines, "10 − 3" can look like the number −3.
// Use it only where a pack's words are drawn. It swaps some spaces for ones that a line cannot break at,
// so the saved pack, its size and its fingerprint stay the same.

// Units are the same letters in every language. A word such as "metres" is left alone, because it reads well on the next line.
const ONE = '(?:[kMGcdmµμn]?(?:m|g|s|N|J|W|V|A|Pa|Hz|L|l|mol|K|Ω)|min|h|t|°[CF]?|%)[²³]?';
const UNIT = `${ONE}(?:[/·]${ONE})?`;
// The end of a number, with its unit. \p{Nd} is a digit in any script, such as २. Looking for the whole number here
// would take 26 seconds on 200,000 digits in a row, and anyone can put those in a pack.
const END = `\\p{Nd}[²³]?(?:\u00a0${UNIT})?`;

const withUnit = new RegExp(`(\\p{Nd}[²³]?) (?=${UNIT}(?![\\p{L}\\p{M}\\p{Nd}]))`, 'gu'); // not the start of a word: "5 metres"
const ratio = new RegExp(`(${END}) : (?=\\p{Nd})`, 'gu');
// Two numbers at a time, so a long sum can still break and fit a small screen.
const sum = new RegExp(`(${END}) ([+−×÷]) ([−-]?[\\p{Nd}.,/]*${END})`, 'gu');
const otherSign = / ([+−×÷]) /g; // stays with what is before it, so no line starts with a sign

export const keepTogether = (text: string) => text
  .replace(withUnit, '$1\u00a0')
  .replace(ratio, '$1\u00a0:\u00a0')
  .replace(sum, '$1\u00a0$2\u00a0$3')
  .replace(otherSign, '\u00a0$1 ');
