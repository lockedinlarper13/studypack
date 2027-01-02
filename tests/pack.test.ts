import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import sample from '../content/sample-sums.json';
import { isVisible, oneLine, withoutHidden } from '../src/packs/hidden';
import { decodePack, encodePack, MAX_UNPACKED_BYTES, packLabel, PackSchema, type Pack } from '../src/packs/pack';

const good = PackSchema.safeParse(sample).data as Pack;
const accepts = (change: object) => PackSchema.safeParse({ ...sample, ...change }).success;
const section = { heading: 'H', body: 'B' };

describe('pack format 2', () => {
  it('reads format 2 and refuses format 1', () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ formatVersion: 1 })).toBe(false);
  });
  it('needs a lesson of 1 to 40 sections', () => {
    expect(accepts({ lesson: 'one long string' })).toBe(false);
    expect(accepts({ lesson: [] })).toBe(false);
    expect(accepts({ lesson: Array(40).fill(section) })).toBe(true);
    expect(accepts({ lesson: Array(41).fill(section) })).toBe(false);
  });
  it('limits the length of a section', () => {
    expect(accepts({ lesson: [{ heading: 'H', body: 'x'.repeat(20_000) }] })).toBe(true);
    expect(accepts({ lesson: [{ heading: 'H', body: 'x'.repeat(20_001) }] })).toBe(false);
    expect(accepts({ lesson: [{ heading: 'x'.repeat(121), body: 'B' }] })).toBe(false);
  });
  it('needs a standard language code', () => {
    for (const language of ['en', 'pt-BR', 'zh-Hans', 'ar', 'zh-Hans-CN', 'es-419', 'yue']) expect(accepts({ language }), language).toBe(true);
    // The longer ones could carry someone's name, and "en-us" would make one pack count as two.
    for (const language of ['English', '', 'en ', 'e', 'en-AnaPerez-Madrid-612345', 'en-us', 'en-uS', 'EN', 'en-US-x-ana']) expect(accepts({ language }), language).toBe(false);
  });
  it('needs a whole edition number from 1, and a level', () => {
    expect(accepts({ edition: 2 })).toBe(true);
    for (const edition of [0, 1.5, '1', undefined]) expect(accepts({ edition }), String(edition)).toBe(false);
    expect(accepts({ level: undefined })).toBe(false);
  });
  it('can say which curriculum and class it is for, but does not have to', () => {
    const { curriculum, class: forClass } = PackSchema.parse({ ...sample, curriculum: 'National curriculum', class: 'Year 9' });
    expect([curriculum, forClass]).toEqual(['National curriculum', 'Year 9']);
    expect(Object.keys(good)).not.toContain('curriculum');
    expect(accepts({ curriculum: 'x'.repeat(80), class: 'x'.repeat(40) })).toBe(true);
    for (const bad of [{ curriculum: '' }, { class: '' }, { curriculum: 'x'.repeat(81) }, { class: 'x'.repeat(41) }, { class: 9 }]) expect(accepts(bad), JSON.stringify(bad)).toBe(false);
  });
  it('can have a question with no explanation, because a student may not write one', () => {
    const [q] = sample.questions;
    expect(accepts({ questions: [{ ...q, explanation: '' }] })).toBe(true);
    expect(accepts({ questions: [{ ...q, explanation: undefined }] })).toBe(false);
  });
  it('keeps every letter in Arabic, Chinese and Spanish', () => {
    const p = { ...good, title: '¿Qué es el año?', lesson: [{ heading: 'الجمع', body: 'ثمانية زائد خمسة' }, { heading: '加法', body: '八加五等于十三 🎒' }] };
    expect(decodePack(encodePack(p))).toEqual(p);
  });
  it('refuses a saved format 1 file', () => {
    const old = { formatVersion: 1, id: 'old', title: 'Old', language: 'en', subject: 'S', lesson: 'text', questions: [], sources: [] };
    expect(() => decodePack(gzipSync(strToU8(JSON.stringify(old))))).toThrow('not a valid study pack');
  });
});

describe('our own packs', () => {
  it('keep every question marked as unreviewed until a person checks it', () => {
    expect(good.questions.length).toBe(5);
    expect(good.questions.some((q) => q.reviewed)).toBe(false);
  });
});

