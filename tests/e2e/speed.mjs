// How fast the built app is on a SIMULATED cheap phone: Chrome on this computer, 320 px wide, with the processor slowed
// 6 times and a link like slow 3G. It is not a real phone, so use it to compare one version with another.
//   node tests/e2e/speed.mjs            all of it. PART=first, taps, show or read does one part. RUNS=5, DIST=dist
// Each number is the middle one of the runs, with the lowest and the highest behind it.
//
// The link is made in the server below, because Chrome's own setting does not slow what the service worker saves:
// 400 kilobits a second for everything together, 400 ms before each answer, and 1200 ms more to reach the site at first.
//
// Tried on December 30, 2026 and left out, so nobody has to try them again:
//   "sideEffects" in package.json, so that the build could move more of src/engine.ts to the second file: not one byte moved.
// Tried and no faster, but on for another reason: inlineWorkboxRuntime ("Works offline" after 21.05 s instead of 21.08 s). It
//   keeps the app safe when the internet stops in the middle of saving: see vite.config.ts.
// Not tried: a service worker of our own that saves several files at once. At most 2.5 s of 20 would go, and it would replace
//   the best tested part of "Works offline".
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const { PART, RUNS = 5, DIST = 'dist', PORT = 5178, CHROME_PATH } = process.env, SITE = `http://localhost:${PORT}/`, SLOWER = 6;
const exe = CHROME_PATH ? { executablePath: CHROME_PATH } : {}, wait = (ms) => new Promise((done) => setTimeout(done, ms));
const phone = { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

// ---- A website at the end of a slow link ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png' };
const link = { slow: false, met: false, bytes: 0, files: [], sending: [] }, ready = new Map();
let last = performance.now(), room = 0;
setInterval(() => { // everything that is being sent gets an equal share
  const now = performance.now(); room = Math.min(room + (now - last) * 50, 3000); last = now; // 50 bytes a ms is 400 kilobits a second
  while (link.sending.length && (room > 0 || !link.slow)) {
    const one = link.sending.shift(), part = one.body.subarray(one.at, one.at + (link.slow ? 1400 : 1e9));
    one.at += part.length; room -= part.length; link.bytes += part.length; one.reply.write(part);
    if (one.at < one.body.length) link.sending.push(one); else one.reply.end();
  }
}, 5);
const server = createServer(async (ask, reply) => {
  const name = decodeURIComponent(new URL(ask.url, SITE).pathname).replace(/\/$/, '/index.html');
  if (!ready.has(name)) try {
    const raw = readFileSync(join(DIST, name)), small = /\.(html|js|css|json|webmanifest)$/.test(name);
    ready.set(name, { body: small ? gzipSync(raw, { level: 9 }) : raw, small });
  } catch { ready.set(name, null); }
  const file = ready.get(name);
  if (link.slow) { const extra = link.met ? 0 : 1200; link.met = true; await wait(400 + extra); }
  if (!file) { reply.writeHead(404).end(); return; }
  link.files.push([name, file.body.length]);
  reply.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'content-length': file.body.length, 'cache-control': 'max-age=600', ...(file.small && { 'content-encoding': 'gzip' }) });
  link.sending.push({ reply, body: file.body, at: 0 });
}).listen(PORT);

