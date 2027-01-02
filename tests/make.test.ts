import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { packFromDraft, type PackDraft } from '../src/packs/make';
import { withoutHidden } from '../src/packs/hidden';
import { decodePack, LIMITS, MAX_PACK_BYTES, packLabel } from '../src/packs/pack';

const draft = (change: Partial<PackDraft> = {}): PackDraft => ({
  title: 'My cells notes', subject: 'Biology', curriculum: 'National curriculum', class: 'Year 9',
  lesson: [{ heading: 'What a cell is', body: 'The smallest living part of a plant or animal.' }],
  questions: [{ prompt: 'What is a cell?', choices: ['A living part', 'A rock'], answer: 0, explanation: 'Cells are alive.' }],
  ...change,
});
const make = async (change?: Partial<PackDraft>, phone = 'en-US') => decodePack(await packFromDraft(draft(change), phone));
const problem = (change: Partial<PackDraft>) => packFromDraft(draft(change), 'en').then(() => 'no problem', (e: Error) => e.message);
const q = (change: object = {}) => ({ ...draft().questions[0]!, ...change });

describe('making a pack', () => {
  it('keeps what the student wrote', async () => {
    expect(await make()).toMatchObject({
      formatVersion: 2, title: 'My cells notes', subject: 'Biology', curriculum: 'National curriculum', class: 'Year 9', level: 'Year 9', edition: 1,
      lesson: draft().lesson, questions: [{ prompt: 'What is a cell?', choices: ['A living part', 'A rock'], answer: 0, explanation: 'Cells are alive.' }], sources: [],
    });
  });
  it('is labelled as made by a student, and never as checked', async () => {
    const p = await make({ questions: [q({ reviewed: true })] });
    expect([packLabel(p), p.questions[0]!.reviewed]).toEqual(['Made by a student', false]);
  });
  it('keeps nothing it did not ask for, such as a name', async () => {
    const p = await make({ author: 'Amina', email: 'a@b.c' } as Partial<PackDraft>);
    expect(JSON.stringify(p)).not.toMatch(/Amina|a@b\.c/);
  });
  it('needs only a title, a subject and one lesson section', async () => {
    const p = await make({ curriculum: ' ', class: undefined, questions: [] });
    expect(p).toMatchObject({ level: 'Any level', questions: [] });
    expect(Object.keys(p)).not.toContain('curriculum');
    expect(Object.keys(p)).not.toContain('class');
  });
  it('allows a question with no explanation', async () => {
    expect((await make({ questions: [q({ explanation: undefined })] })).questions[0]!.explanation).toBe('');
  });
  it('tidies spaces and line endings from pasted text, but keeps blank lines', async () => {
    const p = await make({ title: '  My notes \n', lesson: [{ heading: ' One ', body: '\r\nFirst.\r\n\r\nSecond.\r\n' }] });
    expect([p.title, p.lesson[0]]).toEqual(['My notes', { heading: 'One', body: 'First.\n\nSecond.' }]);
  });
  it('ignores rows left completely empty', async () => {
    const p = await make({ lesson: [{ heading: '', body: ' ' }, ...draft().lesson], questions: [q(), { prompt: '', choices: ['', ''], answer: undefined }] });
    expect([p.lesson.length, p.questions.length]).toEqual([1, 1]);
  });
  it('keeps the right answer right when an empty choice is dropped', async () => {
    const [made] = (await make({ questions: [q({ choices: ['', 'A rock', ' ', 'A living part'], answer: 3 })] })).questions;
    expect(made!.choices[made!.answer]).toBe('A living part');
    expect(made!.choices).toEqual(['A rock', 'A living part']);
  });
  it('works in any writing system', async () => {
    const p = await make({ title: 'الخلية', subject: '生物', lesson: [{ heading: 'ما هي؟', body: 'أصغر جزء حي 🌱' }] }, 'ar-EG');
    expect(p).toMatchObject({ title: 'الخلية', subject: '生物', language: 'ar-EG', lesson: [{ heading: 'ما هي؟', body: 'أصغر جزء حي 🌱' }] });
    expect(p.id).toMatch(/^made-[0-9a-f]{16}$/);
  });
  it('uses the chosen language, or the language of the phone', async () => {
    expect((await make({ language: 'es' })).language).toBe('es');
    expect((await make({}, 'pt-BR')).language).toBe('pt-BR');
    expect((await make({}, 'not a language')).language).toBe('en');
    expect(await problem({ language: 'Spanish' })).toBe('Choose a language for the pack.');
  });
  it('gets an id that says nothing about the student, even when the title does', async () => {
    expect((await make({ title: 'Amina Khan, Year 9 notes' })).id).toMatch(/^made-[0-9a-f]{16}$/);
  });
  it('gets the same id if saved twice, and a new one if anything changes', async () => {
    const id = (await make()).id;
    expect((await make()).id).toBe(id);
    expect((await make({ class: 'Year 10' })).id).not.toBe(id);
    expect((await make({ title: 'My cell notes' })).id).not.toBe(id);
  });
  it('can be opened in the form again to fix something, and is the same pack if nothing changed', async () => {
    const first = await make();
    expect(await packFromDraft(first, 'fr')).toEqual(await packFromDraft(draft(), 'en-US'));
    const fixed = decodePack(await packFromDraft({ ...first, title: 'My cells notes, fixed' }, 'fr'));
    expect(fixed).toEqual({ ...first, id: fixed.id, title: 'My cells notes, fixed' });
  });
});