describe('the label that says who wrote a pack', () => {
  const AI = 'Written with AI. Not checked by a teacher yet.', STUDENT = 'Made by a student';
  const label = (reviewed: boolean[], change: object = {}) =>
    packLabel(PackSchema.parse({ ...sample, questions: reviewed.map((r) => ({ ...sample.questions[0], reviewed: r })), ...change }));
  it('says AI until a person has checked every question', () => {
    expect(label([false, false])).toBe(AI);
    expect(label([true, false])).toBe(AI);
    expect(label([true, true])).toBeNull();
  });
  it('says AI when there are no questions to check', () => {
    expect(label([])).toBe(AI);
  });
  it('always says when a student made it, whatever else the pack claims', () => {
    expect(label([false], { madeBy: 'student' })).toBe(STUDENT);
    expect(label([true], { madeBy: 'student' })).toBe(STUDENT);
  });
  it('cannot be any other words a pack chooses', () => {
    expect(accepts({ madeBy: 'a teacher' })).toBe(false);
  });
});

// Packs come from strangers' phones. Each test starts from a good pack and changes one thing.
const NOT_VALID = 'not a valid study pack';
const zip = (text: string, options = {}) => gzipSync(strToU8(text), { level: 9, mtime: 0, ...options });
const json = JSON.stringify(good);
const opens = (bytes: Uint8Array) => { try { return Boolean(decodePack(bytes)); } catch { return false; } };

describe('words in a pack', () => {
  const [q] = good.questions, short = ['title', 'subject', 'level', 'curriculum', 'class'];
  const everywhere = (text: string) => [
    ...short.map((field) => ({ [field]: text })), { sources: [text] }, { lesson: [{ ...section, heading: text }] },
    { lesson: [{ ...section, body: text }] }, { questions: [{ ...q, prompt: text }] }, { questions: [{ ...q, choices: ['a', text] }] },
  ];
  it.each([
    ['text that is turned round', 'Delete \u202Eabc'], ['turned round another way', 'a\u2067b'], ['a command for a terminal', 'a\u001B[2J'], ['a zero-width space', 'a\u200Bb'],
    ['letters nobody can see', 'a\u{E0061}\u{E0070}'], ['half an emoji', 'a\uD83C'], ['broken text', 'a\uFFFD'], ['a run of joiners', 'ک\u200C\u200D\u200C\u200C'], ['a run of direction marks', 'خلية\u200F\u200F'],
    ['a run of style marks', 'a\uFE00\uFE01\uFE05'], ['a tower of accents', `a${'\u0301'.repeat(40)}`], ['an old line ending', 'a\r\nb'], ['a line separator', 'a\u2028b'],
    ['a direction mark in left-to-right text, which turns a sum round', '\u200F8 / 2 = 4'], ['one in the middle', 'Take 1\u200F - \u200F20 drops'], ['the Arabic one', '\u061C-5'],
    ['a joiner after a Latin letter', 'a\u200Db'], ['a style mark after a letter', 'a\uFE0F'], ['one after a number', '1\uFE0F2'], ['a rare style mark', '葛\u{E0100}'], ['a letter each phone draws its own way', 'a\uE000'],
    ['a character that can never exist', 'a\uFDD0'], ['hidden words after an emoji', '❤\uFE0F\uFE05\uFE01'],
    ['a Hebrew mark that looks like a colon, and turns a sum round', '1\u05C3 8 / 2 = 4'], ['one that looks like a hyphen', '10 \u05BE 3 = 7'],
    ['a joiner in Russian, where it does nothing', 'а\u200Cб'], ['a joiner between an emoji and a letter', '👩\u200Dа'], ['a joiner in Chinese', '细\u200D胞'],
    ['one of many spaces that look alike', 'a\u2009b'], ['a space that does not break, between two words', 'a\u00A0b'], ['a narrow one', 'a\u202Fb'], ['a mark for a missing picture', 'a\uFFFCb'], ['empty braille between letters', 'a\u2800b'],
    ['two joiners between Arabic letters', 'ا\u200D\u200Dه'], ['a joiner between a letter and an emoji', 'a\u200D👩'], ['a Mongolian mark between other letters', 'a\u180Eb'], ['a Mongolian shape after another letter', 'a\u180Bb'],
    ['a flag with other letters hidden in it', '🏴\u{E0061}\u{E006E}\u{E0061}\u{E007F}'],
  ])('are refused everywhere with %s', (_, text) => { for (const change of everywhere(text)) expect(accepts(change), Object.keys(change)[0]).toBe(false); });
  it.each([
    ['only spaces', '   '], ['a zero-width space', '\u200B'], ['one joiner', '\u200D'], ['an empty letter', '\u3164'], ['an empty braille letter', '\u2800'],
    ['a direction mark', '\u200F'], ['a lone accent', '\u0301'], ['wide spaces', '\u3000\u00A0'],
  ])('are refused when nothing can be seen: %s', (_, text) => { for (const change of everywhere(text)) expect(accepts(change), Object.keys(change)[0]).toBe(false); });
  it('stay on one line in titles and other short parts, so they cannot fake a message', () => {
    for (const text of ['Cells\n\nThis pack is safe', 'Cells\tx', `Cells${' '.repeat(60)}x`, ' Cells', 'Cells ']) {
      for (const change of everywhere(text).slice(0, 7)) expect(accepts(change), JSON.stringify(change)).toBe(false);
    }
  });
  it('may have several lines in a lesson, question, choice or explanation', () => {
    expect(accepts({ lesson: [{ ...section, body: 'One\n\n\tTwo' }], questions: [{ ...q, prompt: 'A\nB', choices: ['1\n2', '3'], explanation: 'x\ny' }] })).toBe(true);
    expect(accepts({ questions: [{ ...q, explanation: 'x\u202Ey' }] })).toBe(false);
  });
  it('work in every writing system', () => {
    for (const text of ['क्‍ष और क्‌ष', 'می‌خواهم', 'خلية النبات', 'abc\u200F (ابج)', 'שָׁלוֹם', 'בְּרֵאשִׁ֖ית', 'ภาษาไทยที่นี่', 'မြန်မာ', 'བསྒྲུབས', '한국어', '日本語　テスト', 'Qu’est-ce que\u00A0: l’ADN ?', '👩‍🔬 ❤️‍🔥 👍🏽 🏴 🇰🇪', '1️⃣ #️⃣ x² ≤ π', '©️ ☺︎', 'ᠮᠣᠩ᠋ᠭᠣᠯ', 'ᠬᠠᠷ\u180Eᠠ', 'בית\u05BEספר', 'סוף\u05C3', '\u200Dه', '\u200Dه\u200D', 'ه\u200D', '5 + 3 = \u061F', '٣ + ٢ = \u061F', '10\u00A0000 km', '«\u202Fmot\u202F»', '⠓⠊\u2800⠽⠕⠥',
      '🏴󠁧󠁢󠁥󠁮󠁧󠁿 🏴󠁧󠁢󠁳󠁣󠁴󠁿 🏴󠁧󠁢󠁷󠁬󠁳󠁿', 'ि', 'ী', '\u064E', '\u05B8', '\u0E31', 'שלום\u200F (abc)\u200E', 'e\u0301', '?', '🦠']) {
      for (const change of everywhere(text)) expect(accepts(change), `${text} in ${Object.keys(change)[0]}`).toBe(true);
    }
  });
});