// ---- Watching from inside the page ----
const watch = () => {
  const marks = window.marks = {}, moved = window.moved = [];
  new PerformanceObserver((list) => { for (const e of list.getEntries()) moved.push({ at: e.startTime, by: e.value, what: e.sources.map((s) => (s.node?.nodeType === 1 ? s.node : s.node?.parentElement)).filter(Boolean).map((el) => `${el.localName}${el.className?.trim ? `.${el.className.trim().replace(/\s+/g, '.')}` : ''}`) }); }).observe({ type: 'layout-shift', buffered: true });
  addEventListener('click', (e) => { window.tapped = e.timeStamp; }, true);
  // When it is really on the screen: after the frame that draws it, once the page can do something else again.
  window.until = (name, test) => { const look = () => { if (!test()) requestAnimationFrame(look); else { const c = new MessageChannel(); c.port1.onmessage = () => { marks[name] = performance.now(); }; requestAnimationFrame(() => c.port2.postMessage(0)); } }; requestAnimationFrame(look); };
  const has = (q) => () => !!document.querySelector(q);
  window.until('tap', has('.home:not(.waiting) .hero .main:enabled')); // the student's packs are there, so the button works
  window.until('words', has('.home h1'));
  window.until('offline', has('.state.ready'));
};
const middle = (all) => { const s = [...all].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const table = {}, add = (name, value, unit = 'ms') => (table[name] ??= { unit, all: [] }).all.push(value);
const DIGITS = { ms: 0, KB: 0, '%': 0, moved: 3, 'a second': 1 }; // moved is Chrome's own score for things that jump: under 0.1 is good
function show(title) {
  console.log(`\n${title}`);
  for (const [name, { unit, all }] of Object.entries(table)) { const n = (x) => x.toFixed(DIGITS[unit]); console.log(`  ${name}: ${n(middle(all))} ${unit} (${n(Math.min(...all))} to ${n(Math.max(...all))})`); delete table[name]; }
}
async function open(browser, options = {}) {
  const context = await browser.newContext({ ...phone, locale: 'en-GB', ...options }), page = await context.newPage(), dev = await context.newCDPSession(page);
  page.setDefaultTimeout(90_000); await page.addInitScript(watch); await dev.send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
  return { context, page, dev };
}
const mark = (page, name) => page.waitForFunction((n) => window.marks[n], name).then((m) => m.jsonValue());
const shifts = (page, from = 0) => page.evaluate((from) => window.moved.filter((m) => m.at >= from), from);
const total = (list) => list.reduce((n, m) => n + m.by, 0);

// ---- The first visit, and later ones with no internet ----
async function first(browser) {
  for (const locale of ['en-GB', 'hi-IN']) {
    const why = new Map(); let files;
    for (let i = 0; i < RUNS; i++) {
      Object.assign(link, { slow: true, met: false, bytes: 0, files: [] });
      const { context, page } = await open(browser, { locale });
      await page.goto(SITE, { waitUntil: 'commit' });
      add('"Start a quiz" works', await mark(page, 'tap')); const early = link.bytes;
      add('"Works offline" shows', await mark(page, 'offline'));
      add('something shows', await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime)); add('the home screen shows', await mark(page, 'words'));
      await page.waitForTimeout(500); add('sent before "Start a quiz" works', early / 1000, 'KB'); add('sent in all', link.bytes / 1000, 'KB'); files = link.files;
      const moved = await shifts(page); add('jumps after it is drawn', total(moved), 'moved'); for (const m of moved) if (m.by > .001) for (const w of m.what) why.set(w, (why.get(w) ?? 0) + m.by / RUNS);
      await context.setOffline(true); link.slow = false;
      const later = await context.newPage(), dev = await context.newCDPSession(later); await later.addInitScript(watch); await dev.send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
      await later.goto(SITE, { waitUntil: 'commit' }); add('later, offline: "Start a quiz" works', await mark(later, 'tap'));
      add('later, offline: something shows', await later.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime));
      add('later, offline: jumps', total(await shifts(later)), 'moved');
      await context.close();
    }
    show(`First visit, ${locale}`);
    if (process.env.WHY) console.log('  moved:', [...why].map(([w, n]) => `${w} ${n.toFixed(3)}`).join(', '), '\n  files:', files.map(([n, b]) => `${n} ${(b / 1000).toFixed(1)}`).join(', '));
  }
}

