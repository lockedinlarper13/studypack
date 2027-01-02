// "Works offline" shows only when it is true. A browser can call a service worker ready although it saved nothing: this
// happened when sw.js came in two pieces and the second was lost. Here sw.js is in two pieces again, to cause that.
// Then "Try again" has to repair the phone, and leave everything the student saved alone. Build first: this uses dist/.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { en } from '../../src/text/en.ts';
import es from '../../src/text/es.ts';
import { press } from './taps.mjs';

const { CHROME_PATH, PORT = '5209' } = process.env, SITE = `http://localhost:${PORT}/studypack/`;
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png' };
let lost = false, down = false; // lost: the second piece of sw.js does not arrive. down: nothing of it does, as when the internet fails now that sw.js is in one piece
const server = createServer((ask, reply) => {
  const name = new URL(ask.url, SITE).pathname.slice('/studypack/'.length) || 'index.html', send = (body) => reply.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(body);
  if (name === 'sw.js' && !down) return void send("new Promise(() => importScripts('second-piece.js')).catch(() => {});"); // as the two pieces were joined before
  if (name === 'sw.js' || name === 'second-piece.js') return void (lost || down ? reply.destroy() : send(readFileSync('dist/sw.js')));
  return void (existsSync(join('dist', name)) ? send(readFileSync(join('dist', name))) : reply.writeHead(404).end());
}).listen(Number(PORT));
await new Promise((yes, no) => server.once('listening', yes).once('error', no));
const browser = await chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : {});
const phone = async (options) => { const context = await browser.newContext({ viewport: { width: 320, height: 640 }, locale: 'en-GB', ...options }); context.setDefaultTimeout(8000); return context; };
const open = async (context) => { const page = await context.newPage(); await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor(); return page; };
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const says = async (page) => { const label = page.locator('header .state'); await page.waitForFunction(() => !document.querySelector('header .state').classList.contains('saving')); await page.waitForTimeout(600); return label.innerText(); }; // and it does not change its mind
// Browsers keep a website's files for ten minutes. After that, only what the app itself has saved is left.
const later = async (page) => { const cdp = await page.context().newCDPSession(page); await cdp.send('Network.clearBrowserCache'); await cdp.detach(); };
// They close the app and open it somewhere with no internet.
const opensOffline = async (context) => {
  for (const page of context.pages()) await page.close(); const page = await context.newPage(); await later(page); await context.setOffline(true);
  try { await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor(); return true; } catch { return false; } finally { await context.setOffline(false); await page.close(); }
};
// Everything the student has: every table, and every setting.
const everything = (page) => page.evaluate(async () => {
  const db = await new Promise((yes, no) => { const r = indexedDB.open('studypack'); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }), all = {};
  for (const name of db.objectStoreNames) all[name] = await new Promise((yes) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => yes(r.result); });
  db.close(); for (const p of all.packs) p.bytes = [...p.bytes].join(); return JSON.stringify([all, { ...localStorage }]);
});