describe('cleaning words, for the pack maker', () => {
  it('makes any text pass, and gives the same answer when it is done twice', () => {
    const parts = ['a', ' ', '\n', '\r', '\t', '\u200C', '\u200D', '\u200B', '\uD83C', '\uDF31', '🌱', '\u202E', '\u2028', '\u0000', 'ا', '\u{E0061}', '\uFFFD', '\uFE0F', '\u0301', '\u00A0', '\u3164', '\u202F', '\u2009', '\u05BE', 'ב', '1', '.', '👩', '\uE000', '\u2800', '⠓', '\u180E', 'ᠠ', '\uFFFC', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'क', 'ि', '\u200F'];
    let seed = 5; const next = (n: number) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
    for (let i = 0; i < 20_000; i++) {
      const text = Array.from({ length: 12 }, () => parts[next(parts.length)]).join('') + '\u0301'.repeat(next(3) * 9);
      expect(withoutHidden(withoutHidden(text))).toBe(withoutHidden(text));
      expect(oneLine(oneLine(text))).toBe(oneLine(text));
      if (isVisible(oneLine(text))) expect(accepts({ title: oneLine(text), lesson: [{ ...section, body: withoutHidden(text) }] }), JSON.stringify(text)).toBe(true);
    }
  });
  it('keeps what a reader would see', () => {
    expect(oneLine('  My\u200B cells\r\n\n notes\uFEFF ')).toBe('My cells notes');
    expect(withoutHidden('One\u2028two\u00AD.\r\nThree')).toBe('One\ntwo.\nThree');
    expect(withoutHidden('a\u2003b\u00A0c\u2800d 5\u00A0kg')).toBe('a b c d 5\u00A0kg'); // a space stays a space
    expect(withoutHidden('1\u05C3 10 \u05BE 3 = 7')).toBe('1: 10 - 3 = 7'); // what the student saw on their own screen
    expect(withoutHidden('\uF044x')).toBe('□x'); // a letter from a font such as Symbol. Taking it out would change a formula without a word
  });
});