// ---- After a tap, on a phone that has the longest lesson ----
const LONG = 'forces-and-motion';
async function withLesson(browser, options) {
  link.slow = false; const it = await open(browser, options), { page, context } = it; await it.dev.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.goto(SITE); await mark(page, 'offline'); await page.locator('[lang=en].on, .ask button').first().waitFor().catch(() => {});
  if (await page.locator('.ask button').count()) await page.locator('.ask button').first().click();
  await page.locator('input[type=file]').count(); await page.locator('.hero button').last().click();
  await page.locator('input[type=file]').setInputFiles(join(DIST, `packs/${LONG}.studypack`)); await page.locator('.home:not(.waiting) li').first().waitFor();
  await context.setOffline(true); await page.reload(); await mark(page, 'tap'); await it.dev.send('Emulation.setCPUThrottlingRate', { rate: SLOWER }); await page.waitForTimeout(800);
  return it;
}
async function taps(browser) {
  const why = new Map();
  for (let i = 0; i < RUNS; i++) {
    const { context, page } = await withLesson(browser);
    const tap = async (name, button, then) => {
      await page.evaluate(([name, then]) => window.until(name, () => !!document.querySelector(then)), [name, then]);
      await page.locator(button).first().tap(); const drawn = await mark(page, name), tapped = await page.evaluate(() => window.tapped);
      await page.waitForTimeout(1000); const moved = await shifts(page, drawn);
      add(name, drawn - tapped); add(`${name}, then jumps`, total(moved), 'moved'); for (const m of moved) for (const w of m.what) why.set(`${name}: ${w}`, (why.get(`${name}: ${w}`) ?? 0) + m.by / RUNS);
    };
    const back = async () => { await page.locator('header .back').tap(); await page.locator('.home:not(.waiting) li').first().waitFor(); await page.waitForTimeout(700); };
    await tap('the library opens', '.home nav button', 'main > section:not(.home) li button'); await back();
    await tap('the longest lesson opens', '.home li:has-text("Forces") .open', 'article h2');
    await tap('its quiz opens', 'main > button.main', '.choice'); await tap('an answer is marked', '.choice', '.feedback'); await tap('the next question', '.feedback + .main', '.choice[aria-disabled=false]');
    await page.locator('.back-to-lesson').tap(); await page.locator('article h2').first().waitFor(); await page.waitForTimeout(700);
    await tap('Recall opens', 'main > .pair button:first-child', '#question'); await page.locator('.back-to-lesson').tap(); await page.locator('article h2').first().waitFor(); await page.waitForTimeout(700);
    await tap('the game opens', 'main > .pair button:last-child', '.result .main'); await tap('the game starts', '.result .main', '.choice'); await back();
    await tap('Share opens', '.home li:has-text("Forces") button[aria-label^=Share]', '.steps ~ .main:enabled');
    await context.close();
  }
  show('After a tap, offline, until the new screen is drawn');
  if (process.env.WHY) console.log('  moved:', [...why].map(([w, n]) => `${w} ${n.toFixed(4)}`).join(', '));
}

