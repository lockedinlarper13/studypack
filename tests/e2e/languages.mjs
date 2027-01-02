// Checks that the library, the courses and the starter pack follow the language a student chooses, in a real browser.
// It builds a copy of the app with a few translated packs added, so it does not depend on which ones exist today.
import { chromium } from 'playwright';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildCatalogue } from '../../scripts/build-catalogue.ts';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { noTestPack } from './no-test-pack.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5193/', ROOT = `${process.cwd()}/.tmp/languages-test`, OUT = `${ROOT}/site`;

rmSync(ROOT, { recursive: true, force: true });
for (const part of ['src', 'public', 'index.html']) cpSync(part, `${ROOT}/${part}`, { recursive: true });
const files = [];
const add = (name, pack) => {
  const text = JSON.stringify(pack);
  mkdirSync(`${ROOT}/content/${name.includes('/') ? name.split('/')[0] : ''}`, { recursive: true });
  writeFileSync(`${ROOT}/content/${name}`, text);
  files.push({ name, text });
};
const percentages = JSON.parse(readFileSync('content/percentages.json', 'utf8')), moon = { ...percentages, id: 'moon', title: 'The Moon' };
const translate = (pack, language, title) => add(`${language}/${pack.id}.json`, { ...pack, id: `${pack.id}-${language}`, translationOf: pack.id, language, title });
add('percentages.json', percentages);
add('moon.json', moon);
cpSync('content/sample-sums.json', `${ROOT}/content/sample-sums.json`); // the engine names it, for development
translate(percentages, 'es', 'Porcentajes');
translate(percentages, 'hi', 'प्रतिशत');
translate(moon, 'es', 'La Luna');
const made = buildPacks(files, { release: true });
const england = { place: 'England', name: 'National curriculum', language: 'en', source: 'https://example.org/', checked: '2026-12-30', courses: [{ id: 'maths', name: 'Maths', packs: ['moon', 'percentages'], full: ['percentages'] }, { id: 'science', name: 'Science', packs: ['moon'] }] };
writeLibrary(made, `${ROOT}/public/packs`, buildCatalogue([{ name: 'england.json', text: JSON.stringify(england) }], made.index));

process.env.NODE_ENV = 'production';
await build({
  root: ROOT, configFile: 'vite.config.ts', logLevel: 'error',
  build: {
    outDir: OUT, emptyOutDir: true,
    rollupOptions: { // the normal app, plus the engine under a name this test can load
      input: { index: `${ROOT}/index.html`, engine: `${ROOT}/src/engine.ts` }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (f) => (f.name === 'engine' ? 'engine.js' : 'assets/[name]-[hash].js') },
    },
  },
});
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5193, strictPort: true } });
const browser = await chromium.launch(exe);

// Runs `step` on a new phone, before the app itself has opened. `locale` is the phone's own language.
const LISTS = `const mine = async () => (await e.listPacks()).map((p) => p.title).sort();
  const library = async () => (await e.getLibrary()).map((p) => (p.notTranslated ? p.title + ' (' + p.language + ' only)' : p.title));`;
// `starter` can hold up or break the request for a language: its words and its starter pack are one file.
async function phone(step, { locale = 'en-US', before, open = false, starter } = {}) {
  const context = await noTestPack(await browser.newContext({ locale, serviceWorkers: open ? 'allow' : 'block' })), page = await context.newPage();
  if (before) await page.addInitScript(before);
  if (starter) await page.route(/\/assets\/(es|it|hi)-[^/]*\.js$/, starter);
  await page.goto(open ? SITE : `${SITE}icon-192.png`);
  if (open) { await page.evaluate(() => navigator.serviceWorker.ready.then(() => {})); await page.reload(); await context.setOffline(true); await page.reload(); }
  const go = (what) => page.evaluate(`(async () => { const e = await import('/engine.js'); ${LISTS} return (${what})(e, mine, library); })()`).catch((e) => e.message.split('\n')[0]);
  let result;
  for (const one of [step].flat()) { result = await go(one); await page.reload(); } // reopened after each step
  await context.close();
  return result;
}
const EN = 'Working with percentages';

