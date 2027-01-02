// Checks the pack library in a real browser, using the built app and its offline copy.
// The packs are made here, and the server can be told to answer badly.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildCatalogue } from '../../scripts/build-catalogue.ts';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { noTestPack } from './no-test-pack.mjs';
import { encodePack } from '../../src/packs/pack.ts';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const count = (r) => (Array.isArray(r) ? `${r.length} packs` : r);
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5196/', FOLDER = 'node_modules/.library-test', PUBLIC = `${FOLDER}/public`, OUT = `${FOLDER}/site`;

const NO_INTERNET = 'You need internet to download this pack.';
const CHANGED = 'This pack has changed. Update the app, then try again.';
const FAILED = 'This pack could not be downloaded. Try again later.';
const NO_LIST = 'The pack list is not on this phone yet. Connect to the internet, then try again.';

// One good pack, and one for each way a download can go wrong.
const q = (prompt, reviewed) => ({ prompt, choices: ['a', 'b'], answer: 0, explanation: 'x', reviewed });
const source = (id) => ({ name: `${id}.json`, text: JSON.stringify({ formatVersion: 2, id, title: `Title of ${id}`, language: 'en', subject: 'Maths', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'B' }], questions: [q('Checked', true), q('Not checked', false)], sources: [] }) });
const made = buildPacks(['good', 'changed', 'missing', 'broken', 'cut', 'endless', 'cached', 'newer'].map(source).concat({ name: 'percentages.json', text: readFileSync('content/percentages.json', 'utf8') }), { release: true });
// Two curricula that share a pack.
const curriculum = (place, name, courses, more) => ({ name: `${place.toLowerCase()}.json`, text: JSON.stringify({ place, name, language: 'en', source: 'https://example.org/', checked: '2026-12-30', courses, ...more }) });
const catalogue = buildCatalogue([
  curriculum('Spain', 'Matemáticas', [{ id: 'one', name: 'Primero', packs: ['cached', 'good'] }], { language: 'es' }),
  curriculum('India', 'Maths', [{ id: 'nine', name: 'Class 9', packs: ['good'] }, { id: 'ten', name: 'Class 10', packs: ['broken'] }], { notice: 'A sentence the owner asks for.' }),
], made.index);
const bytesOf = (id) => Buffer.from(made.packs.find((p) => p.id === id).bytes);

let endless = { sent: 0, stopped: false }, cachedAsked = 0;
const bad = {
  // Same size and still a working pack: byte 4 is only a date. Nothing but the fingerprint can tell.
  changed: (res) => { const b = bytesOf('changed'); b[4] ^= 1; res.end(b); },
  missing: (res) => { res.statusCode = 404; res.end('Not found'); },
  broken: (res) => { res.statusCode = 503; res.end('Busy'); },
  cut: (res) => { const b = bytesOf('cut'); res.setHeader('Content-Length', b.length); res.write(b.subarray(0, 50)); setTimeout(() => res.destroy(), 50); },
  endless: (res) => {
    const timer = setInterval(() => { res.write(Buffer.alloc(1000)); endless.sent += 1000; }, 5);
    res.on('close', () => { clearInterval(timer); endless.stopped = true; });
  },
  // The browser may keep the first answer for ten minutes. GitHub Pages sends this same header.
  cached: (res) => { res.setHeader('Cache-Control', 'max-age=600'); res.end(bytesOf(cachedAsked++ ? 'cached' : 'good')); },
};
const badServer = {
  name: 'bad-server',
  configurePreviewServer: (s) => void s.middlewares.use((req, res, next) => {
    const reply = bad[/^\/packs\/(\w+)\.studypack/.exec(req.url)?.[1]];
    if (reply) reply(res); else next();
  }),
};

rmSync(FOLDER, { recursive: true, force: true });
cpSync('public', PUBLIC, { recursive: true });
writeLibrary(made, `${PUBLIC}/packs`, catalogue);
process.env.NODE_ENV = 'production';
await build({
  publicDir: PUBLIC, logLevel: 'error',
  build: {
    outDir: OUT, emptyOutDir: true,
    rollupOptions: { // the normal app, plus the engine under a name this test can load
      input: { index: 'index.html', engine: 'src/engine.ts' }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (f) => (f.name === 'engine' ? 'engine.js' : 'assets/[name]-[hash].js') },
    },
  },
});
const server = await preview({ configFile: false, logLevel: 'error', plugins: [badServer], build: { outDir: OUT }, preview: { port: 5196, strictPort: true } });
const browser = await chromium.launch(exe);