describe('when something is missing or wrong, it says what to fix', () => {
  const cases: [string, Partial<PackDraft>][] = [
    ['Give the pack a title.', { title: '  ' }],
    ['Say which subject it is.', { subject: '' }],
    ['Write at least one lesson section.', { lesson: [] }],
    ['Write at least one lesson section.', { lesson: [{ heading: ' ', body: '' }] }],
    ['Section 2 needs a heading.', { lesson: [...draft().lesson, { heading: '', body: 'Text' }] }],
    ['Section 1 has a heading but no text.', { lesson: [{ heading: 'H', body: ' \n ' }] }],
    ['Type question 1.', { questions: [q({ prompt: ' ' })] }],
    ['Question 2 needs at least 2 choices.', { questions: [q(), q({ choices: ['One', ' '] })] }],
    ['Question 1 has 7 choices. The most is 6.', { questions: [q({ choices: ['1', '2', '3', '4', '5', '6', '7'] })] }],
    ['Question 1 has the same choice twice.', { questions: [q({ choices: ['Yes', 'No', ' Yes'] })] }],
    ['Mark the right answer for question 1.', { questions: [q({ answer: undefined })] }],
    ['The right answer for question 1 is empty. Type it, or mark another choice.', { questions: [q({ choices: ['A', 'B', ''], answer: 2 })] }],
    ['Mark the right answer for question 1.', { questions: [q({ answer: 9 })] }],
    ['The title is too long. The most is 120 characters, and this is 121.', { title: 'x'.repeat(121) }],
    ['The class is too long. The most is 40 characters, and this is 41.', { class: 'x'.repeat(41) }],
    ['The text in section 1 is too long. The most is 20,000 characters, and this is 20,001.', { lesson: [{ heading: 'H', body: 'x'.repeat(20_001) }] }],
    ['Choice 2 in question 1 is too long. The most is 400 characters, and this is 401.', { questions: [q({ choices: ['A', 'x'.repeat(401)] })] }],
    ['A pack can have up to 40 sections. This has 41.', { lesson: Array(41).fill(draft().lesson[0]) }],
    ['A pack can have up to 100 questions. This has 101.', { questions: Array(101).fill(q()) }],
  ];
  it.each(cases)('%s', async (message, change) => { expect(await problem(change)).toBe(message); });

  it('counts rows as the student sees them, even after an empty one', async () => {
    expect(await problem({ questions: [q(), { prompt: '', choices: [], answer: undefined }, q({ answer: undefined })] })).toBe('Mark the right answer for question 3.');
  });
  it('refuses a pack too big to pass on by QR code, or to open again', async () => {
    const big = 'This pack is too big to pass on. Make it shorter, or split it into two packs.';
    const noise = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + (Math.imul(i, 48271) >>> 7) % 20000)).join('');
    expect(await problem({ lesson: [{ heading: 'H', body: noise(12_000) }] })).toBe('no problem'); // long, but fine
    expect(await problem({ lesson: [0, 1, 2, 3].map((k) => ({ heading: 'H', body: noise(80_000).slice(k * 20_000, k * 20_000 + 20_000) })) })).toBe(big);
    expect(await problem({ lesson: Array(40).fill({ heading: 'H', body: '生'.repeat(20_000) }) })).toBe(big); // small when squeezed, 2.4 MB when opened
  });
});