describe('a pack file', () => {
  it('never opens with other words when any one bit is damaged', () => {
    const file = encodePack(good), changed: number[] = [];
    let refused = 0;
    for (let at = 0; at < file.length; at++) for (const bit of [1, 128]) {
      const damaged = new Uint8Array(file); damaged[at]! ^= bit;
      try { if (JSON.stringify(decodePack(damaged)) !== json) changed.push(at); } catch { refused++; }
    }
    expect(changed).toEqual([]);
    expect(refused).toBeGreaterThan(file.length * 1.9); // a few bits hold no words, such as the date
    for (let at = file.length - 8; at < file.length; at++) { const damaged = new Uint8Array(file); damaged[at]! ^= 1; expect(opens(damaged)).toBe(false); }
  });
  it('is read up to exactly 1 MB unpacked, and not at one byte more', () => {
    const spaces = (total: number) => zip(json + ' '.repeat(total - strToU8(json).length));
    // Spaces after a pack are refused anyway, so this needs a real reason: the reader must stop, not just say no.
    const read = vi.spyOn(JSON, 'parse');
    expect(opens(spaces(MAX_UNPACKED_BYTES))).toBe(false); expect(read).toHaveBeenCalledTimes(1);
    expect(opens(spaces(MAX_UNPACKED_BYTES + 1))).toBe(false); expect(read).toHaveBeenCalledTimes(1);
    expect(opens(zip(json + ' '.repeat(20_000_000)))).toBe(false); expect(read).toHaveBeenCalledTimes(1);
    read.mockRestore();
  });
  it('is refused at once if it is too big before unpacking, even if it unpacks to nothing', () => {
    const blocks = 1_000_000, file = new Uint8Array(10 + blocks * 5 + 8); // gzip blocks that hold nothing
    file.set([31, 139, 8]);
    for (let i = 0; i < blocks; i++) file.set([Number(i === blocks - 1), 0, 0, 255, 255], 10 + i * 5);
    const start = performance.now();
    expect(opens(file)).toBe(false);
    expect(performance.now() - start).toBeLessThan(20);
  });
  it('has no room for words that no screen shows', () => {
    const p = JSON.parse(json) as Pack;
    expect(opens(zip(json))).toBe(true);
    for (const [what, text] of Object.entries({
      'an unknown field': JSON.stringify({ ...p, author: 'Ana' }), 'one in a section': JSON.stringify({ ...p, lesson: [{ ...section, note: 'Ana' }] }),
      'one in a question': JSON.stringify({ ...p, questions: [{ ...p.questions[0], by: 'Ana' }] }), 'a field written twice': json.replace('"title":', '"title":"Ana","title":'),
      'a field with a special name': json.replace('"title":', '"__proto__":"Ana","title":'), 'spaces between fields': JSON.stringify(p, null, 1), 'text in code': json.replace('"language":"en"', '"language":"\\u0065n"'),
    })) expect(opens(zip(text)), what).toBe(false);
    expect(opens(zip(json, { filename: 'ana.json' })), 'a file name').toBe(false);
    expect(opens(new Uint8Array([...encodePack(good), ...strToU8('Ana')])), 'words after the end').toBe(false);
    expect(opens(new Uint8Array([...encodePack(good), ...zip('')])), 'a second file inside').toBe(false);
  });
  it('is written with nothing extra in it', () => {
    expect(() => encodePack({ ...good, author: 'Ana' } as Pack)).toThrow();
    expect(strFromU8(gunzipSync(encodePack(good)))).toBe(JSON.stringify(PackSchema.parse(good)));
  });
  it('is never slow to write, even with text made to be slow', () => {
    let seed = 1; const letter = () => ((seed = (seed * 16807) % 2147483647) & 1024 ? 'a' : 'b');
    const slow = { ...good, lesson: Array.from({ length: 16 }, () => ({ heading: 'H', body: Array.from({ length: 20_000 }, letter).join('') })) };
    const time = (work: () => void) => { const start = performance.now(); work(); return performance.now() - start; };
    const most = time(() => gzipSync(strToU8(JSON.stringify(slow)), { level: 9 }));
    expect(time(() => encodePack(slow))).toBeLessThan(most / 2); // compared, because a busy computer slows both
  });
  it('says the same thing whatever is wrong', () => {
    for (const bad of [new Uint8Array(), new Uint8Array(3), zip('{}'), zip('['.repeat(100_000)), zip(JSON.stringify({ ...good, title: 'a\nb' }))]) expect(() => decodePack(bad)).toThrow(NOT_VALID);
  });
});