// A phone that has opened the app once, so its offline copy is ready.
async function phone(options) {
  const context = await noTestPack(await browser.newContext(options)), page = await context.newPage();
  await page.goto(SITE);
  if (options?.serviceWorkers !== 'block') { await page.evaluate(() => navigator.serviceWorker.ready.then(() => {})); await page.reload(); }
  return { context, page };
}
const list = (page) => page.evaluate(async () => (await import('/engine.js')).getLibrary().catch((e) => e.message));
const curricula = (page) => page.evaluate(async () => (await import('/engine.js')).getCurricula().catch((e) => e.message));
const meter = (page) => page.evaluate(async () => (await import('/engine.js')).getMeter().catch((e) => e.message));
// Downloads one pack. Returns the packs now saved, besides the one that comes with the app, or the message a student would see.
const download = (page, id) => page.evaluate(async ([id, entries]) => {
  const e = await import('/engine.js');
  const slow = new Promise((_, fail) => setTimeout(() => fail(new Error('gave no answer in 5 seconds')), 5000));
  const result = await Promise.race([e.downloadPack(entries.find((x) => x.id === id)), slow]).then((row) => row.id, (x) => x.message);
  return { result, saved: (await e.listPacks()).map((p) => p.id).filter((x) => x !== 'percentages') };
}, [id, made.index]);