// ---- Showing the codes ----
async function sending(browser, options) {
  const it = await withLesson(browser, options), { page } = it;
  await page.evaluate(() => { window.codes = []; const draw = CanvasRenderingContext2D.prototype.putImageData; CanvasRenderingContext2D.prototype.putImageData = function (...all) { window.codes.push(performance.now()); return draw.apply(this, all); }; });
  await page.locator('.home li:has-text("Forces") button[aria-label^=Share]').tap(); await page.locator('.steps ~ .main:enabled').waitFor(); await page.waitForTimeout(500);
  return it;
}
async function showing(browser) {
  for (let i = 0; i < RUNS; i++) {
    const { context, page, dev } = await sending(browser); await dev.send('Performance.enable');
    for (const speed of ['Normal', 'Slow']) {
      await page.getByLabel(speed).check(); await page.waitForTimeout(500); await page.locator('section > .main').tap(); await page.waitForTimeout(1000);
      const busy = async () => (await dev.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value, before = await busy(), n = await page.evaluate(() => window.codes.length), at = Date.now();
      await page.waitForTimeout(8000); const s = (Date.now() - at) / 1000;
      add(`${speed}: codes shown`, (await page.evaluate(() => window.codes.length) - n) / s, 'a second'); add(`${speed}: processor busy`, 100 * (await busy() - before) / s, '%');
      await page.locator('section > .main').tap(); await page.waitForTimeout(300);
    }
    await context.close();
  }
  show('Showing the codes (it aims for 8 a second, and 3 on Slow)');
}

// ---- Reading them. The film is made like the one in camera.mjs, but at the 30 pictures a second Chrome plays it at ----
async function reading(browser) {
  const tmp = '.tmp/speed'; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const { context, page: s, dev } = await sending(browser); await dev.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await s.locator('section > .main').tap(); await s.waitForTimeout(300);
  const shots = await s.evaluate(() => new Promise((done) => { const c = document.querySelector('canvas'), seen = []; let last = ''; const t = setInterval(() => { const d = c.toDataURL('image/png'); if (d !== last) { seen.push(d); last = d; } if (seen.length >= 60) { clearInterval(t); done(seen); } }, 30); }));
  await context.close(); shots.forEach((d, i) => writeFileSync(`${tmp}/${String(i).padStart(3, '0')}.png`, Buffer.from(d.split(',')[1], 'base64')));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '8', '-i', `${tmp}/%03d.png`, '-vf', 'scale=560:560,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x808080,rotate=0.07:fillcolor=0x808080,gblur=sigma=0.8,noise=alls=12:allf=t,fps=30', '-c:v', 'mjpeg', '-q:v', '5', '-pix_fmt', 'yuvj420p', `${tmp}/film.mjpeg`]);
  const camera = await chromium.launch({ ...exe, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${process.cwd()}/${tmp}/film.mjpeg`] });
  for (const reader of ['built-in', 'jsQR']) for (let i = 0; i < RUNS; i++) {
    link.slow = false; const { context, page, dev } = await open(camera, { permissions: ['camera'], serviceWorkers: 'block' });
    // Chrome's setting slows the page but not the reader, which runs beside it. So the reader waits 5 times as long as each picture took it.
    const slow = `let began = 0; addEventListener('message', () => { began = performance.now(); }); const post = self.postMessage.bind(self);
      self.postMessage = (m) => { const now = performance.now(), until = now + (now - began) * ${SLOWER - 1}; while (performance.now() < until); post(m); };`;
    await page.route(/decoder\.worker/, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${reader === 'jsQR' ? 'self.BarcodeDetector = undefined;' : ''}${slow}${await a.text()}` }); });
    await page.addInitScript(() => { window.asked = 0; window.seen = 0; let last; const Real = Worker; window.Worker = class extends Real { constructor(...a) { super(...a); this.addEventListener('message', (e) => { window.asked++; if (e.data.text && e.data.text !== last) { last = e.data.text; window.seen++; window.began ??= performance.now(); } window.ended = performance.now(); window.reader = e.data.reader; }); } }; });
    await page.goto(SITE); await mark(page, 'tap'); await page.locator('.hero button').last().tap(); await page.locator('section > .main').tap();
    await page.locator('.ok[role=status]').waitFor(); const now = await page.evaluate(() => [window.asked, window.seen, window.reader, window.ended - window.began]), s = now[3] / 1000;
    add(`${now[2]}: camera pictures looked at`, now[0] / s, 'a second'); add(`${now[2]}: codes read`, now[1] / s, 'a second'); add(`${now[2]}: the whole pack arrives in`, now[3]);
    await context.close();
  }
  await camera.close(); show('Reading the codes from a film that shows 8 a second');
}

const browser = await chromium.launch(exe);
for (const [name, run] of Object.entries({ first, taps, show: showing, read: reading })) if (!PART || PART === name) await run(browser);
await browser.close(); server.close(); process.exit();