// Whatever a student leaves in the form, they get a working pack or a sentence about what to fix.
it('cleans what a student pastes, and still keeps every word', async () => {
  const p = await make({ title: ' My\u200B\u200F cells\n\uE000notes ', lesson: [{ heading: 'A\r\nB', body: 'One\n \n\n\n\nTwo\u202E.\n\tThree' }], questions: [] });
  expect([p.title, p.lesson]).toEqual(['My cells □notes', [{ heading: 'A B', body: 'One\n\nTwo.\n\tThree' }]]); // a letter only one font has
});
it('makes one pack from the same words, however the accents were typed', async () => {
  expect((await make({ title: 'Ene\u0301rgie' })).id).toBe((await make({ title: 'En\u00E9rgie' })).id);
});
it('gives a pack that comes out the same when it is made again, even from a mess of accents and marks', async () => {
  // The upload program makes each pack again, and refuses one that comes out different.
  let seed = 3; const next = (n: number) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const parts = ['\u0300', '\u0323', '\u0345', '\u200E', '\u200F', '\u200C', '\u200D', 'a', 'ب', '\u064B', '\u05B0', '\uFE0F', '\u00A0', '\u034F', ' ', '\n', '1', '\u05BE'];
  for (let i = 0; i < 1500; i++) {
    const text = 'x' + Array.from({ length: 14 }, () => parts[next(parts.length)]).join(''), bytes = await packFromDraft(draft({ title: text, lesson: [{ heading: 'H', body: text }] }), 'en');
    const { title, lesson } = decodePack(bytes);
    expect(await packFromDraft(draft({ title, lesson }), 'en'), JSON.stringify(text)).toEqual(bytes);
  }
});
it('refuses thousands of short lines, because a person has to read them before it goes public', async () => {
  const lines = (n: number) => make({ lesson: Array.from({ length: n / 500 }, () => ({ heading: 'H', body: 'a\n'.repeat(500) + 'b' })) });
  expect((await lines(1500)).lesson.length).toBe(3);
  await expect(lines(2500)).rejects.toThrow('This pack is too big to pass on.');
});
it('refuses the same amount of reading without line breaks', async () => {
  const long = (sections: number) => problem({ lesson: Array(sections).fill({ heading: 'H', body: 'x'.repeat(19_900) }) });
  expect(await long(7)).toBe('no problem');
  for (const sections of [8, 40]) expect(await long(sections)).toMatch('This pack is too big to pass on.');
});
it('still takes a long pack that a student would really make, and every pack of ours', async () => {
  const words = (n: number) => 'A cell is the smallest living part of a plant. '.repeat(Math.ceil(n / 47)).slice(0, n);
  const lesson = Array(20).fill({ heading: 'A normal heading', body: Array(5).fill(words(500)).join('\n\n') });
  const questions = Array(60).fill(q({ prompt: words(150), choices: [1, 2, 3, 4].map((n) => `${n} ${words(60)}`), explanation: words(300) }));
  expect(await problem({ lesson, questions })).toBe('no problem');
  const files = readdirSync('content', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json') && !f.startsWith('curricula'));
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) expect(await packFromDraft(JSON.parse(readFileSync(`content/${file}`, 'utf8')), 'en').then(() => 'no problem', String), file).toBe('no problem');
});
it('uses the phone’s language on its own when the rest of its code is unusual', async () => {
  expect([(await make({}, 'ca-ES-valencia')).language, (await make({}, 'en-us')).language, (await make({}, 'pt-BR')).language, (await make({}, '???')).language]).toEqual(['ca', 'en', 'pt-BR', 'en']);
});
it('takes a question about one small sign, or about the shapes of a letter', async () => {
  const choices = async (...c: string[]) => (await make({ questions: [{ prompt: 'Which one?', choices: c, answer: 0 }] })).questions[0]!.choices;
  for (const c of [['ि', 'ी'], ['\u064E', '\u064F'], ['\u05B8', '\u05B7'], ['\u0E31', '\u0E34'], ['ه\u200D', '\u200Dه', '\u200Dه\u200D'], ['🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '🏴󠁧󠁢󠁷󠁬󠁳󠁿']]) expect(await choices(...c)).toEqual(c);
});
it('says what is missing when a box holds only something that cannot be seen', async () => {
  await expect(make({ title: '\u2800' })).rejects.toThrow('Give the pack a title.');
  await expect(make({ lesson: [{ heading: 'H', body: '\u0301' }] })).rejects.toThrow('Section 1 has a heading but no text.');
});
it('copes with 3,000 messy forms', async () => {
  let seed = 7;
  const pick = <T>(from: readonly T[]) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return from[(seed >>> 8) % from.length]!; };
  const word = () => pick(['Cells', 'خلية', '细胞', 'a\r\nb', ' x ', '', '', '  ', '<b>hi</b>', '"quote" \\ \u0000', '🌱', '\ud83c', '\u2800', '\u0301', 'ि', '\u200D', '\u200Dه', '\uE000', '\u05BE', '\u00A0\u2009', 'y'.repeat(LIMITS.choice + 1)]);
  const list = <T>(of: () => T, sizes: readonly number[]) => Array.from({ length: pick(sizes) }, of);
  let made = 0;
  const messages = new Set<string>();
  for (let i = 0; i < 3000; i++) {
    const form: PackDraft = {
      title: pick(['Notes', word()]), subject: pick(['Maths', word()]), curriculum: pick([undefined, word()]), class: pick([undefined, 'Year 9', word()]), language: pick([undefined, undefined, 'ar', 'Arabic']),
      lesson: [...list(() => ({ heading: pick(['H', word()]), body: pick(['B', word()]) }), [0, 1, 2])],
      questions: list(() => ({ prompt: pick(['Q?', word()]), choices: pick([['1', '2', '3'], list(word, [0, 1, 2, 3, 7])]), answer: pick([0, 0, 1, 2, -1, 1.5, NaN, undefined]), explanation: pick([undefined, word()]) }), [0, 1, 2]),
    };
    try {
      const bytes = await packFromDraft(form, 'en'), p = decodePack(bytes);
      expect([p.madeBy, p.questions.some((x) => x.reviewed), bytes.length <= MAX_PACK_BYTES]).toEqual(['student', false, true]);
      for (const x of p.questions) expect(form.questions.some((f) => withoutHidden(f.choices[f.answer!] ?? '').trim() === x.choices[x.answer])).toBe(true);
      made++;
    } catch (e) { messages.add((e as Error).message); }
  }
  expect(made).toBeGreaterThan(200);
  for (const m of messages) expect(m).toMatch(/^(Give|Say|Write|Section|Type|Question|Mark|The|Choice|Choose|A pack|This pack) [^{[]+\.$/);
});