try {
  const { context, page } = await phone();
  const listed = made.index.map((p) => ({ ...p, subjectId: p.subject })); // the app adds this. None of these packs is a translation, so it is the subject itself
  let r = await list(page);
  check(same(r, listed), `the list shows every pack, with sizes: ${count(r)}`);
  const saved = readFileSync(`${OUT}/sw.js`, 'utf8');
  check(saved.includes('packs/index.json') && saved.includes('packs/curricula.json') && !saved.includes('.studypack'), 'the first visit saves both lists but not the packs, which would use data');
  const left = readdirSync(`${OUT}/assets`).filter((file) => !saved.includes(file));
  check(!left.length, `the first visit saves every picture, style and script for offline use${left.length ? `, but not ${left.join(', ')}` : ''}`);

  await context.setOffline(true);
  await page.reload();
  r = await list(page);
  check(same(r, listed), `the list opens offline: ${count(r)}`);
  r = await curricula(page);
  const entry = (id) => listed.find((p) => p.id === id);
  check(same(r.map?.((c) => [c.place, c.name, c.language, c.notice, c.courses.map((x) => [x.name, x.packs.map((p) => p.title)])]) ?? r, [
    ['India', 'Maths', 'en', 'A sentence the owner asks for.', [['Class 9', ['Title of good']], ['Class 10', ['Title of broken']]]],
    ['Spain', 'Matemáticas', 'es', null, [['Primero', ['Title of cached', 'Title of good']]]],
  ]), `so do the curricula, with their courses and packs: ${JSON.stringify(r).slice(0, 200)}`);
  check(same(r[0]?.courses?.[0]?.packs[0], entry('good')), 'a pack in a course is the same as in the list, so it can be downloaded from there');
  r = await download(page, 'good');
  check(same(r, { result: NO_INTERNET, saved: [] }), `downloading offline says why it cannot: ${JSON.stringify(r)}`);

  await context.setOffline(false);
  r = await download(page, 'good');
  check(same(r, { result: 'good', saved: ['good'] }), `a downloaded pack is saved: ${JSON.stringify(r)}`);
  r = await download(page, 'good');
  check(same(r, { result: 'good', saved: ['good'] }), `downloading it twice keeps it once: ${JSON.stringify(r)}`);
  await context.setOffline(true);
  await page.reload();
  r = await page.evaluate(async () => { const p = await (await import('/engine.js')).openPack('good'); return [p.title, p.questions.map((x) => x.prompt)]; }).catch((e) => e.message);
  check(same(r, ['Title of good', ['Checked', 'Not checked']]), `it opens offline, with every question: ${JSON.stringify(r)}`);
  r = await meter(page);
  check(same(r, { downloaded: 2 * entry('good').size, byCamera: 0, asFile: 0 }), `the meter counts both downloads, because both used data: ${JSON.stringify(r)}`);
  await context.setOffline(false);
  r = [(await download(page, 'percentages')).result, await page.evaluate(async () => (await (await import('/engine.js')).listPacks()).map((p) => p.id))];
  check(same(r, ['percentages', ['percentages', 'good']]), `downloading the pack that came with the app keeps one copy: ${JSON.stringify(r)}`);
  await context.close();

  // A stranger's pack that says it is ours: the same id, edition, questions and size. Only its words are different.
  const real = JSON.parse(source('good').text), forge = (body) => encodePack({ ...real, title: 'Title of goad', lesson: [{ heading: 'H', body }] });
  const fake = [...'ABCDEFGHIJ'].flatMap((x) => [x, `${x}!`, `${x}B`, `${x}BC`]).map(forge).find((b) => b.length === entry('good').size);
  for (const [first, name] of [['fake', 'a pack that only claims to be ours is not taken for it, and the real one can still be downloaded'], ['ours', 'and the same when ours was here first']]) {
    const phoneB = await phone();
    r = await phoneB.page.evaluate(async ([first, fake, entry]) => {
      const e = await import('/engine.js'), steps = [() => e.savePack(new Uint8Array(fake), 'file'), () => e.downloadPack(entry)], seen = [];
      for (const step of first === 'fake' ? steps : steps.reverse()) {
        await step();
        // What a screen does to know if a pack in the library is on this phone.
        const here = (await e.listPacks()).filter((p) => p.sha256 === entry.sha256);
        seen.push(await Promise.all(here.map(async (p) => (await e.openPack(p.id)).title)));
      }
      return { seen, all: (await e.listPacks()).filter((p) => p.id !== 'percentages').map((p) => [p.title, p.edition, p.questions, p.size]).sort() };
    }, [first, [...fake], entry('good')]);
    const twin = [1, 2, entry('good').size];
    check(same(r, { seen: first === 'fake' ? [[], ['Title of good']] : [['Title of good'], ['Title of good']], all: [['Title of goad', ...twin], ['Title of good', ...twin]] }), `${name}: ${JSON.stringify(r)}`);
    await phoneB.context.close();
  }

  const other = await phone();
  for (const [id, want, name] of [
    // There is no newer version of the app here, so telling them to update would leave them stuck.
    ['changed', FAILED, 'a file that does not match the list is refused'],
    ['missing', FAILED, 'so is one that is gone'],
    ['broken', FAILED, 'a server problem does not blame the app or the internet'],
    ['cut', NO_INTERNET, 'losing the connection halfway saves nothing'],
    ['endless', FAILED, 'a reply that is too big is refused'],
  ]) {
    r = await download(other.page, id);
    check(same(r, { result: want, saved: [] }), `${name}: ${JSON.stringify(r)}`);
  }
  r = await meter(other.page);
  check(same(r, { downloaded: 0, byCamera: 0, asFile: 0 }), `the meter ignores downloads that failed: ${JSON.stringify(r)}`);
  for (let i = 0; i < 40 && !endless.stopped; i++) await new Promise((d) => setTimeout(d, 50));
  check(endless.stopped && endless.sent > 0, `and the download stops early, after ${endless.sent} bytes`);
  r = [(await download(other.page, 'cached')).result, (await download(other.page, 'cached')).result];
  check(same(r, [FAILED, 'cached']), `an old copy kept by the browser is not used again: ${JSON.stringify(r)}`);
  // We publish a new edition of a pack, and a new list, while this app is open.
  const [next] = buildPacks([{ ...source('newer'), text: source('newer').text.replace('"edition":1', '"edition":2') }], { release: true }).packs;
  writeFileSync(`${OUT}/packs/newer.studypack`, next.bytes);
  const entries = made.index.map((e) => (e.id === 'newer' ? { ...e, edition: 2, size: next.bytes.length, sha256: createHash('sha256').update(next.bytes).digest('hex') } : e));
  writeFileSync(`${OUT}/packs/index.json`, JSON.stringify(entries));
  const sw = readFileSync(`${OUT}/sw.js`, 'utf8'), swNext = sw.replace(/(url:"packs\/index\.json",revision:")\w+|(revision:")\w+(",url:"packs\/index\.json")/, (_, a, b, c) => (a ? `${a}new` : `${b}new${c}`));
  check(sw !== swNext, 'the test could publish a new version');
  writeFileSync(`${OUT}/sw.js`, swNext);
  const newest = () => other.page.evaluate(async () => { const e = await import('/engine.js'); return e.downloadPack((await e.getLibrary()).find((x) => x.id === 'newer')).then((p) => [p.id, p.edition], (x) => x.message); });
  await other.page.evaluate(() => { const real = ServiceWorkerRegistration.prototype.update; window.looked = 0; ServiceWorkerRegistration.prototype.update = function () { window.looked++; return real.call(this); }; });
  r = [await newest(), await other.page.evaluate(() => window.looked)];
  check(same(r, [CHANGED, 1]), `a pack with a newer edition makes the app look for a new version, and says to update: ${JSON.stringify(r)}`);
  const button = other.page.getByRole('button', { name: 'Update now' });
  const offered = await button.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  check(offered, 'and the app offers the new version');
  if (offered) {
    await Promise.all([other.page.waitForEvent('load'), button.click()]);
    r = await newest();
    check(same(r, ['newer', 2]), `after that, the pack downloads: ${JSON.stringify(r)}`);
    // Edition 1 was ours too. A stranger can write any edition on a pack, so theirs makes nothing older.
    const forged = (edition) => [...encodePack({ ...JSON.parse(source('newer').text), title: 'Not ours', edition })];
    const files = { old: [...bytesOf('newer')], 'stranger 2': forged(2), 'stranger 3': forged(3) };
    const older = (steps) => other.page.evaluate(async ([steps, files]) => {
      const e = await import('/engine.js');
      for (const p of await e.listPacks()) if (p.id.startsWith('newer')) await e.deletePack(p.id);
      for (const step of steps) await (step === 'ours' ? e.downloadPack((await e.getLibrary()).find((x) => x.id === 'newer')) : e.savePack(new Uint8Array(files[step]), 'camera'));
      return (await e.listPacks()).filter((p) => p.id.startsWith('newer')).map((p) => [p.edition, p.olderVersion]).sort();
    }, [steps, files]).catch((e) => e.message);
    for (const [steps, want, name] of [
      [['old', 'ours'], [[1, true], [2, false]], 'when the new edition arrives, the one from before is the older version'],
      [['ours', 'old'], [[1, true], [2, false]], 'and the same when they arrive the other way round'],
      [['old'], [[1, false]], 'on its own, an old edition is not called older, because there is nothing newer to open'],
      [['old', 'stranger 3'], [[1, false], [3, false]], 'a higher number on a stranger’s pack does not make ours the older version'],
      [['ours', 'stranger 3'], [[2, false], [3, false]], 'nor the newest one from our library'],
      [['ours', 'stranger 2'], [[2, false], [2, false]], 'and a stranger’s pack with the same number is not called older either'],
    ]) { r = await older(steps); check(same(r, want), `${name}: ${JSON.stringify(r)}`); }
    await older(['old', 'ours']); await other.context.setOffline(true); await other.page.reload();
    r = await other.page.evaluate(async () => (await (await import('/engine.js')).listPacks()).filter((p) => p.olderVersion).map((p) => p.edition));
    check(same(r, [1]), `it is known offline too: ${JSON.stringify(r)}`);
  }
  await other.context.close();

  const fresh = await phone({ serviceWorkers: 'block' });
  await fresh.page.route('**/packs/curricula.json', (route) => route.abort());
  r = [count(await list(fresh.page)), await curricula(fresh.page)];
  check(same(r, [`${made.index.length} packs`, NO_LIST]), `if only the curricula are missing, it says so and does not look empty: ${JSON.stringify(r)}`);
  await fresh.page.unroute('**/packs/curricula.json');
  await fresh.page.evaluate(() => import('/engine.js').then(() => {}));
  await fresh.context.setOffline(true);
  r = await fresh.page.evaluate(async ([a, b]) => { const e = await import('/engine.js'); await e.savePack(new Uint8Array(a)); await e.savePack(new Uint8Array(b)); return (await e.listPacks()).filter((p) => p.id.startsWith('newer')).map((p) => p.olderVersion); }, [[...bytesOf('newer')], [...next.bytes]]).catch((e) => e.message);
  check(same(r, [false, false]), `without the list, no pack is called older, and the packs still open: ${JSON.stringify(r)}`);
  r = await list(fresh.page);
  check(r === NO_LIST, `with no saved list and no internet, it says what to do: ${JSON.stringify(r)}`);
  r = await curricula(fresh.page);
  check(r === NO_LIST, `and the same for the curricula: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
