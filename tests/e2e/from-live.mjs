// Moves a phone from the version that is live on the internet to the one in this folder, and checks that nothing is lost.
// It builds both on this computer, and serves them one after the other at the same address, under /studypack/ as GitHub
// Pages does. It never touches the live website.
//   node tests/e2e/from-live.mjs            from the version of December 30, 2026
//   node tests/e2e/from-live.mjs <commit>   from any other version that was live
import { chromium } from 'playwright';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { en } from '../../src/text/en.ts';
import { press } from './taps.mjs';

const LIVE = process.argv[2] ?? '03b3445', exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, PORT = Number(process.env.PORT ?? 5208), SITE = `http://localhost:${PORT}/studypack/`;
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const step = async (name, work) => { try { const problem = await work(); check(!problem?.length, problem?.length ? `${name}: ${[problem].flat().join(' | ')}` : name); } catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } };

// ---- Both versions ----
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'studypack-from-live-'))), old = join(TMP, 'live');
mkdirSync(join(old, 'node_modules'), { recursive: true });
execFileSync('tar', ['-x', '-C', old], { input: execFileSync('git', ['archive', LIVE], { maxBuffer: 1e9 }) });
for (const name of readdirSync('node_modules')) if (!/^\.(?!bin$)/.test(name)) symlinkSync(realpathSync(join('node_modules', name)), join(old, 'node_modules', name)); // the same libraries
const build = (cwd) => { const made = spawnSync('npm', ['run', 'build'], { cwd, encoding: 'utf8' }); if (made.status) throw new Error(`could not build ${cwd}\n${made.stdout}\n${made.stderr}`); };
build(old); build('.'); cpSync('dist', join(TMP, 'here'), { recursive: true });
const sites = { live: join(old, 'dist'), here: join(TMP, 'here') }, { encodePack } = await import(join(old, 'src/packs/pack.ts')), { afterAnswer } = await import(join(old, 'src/quiz/schedule.ts'));

// ---- The internet ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp' };
// limit: how many different files it sends before it stops. half: a file that stops in the middle. never: a file that does not arrive. gone: one that is not on the website
let site, online, limit, half, never, gone, asked, missing, cut;
const internet = (now, next = {}) => { site = now; online = true; limit = Infinity; asked = []; missing = []; cut = 0; ({ half, never, gone } = next); ({ online = online, limit = limit } = next); };
const server = createServer((q, r) => {
  const path = new URL(q.url, SITE).pathname; asked.push(path);
  if (!online || new Set(asked).size > limit || never?.test(path)) { cut++; return void q.socket.destroy(); }
  const file = path.startsWith('/studypack/') && join(site, path.slice(11) || 'index.html');
  if (!file || !existsSync(file) || statSync(file).isDirectory() || gone?.test(path)) { if (gone?.test(path)) cut++; missing.push(path); return void r.writeHead(404, { 'content-type': 'text/html' }).end('Not found'); }
  const body = readFileSync(file); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=600' });
  if (half && path.endsWith(half)) { cut++; r.write(body.subarray(0, body.length >> 1), () => setTimeout(() => q.socket.destroy(), 100)); } else r.end(body);
}).listen(PORT);
await new Promise((yes, no) => server.once('listening', yes).once('error', no)).catch((e) => { rmSync(TMP, { recursive: true, force: true }); console.log(`${e.message}. If another run is going on, choose another port, such as PORT=5210.`); process.exit(1); });