try {
  // The first visit
  let r = await phone(async (e, mine, library) => [e.getLanguage(), await mine(), await library()]);
  check(same(r, [null, [EN], [EN, 'The Moon']]), `before a choice, an English phone gets English: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine, library) => [e.getLanguage(), await mine(), await library()], { locale: 'es-MX' });
  check(same(r, [null, ['Porcentajes'], ['Porcentajes', 'La Luna']]), `and a Spanish phone gets Spanish: ${JSON.stringify(r)}`);
  r = await phone([async (e) => { await e.setLanguage('hi'); }, async (e, mine, library) => [e.getLanguage(), await mine(), await library()]]);
  check(same(r, ['hi', ['प्रतिशत'], ['प्रतिशत', 'The Moon (en only)']]), `a choice is remembered, and a pack with no version in it is offered in English and says so: ${JSON.stringify(r)}`);

  // Choosing after the app has already added the English starter pack
  r = await phone([async (e, mine) => { await mine(); await e.setLanguage('es'); }, async (e, mine) => { const [p] = await e.listPacks(); return [await mine(), p.id, p.label, (await e.openPack(p.id)).language, await e.getMeter()]; }]);
  check(same(r, [['Porcentajes'], 'percentages-es', 'Written and translated with AI. Not checked by a teacher or a native speaker yet.', 'es', { downloaded: 0, byCamera: 0, asFile: 0 }]), `the starter pack changes to the chosen language, with its label: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => { const seen = [await mine()]; for (const l of ['es', 'sw', 'hi', 'en']) { await e.setLanguage(l); seen.push((await mine()).join()); } return seen.flat(); });
  check(same(r, [EN, 'Porcentajes', EN, 'प्रतिशत', EN]), `it follows every change, and is English for a language with no version: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => { await mine(); await Promise.all(['es', 'en', 'hi', 'es', 'hi'].map((l) => e.setLanguage(l))); return [e.getLanguage(), await mine()]; });
  check(same(r, ['hi', ['प्रतिशत']]), `quick changes end with the last choice, and one pack: ${JSON.stringify(r)}`);

  const slowSpanish = async (route) => { const reply = await route.fetch(); if ((await reply.text()).includes('Porcentajes')) await new Promise((d) => setTimeout(d, 500)); await route.fulfill({ response: reply }); };
  r = await phone(async (e, mine) => { await mine(); await Promise.all([e.setLanguage('es'), e.setLanguage('hi')]); return [e.getLanguage(), await mine()]; }, { starter: slowSpanish });
  check(same(r, ['hi', ['प्रतिशत']]), `even when the first choice takes longer to open: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => [await mine(), await e.setLanguage('hi').then(() => 'no error', (x) => x.message), await mine()], { locale: 'es', starter: (route) => route.abort() });
  check(same(r, [[EN], 'no error', [EN]]), `if a translation cannot be opened, the English one is there: ${JSON.stringify(r)}`);

  // When it must leave things alone
  r = await phone(async (e, mine) => { await e.deletePack('percentages'); await e.setLanguage('es'); return mine(); });
  check(same(r, []), `a deleted starter pack does not come back in another language: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => {
    const round = await e.startRound('percentages', 'all'), { questions } = await e.openPack('percentages');
    await e.answer(round, (questions.find((q) => q.prompt === round.question.prompt).answer + 1) % 2);
    await e.setLanguage('es');
    return [await mine(), (await e.listPacks())[0].id];
  });
  check(same(r, [[EN], 'percentages']), `one with a missed question stays, so the question is not lost: ${JSON.stringify(r)}`);
  // Halfway through, with every answer right so far. Nothing has been saved about it yet.
  const right = `async (e, round) => { const { questions } = await e.openPack(round.packId); return e.answer(round, questions.find((q) => q.prompt === round.question.prompt).answer); }`;
  r = await phone(`async (e, mine) => {
    const right = ${right}; let round = await e.startRound('percentages', 'all');
    round = (await right(e, round)).next; round = (await right(e, round)).next;
    await e.setLanguage('es');
    let last; while (round) { last = await right(e, round); round = last.next; }
    return [last.rightFirstTry, last.notSaved ?? null, await mine()];
  }`);
  check(same(r, [9, null, [EN]]), `changing language halfway through a quiz loses nothing, and the quiz can be finished: ${JSON.stringify(r)}`);
  r = await phone([async (e) => { await e.openPack('percentages'); }, async (e, mine) => { await e.setLanguage('es'); return mine(); }]);
  check(same(r, [EN]), `a starter pack they have opened stays, after closing the app too: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => { const [first] = await e.getLibrary(); await mine(); await e.downloadPack(first); await e.setLanguage('es'); return mine(); });
  check(same(r, [EN]), `one the student downloaded stays: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => {
    await mine();
    const spanish = await (await fetch('/packs/percentages-es.studypack')).arrayBuffer(); // as if from a friend
    await e.savePack(new Uint8Array(spanish), 'camera'); await e.setLanguage('es');
    return mine();
  });
  check(same(r, ['Porcentajes', EN]), `with both versions on the phone already, both stay: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine) => {
    await mine();
    const real = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...a) { const x = real.apply(this, a); this.transaction.abort(); return x; };
    const said = await e.setLanguage('es').then(() => 'no error', (x) => x.message);
    IDBObjectStore.prototype.add = real;
    return [said, e.getLanguage(), await mine()];
  });
  check(same(r, ['no error', 'es', [EN]]), `on a full phone the choice counts and the English one stays: ${JSON.stringify(r)}`);

  // Two versions on one phone
  r = await phone(async (e, mine, library) => {
    const get = async (title) => e.downloadPack((await e.getLibrary()).find((p) => p.title === title));
    await get('The Moon'); await e.setLanguage('es'); await get('La Luna');
    return [await mine(), (await e.listPacks()).map((p) => p.sameIdAsAnother), await library()];
  });
  check(same(r, [['La Luna', 'Porcentajes', 'The Moon'], [false, false, false], ['Porcentajes', 'La Luna']]), `two versions of a pack stay side by side: ${JSON.stringify(r)}`);
  r = await phone(async (e) => { await e.setLanguage('hi'); return (await e.getCurricula())[0].courses[0].packs.map((p) => [p.id, p.notTranslated ?? false]); });
  check(same(r, [['moon', true], ['percentages-hi', false]]), `a course lists each pack once, in the language if it can: ${JSON.stringify(r)}`);

  // "Covers this topic" must follow the pack into another language, where its id is different.
  r = await phone(async (e) => {
    const covers = async (code) => { await e.setLanguage(code); return (await e.getCurricula())[0].courses.map((c) => c.packs.map((p) => [p.id, c.full.includes(p.id)])); };
    return [await covers('en'), await covers('es')];
  });
  check(same(r, [[[['moon', false], ['percentages', true]], [['moon', false]]], [[['moon-es', false], ['percentages-es', true]], [['moon-es', false]]]]), `a pack that covers its whole topic says so in every language, and the others never do: ${JSON.stringify(r)}`);

  // From a phone in Hindi to a phone in English, through the same codes the camera reads
  r = await phone(async (e, mine) => {
    await e.setLanguage('hi');
    const { bytes, fileName } = await e.getPackFile('percentages-hi'), sent = await e.makeFrames(bytes, 300), got = new e.Receiver();
    for (const code of [sent.header, ...sent.chunks]) got.add(code);
    return { fileName, bytes: [...await got.file()] };
  });
  const hindi = r.bytes, name = r.fileName;
  r = await phone(`async (e, mine) => {
    await mine(); const saved = await e.savePack(new Uint8Array(${JSON.stringify(hindi)}), 'camera');
    const opened = await e.openPack(saved.id), round = await e.startRound(saved.id, 'all');
    return [await mine(), opened.language, saved.label, round.total, (await e.getLibrary())[0].id];
  }`);
  check(name === 'percentages-hi.studypack' && same(r, [[EN, 'प्रतिशत'], 'hi', 'Written and translated with AI. Not checked by a teacher or a native speaker yet.', 9, 'percentages']), `a Hindi pack passed to an English phone arrives in Hindi, beside the English one: ${name}, ${JSON.stringify(r)}`);

  // No internet, and a browser that blocks storage
  r = await phone(async (e, mine, library) => { const was = await mine(); await e.setLanguage('es'); return [was, await mine(), await library(), (await e.getCurricula())[0].courses[0].packs.map((p) => p.title)]; }, { open: true });
  check(same(r, [[EN], ['Porcentajes'], ['Porcentajes', 'La Luna'], ['La Luna', 'Porcentajes']]), `all of it works offline: ${JSON.stringify(r)}`);
  r = await phone(async (e, mine, library) => { await e.setLanguage('es'); return [e.getLanguage(), await library()]; }, { before: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); } });
  check(same(r, ['es', ['Porcentajes', 'La Luna']]), `with storage blocked, the choice lasts until the app closes: ${JSON.stringify(r)}`);
  r = await phone((e) => e.setLanguage('Spanish!').then(() => 'no error', (x) => x.message));
  check(r === 'Choose a language.', `something that is not a language is refused: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