try {
  { const good = await phone(), page = await open(good);
    check(await says(page) === en['app.offline'], 'everything is saved: it says “Works offline”');
    check(await opensOffline(good), 'and that is true');
    check(await says(await open(good)) === en['app.offline'], 'it says so again the next time the app opens'); await good.close(); }

  lost = true; const broken = await phone(); let page = await open(broken); // the browser calls this worker ready, but it is empty
  check(await says(page) === en['offline.failed'], `nothing is saved: it does not say “Works offline”, but “${await page.locator('header .state').innerText()}”`);
  check(await button(page, en['offline.again']).count() === 1, 'and it offers “Try again”');

  // They use the app all the same: a pack from a friend, a favorite, a nickname, a wrong answer, and a quiz left half done.
  await press(page, button(page, en['home.receive'])); await page.locator('input[type=file]').setInputFiles({ name: 'moon.studypack', mimeType: 'application/gzip', buffer: readFileSync('dist/packs/moon-phases.studypack') });
  await page.waitForTimeout(800); if (await page.locator('header .back').count()) await press(page, page.locator('header .back')); await button(page, 'Open Why the Moon seems to change shape').waitFor();
  await press(page, button(page, /^Favorite Why the Moon/)); await press(page, button(page, /^Rename Working with percentages/)); await page.locator('dialog input, [role=dialog] input').first().fill('For Friday'); await press(page, button(page, 'Save'));
  await press(page, button(page, 'Open Why the Moon seems to change shape')); await press(page, button(page, en['lesson.quiz']));
  for (const _ of [1, 2, 3]) { await press(page, page.locator('.choice').first()); await press(page, button(page, en['quiz.next'])); }
  await press(page, page.locator('header .back')); await page.locator('.home:not(.waiting) li').first().waitFor(); const before = await everything(page), [had] = JSON.parse(before);
  check(had.packs.length >= 2 && had.places.length === 1 && had.progress.length > 0 && had.meter.length === 1 && before.includes('For Friday'), `the phone is full: ${had.packs.length} packs, a quiz half done, ${had.progress.length} missed, ${had.meter.length} row of data, a favorite and a nickname`);

  check(!await opensOffline(broken), 'the phone is really broken: it does not open with no internet');
  down = true; page = await open(broken); check(await says(page) === en['offline.failed'], 'the next visit does not say “Works offline” either'); // now the empty worker is in charge of the page
  await press(page, button(page, en['offline.again'])); check(await says(page) === en['offline.failed'] && await everything(page) === before, '“Try again” while the internet still fails: it says the same, and nothing is lost');
  lost = down = false; await page.evaluate(() => { window.sameVisit = true; }); await press(page, button(page, en['offline.again']));
  check(await says(page) === en['app.offline'], '“Try again” when the internet is back: now it says “Works offline”');
  check(await page.evaluate(() => window.sameVisit === true) && await everything(page) === before, 'the page did not start again, and every pack, answer, place, number, favorite and nickname is the same');
  const notice = await button(page, en['app.update']).waitFor({ timeout: 4000 }).then(() => true, () => false); // the browser looks for a new version after a second or two
  check(!notice, 'and it does not call the repair a new version');
  check(await opensOffline(broken), 'and it is true: it opens with no internet'); page = await open(broken);
  check(await everything(page) === before, 'with everything still there'); await broken.close();

  // It looks for each file that the page needs. Spanish, so that a language file is needed too.
  const spanish = await phone({ locale: 'es-MX' }); page = await open(spanish); check(await says(page) === es['app.offline'], 'a phone in Spanish, with everything saved: it says so in Spanish'); await page.close();
  for (const [what, file] of [['the page', 'index\\.html'], ['the main script', 'index-[\\w-]+\\.js'], ['the language file', 'es-[\\w-]+\\.js'], ['the file with the other screens', 'rest-[\\w-]+\\.js']]) {
    page = await spanish.newPage(); await page.addInitScript((file) => { const real = CacheStorage.prototype.match; CacheStorage.prototype.match = function (asked, how) { return new RegExp(`/${file}$`).test(asked) ? Promise.resolve(undefined) : real.call(this, asked, how); }; }, file);
    await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor(); check(await says(page) === es['offline.failed'], `${what} is not in the storage: it does not say “Works offline”`); await page.close();
  }
  // Really gone, and not only out of sight: the page itself, which the browser asks for in another way than the rest.
  page = await open(spanish); await page.evaluate(async () => { for (const name of await caches.keys()) await (await caches.open(name)).delete(new URL('index.html', document.baseURI).href, { ignoreSearch: true }); });
  await page.reload(); await page.locator('.home:not(.waiting) li').first().waitFor(); const gone = await says(page); await press(page, button(page, es['offline.again']));
  check(gone === es['offline.failed'] && await says(page) === es['app.offline'] && await opensOffline(spanish), 'when it is really gone, “Try again” brings it back, and it opens with no internet');

  // The storage cannot be read at all. Nobody knows then, so it does not promise anything, and does not remove what may be fine.
  const locked = await spanish.newPage(); await locked.addInitScript(() => { CacheStorage.prototype.match = () => Promise.reject(new DOMException('no', 'SecurityError')); });
  await locked.goto(SITE); await locked.locator('.home:not(.waiting) li').first().waitFor(); const said = await says(locked); if (await button(locked, es['offline.again']).count()) await press(locked, button(locked, es['offline.again']));
  check(said === es['offline.failed'] && await says(locked) === es['offline.failed'], 'the storage cannot be read: it does not say “Works offline”'); check(await opensOffline(spanish), 'and “Try again” did not take away what was saved'); await spanish.close();
} catch (e) { check(false, e.message.split('\n').slice(0, 4).join(' ')); } finally { await browser.close(); server.close(); }
process.exit();