// ---- Phones ----
const phones = []; let made = 0;
// A real profile on disk, so the app can be killed and opened again. `like`: starts as an exact copy of that phone.
async function phone(like, options = {}) {
  const dir = join(TMP, `phone-${++made}`); if (like) cpSync(like, dir, { recursive: true });
  const context = await chromium.launchPersistentContext(dir, { ...exe, locale: 'en-US', viewport: { width: 360, height: 760 }, permissions: ['camera'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], ...options });
  context.setDefaultTimeout(8000); phones.push(context); return { dir, context, page: context.pages()[0] };
}
// Browsers keep the files of GitHub Pages for ten minutes. After that, only what the app itself has saved is left.
const later = async (page) => { const cdp = await page.context().newCDPSession(page); await cdp.send('Network.clearBrowserCache'); await cdp.detach(); };
const kill = async ({ dir, context }) => { const gone = new Promise((yes) => context.once('close', yes)); spawnSync('pkill', ['-9', '-f', dir]); await gone; }; // only the browser that has this folder
const list = (page) => page.locator('main li').first().waitFor();
const open = async (page) => { await page.goto(SITE); await list(page); };
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const updated = async (page) => { await page.locator('.ask, .to-language').first().waitFor(); await list(page); }; // the live version has no languages
const update = async (page) => { await button(page, 'Update now').click(); await updated(page); };
// Everything the app has saved, straight from the storage.
const saved = (page) => page.evaluate(async () => {
  const db = await new Promise((yes, no) => { const r = indexedDB.open('studypack'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }), all = { version: db.version, local: { ...localStorage } };
  for (const name of db.objectStoreNames) all[name] = await new Promise((yes) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => yes(r.result); });
  db.close(); for (const p of all.packs) p.bytes = [...new Uint8Array(await crypto.subtle.digest('SHA-256', p.bytes))].join(); return all;
});
// What was there and is not there any more, or is different. New rows and new fields are fine.
const lost = (before, after) => [
  ...['packs', 'progress', 'meter'].flatMap((table) => before[table].filter((row) => !after[table].some((now) => Object.entries(row).every(([k, v]) => JSON.stringify(now[k]) === JSON.stringify(v)))).map((row) => `${table}: ${JSON.stringify({ ...row, bytes: undefined })}`)),
  ...Object.entries(before.local).filter(([k, v]) => after.local[k] !== v).map(([k]) => `setting ${k}`),
  ...(after.packs.length === before.packs.length ? [] : [`${before.packs.length} packs became ${after.packs.length}`]),
];

