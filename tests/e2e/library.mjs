// Checks the pack library in a real browser, using the built app and its offline copy.
// The packs are made here, and the server can be told to answer badly.
import { chromium } from 'playwright';
import { cpSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { noTestPack } from './no-test-pack.mjs';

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
const source = (id) => ({ name: `${id}.json`, text: JSON.stringify({ formatVersion: 2, id, title: `Title of ${id}`, language: 'es', subject: 'Maths', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'B' }], questions: [q('Checked', true), q('Not checked', false)], sources: [] }) });
const made = buildPacks(['good', 'changed', 'missing', 'broken', 'cut', 'endless', 'cached'].map(source), { release: true });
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
writeLibrary(made, `${PUBLIC}/packs`);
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
const meter = (page) => page.evaluate(async () => (await import('/engine.js')).getMeter().catch((e) => e.message));
// Downloads one pack. Returns what was saved, or the message a student would see.
const download = (page, id) => page.evaluate(async ([id, entries]) => {
  const e = await import('/engine.js');
  const slow = new Promise((_, fail) => setTimeout(() => fail(new Error('gave no answer in 5 seconds')), 5000));
  const result = await Promise.race([e.downloadPack(entries.find((x) => x.id === id)), slow]).then((row) => row.id, (x) => x.message);
  return { result, saved: (await e.listPacks()).map((p) => p.id) };
}, [id, made.index]);

try {
  const { context, page } = await phone();
  let r = await list(page);
  check(same(r, made.index), `the list shows every pack, with sizes: ${count(r)}`);
  const saved = readFileSync(`${OUT}/sw.js`, 'utf8');
  check(saved.includes('packs/index.json') && !saved.includes('.studypack'), 'the first visit saves the list but not the packs, which would use data');
  const left = readdirSync(`${OUT}/assets`).filter((file) => !saved.includes(file));
  check(!left.length, `the first visit saves every picture, style and script for offline use${left.length ? `, but not ${left.join(', ')}` : ''}`);

  await context.setOffline(true);
  await page.reload();
  r = await list(page);
  check(same(r, made.index), `the list opens offline: ${count(r)}`);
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
  check(same(r, ['Title of good', ['Checked']]), `it opens offline, with only checked questions: ${JSON.stringify(r)}`);
  r = await meter(page);
  check(same(r, { downloaded: made.index.find((p) => p.id === 'good').size, byCamera: 0, asFile: 0 }), `the meter counts a download once: ${JSON.stringify(r)}`);
  await context.close();

  const other = await phone();
  for (const [id, want, name] of [
    ['changed', CHANGED, 'a file that does not match the list is refused'],
    ['missing', CHANGED, 'a file that is gone says to update'],
    ['broken', FAILED, 'a server problem does not blame the app or the internet'],
    ['cut', NO_INTERNET, 'losing the connection halfway saves nothing'],
    ['endless', CHANGED, 'a reply that is too big is refused'],
  ]) {
    r = await download(other.page, id);
    check(same(r, { result: want, saved: [] }), `${name}: ${JSON.stringify(r)}`);
  }
  r = await meter(other.page);
  check(same(r, { downloaded: 0, byCamera: 0, asFile: 0 }), `the meter ignores downloads that failed: ${JSON.stringify(r)}`);
  for (let i = 0; i < 40 && !endless.stopped; i++) await new Promise((d) => setTimeout(d, 50));
  check(endless.stopped && endless.sent > 0, `and the download stops early, after ${endless.sent} bytes`);
  r = [(await download(other.page, 'cached')).result, (await download(other.page, 'cached')).result];
  check(same(r, [CHANGED, 'cached']), `an old copy kept by the browser is not used again: ${JSON.stringify(r)}`);
  await other.context.close();

  const fresh = await phone({ serviceWorkers: 'block' });
  await fresh.page.evaluate(() => import('/engine.js').then(() => {}));
  await fresh.context.setOffline(true);
  r = await list(fresh.page);
  check(r === NO_LIST, `with no saved list and no internet, it says what to do: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
