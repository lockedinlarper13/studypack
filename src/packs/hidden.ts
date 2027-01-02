// Words in a pack come from strangers, so nothing in them may be invisible or change how other words are shown.
// The pack maker cleans with these, because such characters often come along when text is copied from a website.
// pack.ts then refuses any pack that is not clean.

// Invisible marks with a real use, and spaces that look like another. They stay only where they do something: see fix.
const MARKS = '\\u061C\\u180B-\\u180F\\u200C-\\u200F\\uFE0E\\uFE0F', SPACES = '\\u00A0\\u202F\\u2800';
// The flags of England, Scotland and Wales are a black flag and invisible letters, so exactly these three may stay.
const FLAGS = '(\\u{1F3F4}\\u{E0067}\\u{E0062}(?:\\u{E0065}\\u{E006E}\\u{E0067}|\\u{E0073}\\u{E0063}\\u{E0074}|\\u{E0077}\\u{E006C}\\u{E0073})\\u{E007F})';
const HIDDEN = new RegExp([
  FLAGS,
  `(?![${MARKS}])[\\p{Default_Ignorable_Code_Point}\\p{Noncharacter_Code_Point}]`, // no shape, or they turn text round
  '[\\u0000-\\u0008\\u000B-\\u001F\\u007F-\\u009F]', // commands for a terminal or printer. Tab and new line stay
  '[\\p{Cs}\\uFFF9-\\uFFFD]',                         // half an emoji, and the marks left by broken text
].join('|'), 'gu');
const MARK = new RegExp(`[${MARKS}${SPACES}]`), DIRECTION = /[\u061C\u200E\u200F]/;
const RIGHT_TO_LEFT = /(?=\p{L})[\u0590-\u08FF\uFB1D-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
// Hebrew and other old signs that look like our own. Among numbers they show "8 / 2 = 4" as "4 = 2 / 8".
const SIGN = /(?=\p{P})[\u0590-\u05FF\u0700-\u08FF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/gu;
const LOOKS_LIKE: Record<string, string> = { '\u05BE': '-', '\u05C0': '|', '\u05C3': ':', '\u05F3': "'", '\u05F4': '"' };
// Letters that change shape next to each other, so a joiner between them can be seen.
const JOINING = /(?=[\p{L}\p{M}])[\p{scx=Arab}\p{scx=Syrc}\p{scx=Nkoo}\p{scx=Mong}\p{scx=Deva}\p{scx=Beng}\p{scx=Guru}\p{scx=Gujr}\p{scx=Orya}\p{scx=Taml}\p{scx=Telu}\p{scx=Knda}\p{scx=Mlym}\p{scx=Sinh}\p{scx=Khmr}\p{scx=Mymr}\p{scx=Tibt}]/u;
const ARABIC = /(?=\p{L})\p{scx=Arab}/u, MONGOLIAN = /[\u1820-\u18AA]/, PICTURE = /\p{Extended_Pictographic}/u;

// The mark itself where it does something. If not, a plain space for a space, and nothing for the rest.
function fix(mark: string, before: string, after: string, rightToLeft: boolean): string {
  const keep = (useful: boolean, instead = '') => (useful ? mark : instead);
  switch (mark) {
    case '\u061C': case '\u200E': case '\u200F': return keep(rightToLeft && !DIRECTION.test(before)); // useless without such letters
    case '\u200C': return keep(JOINING.test(before));
    case '\u200D': return keep(JOINING.test(before) || (ARABIC.test(after) && !/[\u200C\u200D]/.test(before)) // the middle or end shape of a letter
      || (PICTURE.test(after) && /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/u.test(before)));      // such as a scientist
    case '\uFE0E': case '\uFE0F': return keep(/[0-9#*]/.test(before) ? after === '\u20E3' : /\p{Emoji}/u.test(before)); // a picture or a plain sign
    case '\u00A0': case '\u202F': return keep(/(?!\u2800)[\p{P}\p{N}\p{S}]/u.test(before + after), ' '); // as in "5 km" or French « »
    case '\u2800': return keep(/[\u2801-\u28FF]/.test(before + after), ' '); // the space of braille
    case '\u180E': return keep(MONGOLIAN.test(before) && MONGOLIAN.test(after));
    default: return keep(MONGOLIAN.test(before)); // Mongolian letter shapes
  }
}
// Cleaning twice changes nothing more.
export function withoutHidden(text: string): string {
  const rightToLeft = RIGHT_TO_LEFT.test(text);
  text = text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(HIDDEN, '$1')
    .replace(/\p{Co}/gu, '□') // each phone draws these its own way. A box shows that something is missing
    .replace(/[\u1680\u2000-\u200A\u205F]/g, ' ');
  if (!rightToLeft) text = text.replace(SIGN, (c) => LOOKS_LIKE[c] ?? '');
  if (MARK.test(text)) {
    const all = [...text], kept: string[] = [];
    for (const [i, c] of all.entries()) { const now = MARK.test(c) ? fix(c, kept.at(-1) ?? '', all[i + 1] ?? '', rightToLeft) : c; if (now) kept.push(now); }
    text = kept.join('');
  }
  return text.replace(/(\p{M}{10})\p{M}+/gu, '$1'); // a tower of accents covers the lines around it
}

export const isClean = (text: string) => withoutHidden(text) === text;

// For titles and other short parts. They appear inside our own messages, so a line break could fake one.
export const oneLine = (text: string) => withoutHidden(text).replace(/\s{2,}|[\t\n]/g, ' ').trim();

// True if a reader would see something. A Hindi or Arabic vowel sign can be a whole answer. An accent such as ´ cannot.
export const isVisible = (text: string) => /[^\s\p{Z}\p{M}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]/u.test(text)
  || /(?=\p{M})[^\u0300-\u036F\u180B-\u180F\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE00-\uFE2F]/u.test(text);

// For a person checking a pack: shows such a character, or a direction mark, as its number instead of obeying it.
export const showHidden = (text: string) => text.replace(HIDDEN, (c, flag?: string) => flag ?? number(c)).replace(/[\p{Co}\u061C\u200E\u200F]/gu, number);
const number = (c: string) => `‹${c.codePointAt(0)!.toString(16).padStart(2, '0')}›`;