try {
  // ---- A student with the live version. Its library, data meter and quiz are only previews, so packs come as files ----
  internet(sites.live);
  const student = await phone(), first = student.page; await open(first); await first.locator('.state.ready').waitFor(); await first.reload(); await list(first);
  const words = (name) => JSON.parse(readFileSync(join(old, `content/${name}.json`), 'utf8')), sums = words('sample-sums'), files = { percentages: Buffer.from(encodePack(words('percentages'))), 'safe-drinking-water': Buffer.from(encodePack(words('safe-drinking-water'))), 'moon-phases': readFileSync(join(sites.here, 'packs/moon-phases.studypack')) }; // the last one from a friend who has the new version
  const receive = async (page, name) => { await button(page, 'Receive a pack').click(); await page.locator('input[type=file]').setInputFiles({ name: `${name}.studypack`, mimeType: 'application/gzip', buffer: files[name] }); await page.getByRole('heading', { name: 'On this device' }).waitFor(); await page.waitForTimeout(150); };
  // They receive three packs, choose favorites, give one a nickname, and leave a quiz half done. Then: all that is saved.
  const study = async (page) => {
    for (const name of Object.keys(files)) await receive(page, name);
    await button(page, 'Favorite Working with percentages').click(); await button(page, 'Favorite Adding by making ten').click();
    await button(page, 'Rename Making water safe to drink').click(); await page.getByLabel('Nickname on this device').fill('Water for camp'); await button(page, 'Save').click();
    await button(page, 'Open Adding by making ten').click(); await button(page, 'Try quiz preview').click();
    for (const _ of [1, 2]) { await page.locator('.choice').first().click(); await button(page, 'Next question').click(); } // two answers, and then they stop
    await button(page, '← Packs').click(); await list(page);
    // The live version's code can save these too, but none of its screens does. So they are written here, as that code would.
    const missed = { packId: 'sample-sums', position: 3, ...afterAnswer(null, false, Date.now() - 9e8) };
    await page.evaluate(async ([missed, meter]) => {
      const db = await new Promise((yes) => { const r = indexedDB.open('studypack'); r.onsuccess = () => yes(r.result); }), t = db.transaction(['progress', 'meter'], 'readwrite');
      t.objectStore('progress').put(missed); for (const row of meter) t.objectStore('meter').put(row); await new Promise((yes) => { t.oncomplete = yes; }); db.close();
    }, [missed, [{ way: 'camera', hash: 'c'.repeat(64), size: 5120 }, { way: 'download', hash: 'd'.repeat(64), size: 2048 }]]);
    return saved(page);
  };
  const before = await study(first); await student.context.close();
  check(before.version === 30 && before.packs.length === 4 && before.meter.length === 5 && before.progress.length === 1, `the phone with the live version (${LIVE}) has 4 packs, 5 rows of data and 1 missed question`);

  // ---- 1. The new version arrives ----
  internet(sites.here);
  const main = await phone(student.dir), page = main.page, errors = []; page.on('pageerror', (e) => errors.push(e.message)); main.context.on('requestfailed', (r) => { if (!/\/sw\.js$/.test(r.url())) errors.push(`could not get ${r.url()}`); }); // the browser looks for a newer version by itself
  await step('the live version offers the new one, and one tap opens it', async () => { await open(page); await update(page); });
  online = false; await main.context.setOffline(true); await later(page); // and the internet is gone at once
  const after = await saved(page);
  await step('every pack, missed question, data number, favorite and nickname is still there', () => [...lost(before, after), ...(after.version > 30 ? [] : [`the storage is still version ${after.version}`])]);
  const shows = async (page) => {
    const shown = await page.locator('main li').evaluateAll((all) => all.map((e) => `${e.querySelector('.open').getAttribute('aria-label').replace('Open ', '')}${e.querySelector('.star').getAttribute('aria-pressed') === 'true' ? '*' : ''}: ${/(\d+) questions/.exec(e.innerText)?.[1]}`));
    const want = ['Working with percentages*: 9', 'Adding by making ten*: 5', 'Why the Moon seems to change shape: 8', 'Water for camp: 8']; return shown.join() === want.join() ? [] : [`the list shows ${JSON.stringify(shown)}`];
  };
  const meter = async (page) => {
    await press(page, button(page, en['home.meter'])); await page.locator('dd').first().waitFor(); const got = await page.locator('dd').allInnerTexts(), kb = (n) => `${(n / 1024).toFixed(1)} KB`, sum = (way) => before.meter.filter((m) => m.way === way).reduce((n, m) => n + m.size, 0);
    await press(page, page.locator('header .back')); await list(page); const want = [kb(sum('download')), kb(sum('camera')), kb(sum('file'))]; return got.slice(0, 3).join() === want.join() ? [] : [`the data meter shows ${got} instead of ${want}`];
  };
  await step('the list shows them all, with their own order and nickname', () => shows(page));
  await step('it asks once for the language. The answer stays, and changes no pack', async () => {
    if (!await page.locator('.ask').count()) return 'it did not ask'; await press(page, page.locator('.ask').getByRole('button', { name: 'Español' })); await page.locator('.to-language').waitFor(); await page.reload(); await page.locator('.to-language').waitFor(); await list(page);
    const lang = await page.evaluate(() => document.documentElement.lang), again = await page.locator('.ask').count(), now = await saved(page);
    await press(page, page.locator('.to-language')); await press(page, page.locator('main').getByRole('button', { name: 'English' })); await press(page, page.locator('header .back')); await list(page);
    return [...(lang === 'es' && !again ? [] : [`${lang}, asked again: ${again}`]), ...lost(before, now)];
  });
  await step('nobody gets a ready-made pack or a second test pack that they did not ask for', async () => (await saved(page)).packs.map((p) => p.id).filter((id) => !before.packs.some((p) => p.id === id)));
  await step('the question they missed comes back, and it is the same question', async () => {
    await press(page, button(page, /^Try 1 (missed )?question again/)); await page.locator('.choice').first().waitFor(); const text = await page.locator('main').innerText(); await press(page, page.locator('header .back')); await list(page);
    return text.replace(/\u00a0/g, ' ').includes(sums.questions[3].prompt) ? '' : text.slice(0, 160); // the app keeps sums on one line with such spaces
  });
  await step('the data meter shows the same data', () => meter(page));

  // ---- 2. Every screen, with no internet, straight after the update ----
  const clean = async () => (await page.locator('p.bad, [role=alert]').allInnerTexts()).join();
  const back = async () => { await press(page, page.locator('header .back')); await list(page); };
  const at = (name, work) => step(`with no internet: ${name}`, async () => { try { await work(); return await clean(); } finally { if (await page.locator('header .back').count()) await back(); } });
  await at('the camera and its reader', async () => { await press(page, button(page, en['home.receive'])); await press(page, button(page, en['receive.camera'])); await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5); });
  await at('the library shows its list', async () => { await press(page, button(page, en['home.library'])); await page.locator('main li').nth(9).waitFor(); });
  await at('Find my class', async () => { await press(page, button(page, en['home.library'])); await press(page, button(page, new RegExp(`^${en['class.title']}`))); await page.locator('main select').first().waitFor(); });
  await at('Make a pack', async () => { await press(page, button(page, en['make.title'])); await press(page, button(page, en['make.new'])); await page.getByLabel(en['make.packTitle']).fill('Mine'); });
  await at('all four languages', async () => { await press(page, page.locator('.to-language')); for (const [name, code] of [['Español', 'es'], ['Italiano', 'it'], ['हिन्दी', 'hi'], ['English', 'en']]) { await press(page, page.locator('main').getByRole('button', { name })); await page.waitForFunction((code) => document.documentElement.lang === code, code); } });
  for (const [id, title] of [['percentages', 'Working with percentages'], ['safe-drinking-water', 'Water for camp'], ['moon-phases', 'Why the Moon seems to change shape'], ['sample-sums', 'Adding by making ten']]) {
    await at(`“${title}” opens, with its quiz, its memory questions, its game and its moving code`, async () => {
      const lesson = async () => { await press(page, button(page, `Open ${title}`)); await page.locator('article h1').waitFor(); };
      await lesson(); if (!await page.locator('article section').count()) throw new Error('the lesson is empty');
      for (const [name, sees] of [['lesson.quiz', '.choice'], ['lesson.recall', '.typed'], ['lesson.game', '.choice']]) { await press(page, button(page, en[name])); if (name === 'lesson.game') await press(page, button(page, en['game.start'])); await page.locator(sees).first().waitFor(); await back(); await lesson(); }
      await back(); await press(page, button(page, `Share ${title}`)); await press(page, button(page, en['send.start'])); await page.locator('canvas.code').waitFor(); if (id === 'percentages') await page.waitForTimeout(600);
    });
  }
  await step('with no internet: a pack they already have is neither saved nor counted twice', async () => {
    await press(page, button(page, en['home.receive'])); await page.locator('input[type=file]').setInputFiles({ name: 'p.studypack', mimeType: 'application/gzip', buffer: files.percentages }); await page.waitForTimeout(600); if (await page.locator('header .back').count()) await back(); const now = await saved(page);
    return now.packs.length === 4 && now.meter.length === 5 ? '' : `${now.packs.length} packs, ${now.meter.length} rows of data`;
  });
  await step('in all of this there were no errors, and nothing had to come from the internet', () => errors);
  await main.context.close();

  // ---- 3. The app closes in the middle ----
  internet(sites.here);
  const { version: goal } = after, whole = async (p, was = before) => { const now = await saved(p); return [...lost(was, now), ...(now.version === goal ? [] : [`the storage is version ${now.version}`])]; };
  await step('the phone is switched off in the middle of changing the storage: next time it is done, and nothing is lost', async () => {
    let one = await phone(student.dir); await open(one.page);
    // Stays in the middle: the first new table is there, and the change is not finished while it still has something to do.
    await one.context.addInitScript(() => { const make = IDBDatabase.prototype.createObjectStore; IDBDatabase.prototype.createObjectStore = function (...a) { const store = make.apply(this, a); if (!window.midway) { window.midway = true; const wait = () => { store.count().onsuccess = wait; }; wait(); } return store; }; });
    await button(one.page, 'Update now').click(); await one.page.waitForFunction(() => window.midway === true); await kill(one);
    one = await phone(one.dir); await one.page.goto(`${SITE}icon-192.png`); const { version } = await saved(one.page); // before the app opens. The browser's own list of databases is wrong here: it still says the new version
    await one.page.goto(SITE); await updated(one.page); const problems = await whole(one.page); await one.context.close(); return [...(version === 30 ? [] : [`it was not in the middle: version ${version}`]), ...problems];
  });
  for (const ms of [0, 40, 120, 300, 700]) await step(`switched off ${ms} ms after the tap on “Update now”: it opens, and nothing is lost`, async () => {
    let one = await phone(student.dir); await open(one.page); await button(one.page, 'Update now').click({ noWaitAfter: true }); await one.page.waitForTimeout(ms).catch(() => {}); await kill(one);
    one = await phone(one.dir); await open(one.page); if (await button(one.page, 'Update now').count() || !await one.page.locator('.ask').count()) await update(one.page); const problems = await whole(one.page); await one.context.close(); return problems;
  });

  // ---- 4. The internet stops partway through the update ----
  const biggest = readdirSync(join(sites.here, 'assets')).filter((f) => f.endsWith('.js')).sort((a, b) => statSync(join(sites.here, 'assets', b)).size - statSync(join(sites.here, 'assets', a)).size)[0];
  // How many files this update has to fetch: sw.js, its helper if there is one, and what sw.js lists that the old version has not saved.
  const listed = (site) => [...readFileSync(join(site, 'sw.js'), 'utf8').matchAll(/url:"([^"]+)",revision:("[^"]*"|null)/g)].map(([file]) => file), had = listed(sites.live);
  const all = 1 + readdirSync(sites.here).filter((f) => /^workbox-.*\.js$/.test(f)).length + listed(sites.here).filter((file) => !had.includes(file)).length;
  for (const [name, stop] of [...[...new Set([1, 3, all - 1])].filter((n) => n > 0 && n < all).map((limit) => [`after ${limit} of the ${all} files`, { limit }]), ['in the middle of the biggest file', { half: biggest }],
    ['in the middle of sw.js itself', { half: 'sw.js' }], ['for one file only, which it has to save', { never: /assets\/hi-[\w-]+\.js$/ }], ['for nothing, but that file is not on the website', { gone: /assets\/hi-[\w-]+\.js$/ }]]) await step(`the internet stops ${name}: the old version goes on, and later the new one comes`, async () => {
    let one = await phone(student.dir); const problems = []; internet(sites.here, stop); await open(one.page);
    for (let i = 0; i < 300 && !cut; i++) await one.page.waitForTimeout(50); // the browser starts looking for a new version after a second or two
    if (!cut) return 'the internet did not stop, so this shows nothing';
    await one.page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()).installing); if (await button(one.page, 'Update now').count()) problems.push('it offers a version that is not all there');
    online = false; await one.context.close(); one = await phone(one.dir); await one.context.setOffline(true); await later(one.page); // they close the app, and open it somewhere with no internet
    try { await open(one.page); } catch { return [...problems, 'the app does not open any more']; }
    problems.push(...lost(before, await saved(one.page))); if (!await button(one.page, 'Pass on').count()) problems.push('this is not the old version'); await button(one.page, 'Open Water for camp').click(); await one.page.locator('article h1').waitFor();
    internet(sites.here); await one.context.setOffline(false); await open(one.page); await update(one.page); problems.push(...await whole(one.page)); await one.context.close(); return problems;
  });
  await step('it stops after the new version has arrived, before the tap: the tap still works', async () => {
    const one = await phone(student.dir); internet(sites.here); await open(one.page); await button(one.page, 'Update now').waitFor(); online = false; await one.context.setOffline(true); await later(one.page); await update(one.page); const problems = await whole(one.page); await one.context.close(); return problems;
  });

  // Until December 30, 2026, the part that works offline came in two files. If the second was lost on the first visit, the app said
  // "Works offline", but it only opened with internet. Those phones are out there, with everything their students saved.
  if (readdirSync(sites.live).some((f) => /^workbox-.*\.js$/.test(f))) {
    internet(sites.live, { never: /\/workbox-[\w-]+\.js$/ }); let broken = await phone(); await open(broken.page); await broken.page.locator('.state.ready').waitFor(); const theirs = await study(broken.page); await broken.context.close(); const dir = broken.dir;
    await step('a phone that the live version broke has everything, but does not open with no internet', async () => {
      if (!cut) return 'the file was not lost, so this shows nothing'; internet(sites.live, { online: false }); broken = await phone(dir); await broken.context.setOffline(true); await later(broken.page); const opens = await open(broken.page).then(() => true, () => false); await broken.context.close();
      return opens ? 'it opens, so the rest shows nothing' : theirs.packs.length === 4 && theirs.meter.length === 5 && theirs.progress.length === 1 ? '' : 'it does not have everything';
    });
    for (const [name, taps] of [['they tap “Update now”', true], ['they do not tap, and only close the app', false]]) await step(`it goes online after our release, and ${name}: it opens with no internet again, with all packs, missed questions, data, favorites and nicknames`, async () => {
      internet(sites.here); let one = await phone(dir); await later(one.page); await open(one.page); await button(one.page, 'Update now').waitFor({ timeout: 20_000 }); const problems = await whole(one.page, theirs);
      if (taps) { const again = one.page.waitForEvent('load'); await button(one.page, 'Update now').click(); await again; await list(one.page); }
      online = false; await one.context.close(); one = await phone(one.dir); await one.context.setOffline(true); await later(one.page); try { await open(one.page); } catch { return [...problems, 'it does not open']; }
      problems.push(...await whole(one.page, theirs), ...await shows(one.page), ...await meter(one.page)); if (!await button(one.page, /^Try 1 (missed )?question again/).count()) problems.push('the missed question is not offered');
      await press(one.page, button(one.page, 'Open Water for camp')); await one.page.locator('article h1').waitFor(); await one.context.close(); return problems;
    });
  }

  // ---- 5. Offline for days, and then online ----
  await step('a week with no internet in the live version, and then the new one: the same result', async () => {
    const one = await phone(student.dir), DAY = 864e5; internet(sites.here, { online: false }); await one.context.setOffline(true); await later(one.page);
    for (const day of [1, 3, 7]) { const today = await one.context.newPage(); await today.clock.setFixedTime(Date.now() + day * DAY); await open(today); await button(today, 'Open Working with percentages').click(); await today.locator('article h1').waitFor(); await today.close(); }
    await later(one.page); internet(sites.here); await one.context.setOffline(false);
    await one.page.clock.setFixedTime(Date.now() + 7 * DAY); await open(one.page); await update(one.page); const problems = await whole(one.page); await one.context.close(); return problems;
  });

  // ---- 6. Old tabs beside a new one ----
  internet(sites.live);
  const desk = await phone(), stays = desk.page; await open(stays); await stays.locator('.state.ready').waitFor(); // a first visit: this tab keeps the old version until it is closed
  await receive(stays, 'percentages'); const normal = await desk.context.newPage(); await open(normal); const start = await saved(stays);
  await button(stays, 'Open Adding by making ten').click(); await button(stays, 'Try quiz preview').click(); await stays.locator('.choice').first().click();
  internet(sites.here); const fresh = await desk.context.newPage(); await open(fresh);
  await step('a new tab updates while two old ones are open', async () => { await update(fresh); return lost(start, await saved(fresh)); });
  await step('the old tab of a normal visit opens the new version by itself', async () => { await updated(normal); return lost(start, await saved(normal)); });
  await step('the old tab of a first visit goes on in the old version: its quiz, its packs and its camera', async () => {
    await button(stays, 'Next question').click(); await stays.locator('.choice').first().click(); await button(stays, '← Packs').click(); await list(stays);
    await button(stays, 'Open Working with percentages').click(); await stays.locator('article h1').waitFor(); await button(stays, '← Packs').click(); await list(stays);
    await button(stays, 'Receive a pack').click(); await button(stays, 'Open the camera').click(); await stays.waitForFunction(() => document.querySelector('video')?.currentTime > 0.5); await stays.waitForTimeout(300); const bad = await stays.locator('.bad, [role=alert]').allInnerTexts(); await button(stays, 'Stop').click().catch(() => {}); await button(stays, '← Packs').click(); await list(stays); return bad;
  });
  await step('it can delete the test pack and add it again', async () => {
    stays.on('dialog', (d) => void d.accept()); await button(stays, 'Delete Adding by making ten').click(); await button(stays, 'Add the test pack').click(); await button(stays, 'Open Adding by making ten').waitFor({ timeout: 4000 }).catch(() => {});
    return await button(stays, 'Open Adding by making ten').count() ? '' : `it says “${(await stays.locator('.bad, [role=alert]').allInnerTexts()).join()}”`;
  });
  await step('a pack saved in the old tab opens in the new one, with its quiz, and is counted', async () => {
    await receive(stays, 'moon-phases'); await fresh.reload(); await updated(fresh); await press(fresh, button(fresh, 'Open Why the Moon seems to change shape')); await press(fresh, button(fresh, en['lesson.quiz'])); await fresh.locator('.choice').first().waitFor();
    const now = await saved(fresh); return now.meter.length === start.meter.length + 1 && now.packs.length === start.packs.length + 1 ? '' : `${now.packs.length} packs, ${now.meter.length} rows of data`;
  });
  await step('no old tab asked for a file that is not on the website any more', () => missing);
  await step('the old tab opens the new version when it is loaded again', async () => { await stays.reload(); await updated(stays); });
  await desk.context.close();

  // ---- 7. Somebody who deleted the test pack, and has nothing ----
  internet(sites.live); const empty = await phone(undefined, { locale: 'hi-IN' }); empty.page.on('dialog', (d) => void d.accept()); await open(empty.page); await empty.page.locator('.state.ready').waitFor(); await empty.page.reload(); await list(empty.page);
  await button(empty.page, 'Delete Adding by making ten').click(); await button(empty.page, 'Add the test pack').waitFor(); internet(sites.here); await empty.page.reload(); await button(empty.page, 'Update now').click();
  await step('a phone with no packs, in Hindi: nothing they deleted comes back, and the app is in their language', async () => {
    await empty.page.locator('.ask').waitFor(); await empty.page.locator('.starter').waitFor(); const now = await saved(empty.page), lang = await empty.page.evaluate(() => document.documentElement.lang); return now.packs.length || lang !== 'hi' ? `${now.packs.map((p) => p.id)} ${lang}` : '';
  });
} finally { for (const context of phones) await context.close().catch(() => {}); server.close(); server.closeAllConnections(); rmSync(TMP, { recursive: true, force: true }); }
console.log(process.exitCode ? 'Something failed.' : 'All passed.'); process.exit();
