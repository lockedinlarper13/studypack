import { gzipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { checkUpload } from '../scripts/uploads/check';
import { publishedPacks } from '../scripts/uploads/published';
import { answer, type Store } from '../scripts/uploads/program';
import { idFor, packFromDraft, type PackDraft } from '../src/packs/make';
import { decodePack, type Pack } from '../src/packs/pack';
import { LANGUAGES, loadWords } from '../src/text/words';

const draft: PackDraft = {
  title: 'My cells notes', subject: 'Biology', class: 'Year 9', language: 'en',
  lesson: [{ heading: 'Cells', body: 'All living things are made of cells.' }],
  questions: [{ prompt: 'What are living things made of?', choices: ['Cells', 'Metal'], answer: 0, explanation: 'Every one of them.' }],
};
const made = (change: Partial<PackDraft> = {}) => packFromDraft({ ...draft, ...change }, 'en');
const zip = (value: unknown) => gzipSync(strToU8(typeof value === 'string' ? value : JSON.stringify(value)));
const forged = async (change: object) => zip({ ...decodePack(await made()), ...change }); // right in every way but the change
const refusal = (bytes: Uint8Array) => checkUpload(bytes).then(() => 'accepted', (e: Error) => e.message);

const NOT_A_PACK = 'That is not a valid study pack.', TOO_BIG = 'This pack is too big. The most is 50 KB.';
const NOT_OURS = 'This app did not make that pack in this form, so it cannot go in the public library. If you made it here, update the app and make it again.';

describe('an honest pack', () => {
  it('is accepted, in any writing system, and comes out exactly as the app made it', async () => {
    for (const change of [{}, { title: 'कोशिका क्‍या है?', language: 'hi' }, { title: 'الخلية', language: 'ar' }, { title: '细胞 👩‍🔬 ❤️ 🇰🇪', language: 'zh' }, { questions: [] }, { class: undefined, curriculum: 'CBSE' }]) {
      const bytes = await made(change), checked = await checkUpload(bytes);
      expect(checked.bytes).toEqual(bytes);
      expect(checked.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    }
  });
  it('is accepted after pasting text with hidden characters, because the pack maker takes them out', async () => {
    const bytes = await made({ title: 'My\u200B cells\uFEFF notes\u202E', lesson: [{ heading: 'A\u0007', body: 'One\u2028two\u00AD.' }] });
    expect(decodePack((await checkUpload(bytes)).bytes)).toMatchObject({ title: 'My cells notes', lesson: [{ heading: 'A', body: 'One\ntwo.' }] });
  });
});

it('an honest pack is the same, and accepted, whatever language the app is in, even without a class', async () => {
  for (const { code } of LANGUAGES) {
    await loadWords(code);
    const bytes = await packFromDraft({ ...draft, class: undefined }, code);
    await loadWords('en'); // the program is not in the student's language
    expect((await checkUpload(bytes)).bytes, code).toEqual(bytes);
    expect((await checkUpload(bytes)).pack.level, code).toBe('Any level');
  }
  expect(await refusal(await forged({ level: 'Any level' }))).toBe(NOT_OURS); // it says which class it is for
});

// Ordinary questions, as a student would type them: numbers in both kinds of digits, joined letters, and English words.
it.each([
  ['hi', 'प्रतिशत', '80 का 25% कितना होता है?', ['20', '२५', '१२.५', '₹40'], 'क्योंकि 80 ÷ 4 = 20 है।'],
  ['hi', 'कोशिका', 'पौधे की कोशिका में DNA कहाँ होता है?', ['केंद्रक (nucleus)', 'कोशिका भित्ति', 'रिक्\u200Dतिका', 'श्री\u200Cमान'], 'डी\u200Cएनए केंद्रक में होता है, और पढ़ाई ज़रूरी है।'],
  ['hi', 'मात्राएँ', '“कि” में कौन सी मात्रा है?', ['ि', 'ी', 'ु', 'ं'], 'क + ि = कि'],
  ['ur', 'فیصد', '80 کا 25% کتنا ہوتا ہے؟', ['20', '۲۵', '۱۲٫۵', '40 روپے'], 'کیونکہ 80 ÷ 4 = 20 ہے۔'],
  ['ur', 'خلیہ', 'خلیے میں DNA کہاں ہوتا ہے؟', ['مرکزہ (nucleus) میں', 'بین\u200Cالاقوامی', 'خلوی دیوار', 'گھر'], 'یہ ۱۹۵۳ میں معلوم ہوا۔'],
  ['ar', 'النسبة المئوية', 'كم يساوي 25% من 80؟', ['20', '٢٥', '١٢٫٥', '-3'], 'لأن 80 ÷ 4 = 20.'],
  ['ar', 'الخلية', 'أين يوجد الـ DNA في الخلية؟', ['في النواة (nucleus)\u200F', 'في الجدار الخلوي', 'لا يوجد', 'مُدَرِّسَةٌ'], 'الماء هو H₂O، والسرعة 5 km/h.'],
  ['ar', 'شكل الحرف', 'ما شكل حرف الهاء في آخر الكلمة؟', ['ه\u200D', '\u200Dه\u200D', '\u200Dه', 'هـ'], 'مثل: وجه'],
  ['bn', 'শতকরা', '80 এর 25% কত?', ['20', '২৫', '১২.৫', '৳40'], 'কারণ 80 ÷ 4 = 20।'],
  ['bn', 'কোষ', 'কোষের DNA কোথায় থাকে?', ['নিউক্লিয়াসে (nucleus)', 'র\u200D্যাম', 'কোষপ্রাচীরে', 'উৎস'], 'রাষ্ট্র, ক্ষমা, পড়া ও দুঃখ ঠিকমতো দেখা যায়।'],
])('an ordinary question in %s is accepted, and not a letter of it changes: %s', async (language, title, prompt, choices, explanation) => {
  const words = { title, subject: title, class: title, language, lesson: [{ heading: title, body: `${prompt}\n\n${explanation}` }], questions: [{ prompt, choices, answer: 0, explanation }] };
  const { pack } = await checkUpload(await made(words));
  // NFC only types an accent in one fixed way. It looks the same.
  const same = JSON.parse(JSON.stringify(words).normalize('NFC'));
  expect(pack).toMatchObject({ ...same, questions: [{ ...same.questions[0], reviewed: false }] });
});

describe('an attack is refused', () => {
  it('a small file that unpacks to something huge', async () => {
    const huge = gzipSync(new Uint8Array(40_000_000)); // 40 MB of nothing
    expect(huge.length).toBeLessThan(50 * 1024);
    const start = performance.now();
    expect(await refusal(huge)).toBe(NOT_A_PACK);
    expect(performance.now() - start).toBeLessThan(1000);
  });
  it('a file over 50 KB', async () => { expect(await refusal(new Uint8Array(50 * 1024 + 1))).toBe(TOO_BIG); });
  it.each([
    ['nothing', new Uint8Array()], ['random bytes', new Uint8Array(500).map((_, i) => (i * 7919) % 256)], ['not a pack', zip({ hello: 1 })],
    ['a list inside a list, 100,000 deep', zip('['.repeat(100_000))], ['half a file', zip({}).slice(0, 12)],
  ])('%s', async (_, bytes) => { expect(await refusal(bytes)).toBe(NOT_A_PACK); });

  it.each([
    ['a false label: no longer "made by a student"', { madeBy: undefined }],
    ['a false label: a translation of ours', { translationOf: 'percentages' }],
    ['a false "reviewed" mark', { questions: [{ prompt: 'P', choices: ['a', 'b'], answer: 0, explanation: '', reviewed: true }] }],
    ['a copied id: one of our packs', { id: 'percentages' }],
    ['a copied id: another student’s pack', { id: 'made-0123456789abcdef' }],
    ['changed text under the old id', { title: 'Something else' }],
    ['a false edition', { edition: 9 }], ['false sources', { sources: ['Checked by a teacher'] }], ['a level it was not given', { level: 'Checked by a teacher' }],
      ])('%s', async (_, change) => { expect(await refusal(await forged(change))).toBe(NOT_OURS); });

  it.each([
    ['colours and commands for a terminal', '\u001B[2J\u001B[31mapproved'], ['a backspace', 'bad\b\b\bgood'], ['reversed reading order', 'abc\u202Edcba'],
    ['a zero-width space', 'a\u200Bb'], ['letters that cannot be seen', '\u{E0061}\u{E0070}\u{E0070}'], ['half an emoji', 'a\uD83Cb'],
    ['text that was already broken', 'a\uFFFDb'], ['a message in a run of joiners', 'a\u200C\u200D\u200C\u200C\u200Db'], ['invisible letters', 'a\u3164b'],
  ])('hidden characters: %s', async (_, text) => {
    for (const change of [{ title: text }, { lesson: [{ heading: 'H', body: text }] }, { questions: [{ prompt: 'P', choices: ['a', text], answer: 0, explanation: '', reviewed: false }] }]) {
      expect(await refusal(await forged(change))).toBe(NOT_A_PACK);
    }
  });
  it('more than a person can read, even if every other part of it is right', async () => {
    const forgedWith = async (sections: number) => {
      const { id: _, ...rest } = decodePack(await made()), pack = { ...rest, lesson: Array(sections).fill({ heading: 'H', body: 'x'.repeat(19_900) }) };
      return zip({ id: await idFor(pack), ...pack });
    };
    expect(await refusal(await forgedWith(7))).toBe('accepted');
    expect(await refusal(await forgedWith(40))).toBe(NOT_OURS);
  });
  it('broken letters inside the file', async () => {
    const bytes = strToU8(JSON.stringify({ ...decodePack(await made()), title: 'abc' })), at = bytes.findIndex((b, i) => b === 97 && bytes[i + 1] === 98 && bytes[i + 2] === 99);
    bytes[at] = 0xff;
    expect(await refusal(gzipSync(bytes))).toBe(NOT_A_PACK);
  });

  it('anything extra in the file, such as a name', async () => {
    const honest = await made(), pack = decodePack(honest);
    for (const bytes of [
      zip({ author: 'Ana Pérez', ...pack }), zip({ ...pack, lesson: pack.lesson.map((s) => ({ ...s, note: 'ana@example.com' })) }),
      gzipSync(strToU8(JSON.stringify(pack)), { filename: 'ana-perez.json' }), new Uint8Array([...honest, ...strToU8('Ana Pérez')]),
    ]) expect(await refusal(bytes)).toBe(NOT_A_PACK);
  });
  it('the same pack squeezed another way has the same fingerprint', async () => {
    const honest = await made(), again = gzipSync(strToU8(JSON.stringify(decodePack(honest))), { level: 1, mtime: 1 });
    expect(again).not.toEqual(honest);
    expect((await checkUpload(again)).fingerprint).toBe((await checkUpload(honest)).fingerprint);
  });
});

// ---- The program: what a stranger can send to its address ----

const SITE = 'https://example.org';
function memory(result: Awaited<ReturnType<Store['receive']>> | Error = 'saved') {
  const kept: { packs: Uint8Array[]; reports: string[] } = { packs: [], reports: [] };
  const give = async <T>(value: T) => { if (result instanceof Error) throw result; return value; };
  const store: Store = {
    receive: async (pack) => { if (result === 'saved') kept.packs.push(pack); return give(result as 'saved'); },
    isPublished: async (id) => give(id === 'made-0123456789abcdef'),
    report: async (id, reason) => { if (result !== 'busy') kept.reports.push(`${id} ${reason}`); return give(result === 'busy' ? 'busy' : 'saved'); },
  };
  return { store, kept };
}
const send = (body: BodyInit | null, { store = memory().store, method = 'POST', type = 'application/octet-stream' } = {}) =>
  answer(new Request('https://program.example/', { method, headers: { 'content-type': type }, ...(body !== null && { body, duplex: 'half' }) } as RequestInit), store, SITE);
const said = async (reply: Response) => [reply.status, ((await reply.json()) as { message: string }).message];

describe('the program', () => {
  it('saves an honest pack, and says what happens next', async () => {
    const { store, kept } = memory(), bytes = await made();
    expect(await said(await send(bytes as BodyInit, { store }))).toEqual([201, 'Sent. A person will decide if it can go in the public library. It might not be added.']);
    expect(kept.packs).toEqual([bytes]);
  });
  it('saves nothing that was refused', async () => {
    const { store, kept } = memory();
    expect(await said(await send((await forged({ id: 'percentages' })) as BodyInit, { store }))).toEqual([400, NOT_OURS]);
    expect(kept.packs).toEqual([]);
  });
  it('stops reading as soon as a file is too big, whatever size it claimed', async () => {
    let sent = 0, stopped = false;
    const endless = new ReadableStream({ pull: (c) => { sent += 10_000; c.enqueue(new Uint8Array(10_000)); }, cancel: () => { stopped = true; } });
    expect(await said(await send(endless))).toEqual([413, TOO_BIG]);
    expect([stopped, sent < 100_000]).toEqual([true, true]);
  });
  it.each([
    ['known', 409, 'That pack has already been sent.'],
    ['full', 503, 'Uploads are closed right now. Your pack is still on your phone.'],
    ['busy', 429, 'Many packs are arriving right now. Try again in an hour. Your pack is still on your phone.'],
  ] as const)('when the waiting room says "%s"', async (result, status, message) => {
    expect(await said(await send((await made()) as BodyInit, { store: memory(result).store }))).toEqual([status, message]);
  });
  it('says uploads are closed when the database is asleep, and gives nothing else away', async () => {
    const reply = await send((await made()) as BodyInit, { store: memory(new Error('password=hunter2 at db.internal')).store });
    expect(await said(reply)).toEqual([503, 'Uploads are closed right now. Your pack is still on your phone.']);
  });
  it('gives a code with every answer, so the app can say it in the student’s language', async () => {
    const codes = [];
    for (const reply of [await send((await made()) as BodyInit), await send((await forged({ id: 'percentages' })) as BodyInit), await send('x'), await send(null, { method: 'GET' })]) codes.push(((await reply.json()) as { code: string }).code);
    expect(codes).toEqual(['saved', 'not-ours', 'not-a-pack', 'wrong-kind']);
  });
  it('refuses other methods and other kinds of content', async () => {
    expect((await send(null, { method: 'GET' })).status).toBe(405);
    expect((await send('x', { method: 'DELETE' })).status).toBe(405);
    expect((await send((await made()) as BodyInit, { type: 'text/plain' })).status).toBe(415);
  });
  it('lets only our own website use it from a page', async () => {
    for (const reply of [await send(null, { method: 'OPTIONS' }), await send((await made()) as BodyInit), await send('x')]) {
      expect(reply.headers.get('access-control-allow-origin')).toBe(SITE);
      expect(reply.headers.get('access-control-allow-credentials')).toBeNull();
    }
  });
  it('takes a report of a pack, with a fixed reason and nothing else', async () => {
    const { store, kept } = memory(), report = (value: unknown) => send(JSON.stringify(value), { store, type: 'application/json' });
    expect(await said(await report({ id: 'made-0123456789abcdef', reason: 'copied' }))).toEqual([201, 'Thank you. A person will look at this pack.']);
    for (const bad of [{ id: 'x', reason: 'My teacher Ana Pérez wrote this' }, { id: '<script>', reason: 'wrong' }, { id: 'x' }, [], 'x', { id: 'x', reason: 'wrong', from: 'ana@example.com' }]) expect((await report(bad)).status).toBe(400);
    expect((await send('{"id":', { store, type: 'application/json' })).status).toBe(400);
    expect((await send(JSON.stringify({ id: 'x', reason: 'wrong', pad: 'x'.repeat(5000) }), { store, type: 'application/json' })).status).toBe(413);
    expect(kept.reports).toEqual(['made-0123456789abcdef copied']);
    const busy = await send(JSON.stringify({ id: 'made-0123456789abcdef', reason: 'wrong' }), { store: memory('busy').store, type: 'application/json' });
    expect(await said(busy)).toEqual([429, 'Many reports are arriving right now. Try again in an hour.']); // never "thank you" for one that was not kept
  });
  it('never sends a report about a made-up pack to the database, where it could push out a real one', async () => {
    const { store, kept } = memory();
    for (const id of ['x', 'made-0000000000000000', 'constructor']) expect(await said(await send(JSON.stringify({ id, reason: 'harmful' }), { store, type: 'application/json' }))).toEqual([404, 'That pack is not in the public library, so there is nothing for us to take down.']);
    expect(kept.reports).toEqual([]);
  });
});

describe('the list of packs on our website', () => {
  const list = JSON.stringify([{ id: 'cells', title: 'Cells' }, { id: 'sums' }]), LIST = 'https://example.org/app/packs/index.json';
  function site(replies: (string | Error)[]) {
    let now = 0; const asked: string[] = [];
    const isPublished = publishedPacks(LIST, async (address) => { asked.push(String(address)); const r = replies[Math.min(asked.length, replies.length) - 1]!; if (r instanceof Error) throw r; return new Response(r === 'gone' ? list : r, { status: r === 'gone' ? 404 : 200 }); }, () => now);
    return { isPublished, asked, later: (minutes: number) => { now += minutes * 60_000; } };
  }
  it('is read once, and again after a few minutes', async () => {
    const { isPublished, asked, later } = site([list, JSON.stringify([{ id: 'new' }])]);
    expect([await isPublished('cells'), await isPublished('sums'), await isPublished('new')]).toEqual([true, true, false]);
    expect(asked).toEqual([LIST]);
    later(6);
    expect([await isPublished('cells'), await isPublished('new')]).toEqual([false, true]);
  });
  it('is asked for once by many reports at the same moment', async () => {
    const { isPublished, asked } = site([list]);
    await Promise.all(Array.from({ length: 50 }, () => isPublished('cells')));
    expect(asked.length).toBe(1);
  });
  it('still works from the last copy when the website does not answer', async () => {
    const { isPublished, later } = site([list, new Error('down')]);
    await isPublished('cells'); later(6);
    expect([await isPublished('cells'), await isPublished('x')]).toEqual([true, false]);
  });
  it('is an error, not "no", when it was never read or makes no sense', async () => {
    for (const bad of [new Error('down'), 'gone', '<html>', '{}', '[1]', '[{"id":5}]', 'null']) await expect(site([bad]).isPublished('cells'), String(bad)).rejects.toThrow('The list of packs could not be read.');
  });
});
