// The app comes in two parts: what the home screen, a lesson and a quiz need, and the rest right after that.
// Does every screen open with no internet as soon as "Works offline" shows, on a first visit and after an update from the
// version before the split? And what does a student see if the second part does not come? Build first: this uses dist/.
//   node tests/e2e/parts.mjs          The older version is this one built as a single script. OLD=<folder> uses a real older build.
import { chromium } from 'playwright';
import { build } from 'vite';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { press } from './taps.mjs';

const { OLD = 'node_modules/.parts-test', CHROME_PATH } = process.env, SITE = 'http://localhost:5176/';
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
if (!process.env.OLD) { process.env.NODE_ENV = 'production'; await build({ logLevel: 'error', build: { outDir: OLD, emptyOutDir: true, rolldownOptions: { output: { codeSplitting: false } } } }); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.png': 'image/png' };
let site = 'dist', hold = null, kept = 'max-age=600'; // the folder on the website now, what to do with a file before it is sent, and how long a browser keeps it
const server = createServer(async (ask, reply) => {
  const name = new URL(ask.url, SITE).pathname.replace(/\/$/, '/index.html');
  if (await hold?.(name) === 'broken') { reply.destroy(); return; }
  if (!existsSync(join(site, name))) { reply.writeHead(404).end(); return; }
  reply.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': kept }).end(readFileSync(join(site, name)));
}).listen(5176);
const browser = await chromium.launch(CHROME_PATH ? { executablePath: CHROME_PATH } : {});
const phone = async (options) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, locale: 'en-GB', ...options }), page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000); page.on('pageerror', (e) => errors.push(e.message)); return { context, page, errors };
};
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const shows = (what, timeout = 4000) => what.waitFor({ timeout }).then(() => true, () => false);
const second = readdirSync('dist/assets').find((f) => /^rest-.*\.js$/.test(f)); // the file with the other screens

// Opens every screen from the home screen, one after the other, and says which ones do not open.
async function everyScreen(page) {
  const wrong = [], home = async () => { await page.locator('header .back').click(); await page.locator('.home:not(.waiting) li').first().waitFor(); };
  const SCREENS = [
    ['Receive a pack', [['Receive a pack']], () => button(page, 'Open the camera')],
    ['the library', [['Pack library']], () => page.locator('main > section:not(.home) li').first()],
    ['Find my class', [['Pack library'], [/^Find my class/]], () => page.getByRole('combobox').first()],
    ['the data meter', [['Data meter']], () => page.locator('main dl').first()],
    ['Make a pack', [['Make a pack'], [/new pack|start/i]], () => page.getByRole('textbox').first()],
    ['Share', [[/^Share/]], () => button(page, 'Start showing the code')],
    ['a lesson', [[/^Open /]], () => page.locator('article h2').first()],
    ['the quiz', [[/^Open /], ['Start quiz']], () => page.locator('.choice').first()],
    ['Recall', [[/^Open /], ['Answer from memory']], () => page.locator('#question')],
    ['the game', [[/^Open /], ['Play the game']], () => page.locator('.start, .choice').first()],
  ];
  for (const [name, taps, there] of SCREENS) {
    try { for (const [what] of taps) await button(page, what).click(); if (!await shows(there())) wrong.push(`${name}: ${(await page.locator('main').innerText()).slice(0, 80)}`); } catch (e) { wrong.push(`${name}: ${e.message.split('\n')[0]}`); }
    await home();
  }
  return wrong;
}

try {
  check(!!second, 'the other screens are in a file of their own');
  { // A first visit: the internet goes at the very moment "Works offline" shows.
    const { context, page, errors } = await phone(); await page.goto(SITE); await page.locator('header').getByText('Works offline').waitFor();
    await context.setOffline(true); hold = () => 'broken';
    const now = await everyScreen(page); check(!now.length, `first visit, no internet from the moment "Works offline" shows: all ten screens open ${now.join(' | ')}`);
    await page.reload(); await page.locator('.home:not(.waiting) li').first().waitFor();
    const later = await everyScreen(page); check(!later.length && !errors.length, `and again after opening the app with no internet ${later.join(' | ')} ${errors.join('; ')}`);
    hold = null; await context.close();
  }
  { // The first screen does not wait for the second part, and the quiz does not either.
    let go; const held = new Promise((done) => { go = done; }); hold = (name) => (name.endsWith(second) ? held : null);
    const { context, page } = await phone({ serviceWorkers: 'block' }); await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor();
    await button(page, 'Start a quiz').click(); check(await shows(page.locator('.choice').first()), 'the first quiz opens before the second part has come');
    await page.locator('header .back').click(); await page.locator('.home:not(.waiting) li').first().waitFor(); await button(page, 'Make a pack').click();
    const wait = await page.locator('main [role=status]').innerText({ timeout: 1500 }).catch(() => 'nothing'); check(/opening/i.test(wait), `a screen from the second part says that it is opening: ${wait}`);
    go(); check(await shows(page.locator('main h1', { hasText: 'Make a pack' })), 'and opens by itself when that part comes'); hold = null; await context.close();
  }
  { // The second part breaks off.
    let broken = true; hold = (name) => (name.endsWith(second) && broken ? 'broken' : null);
    const { context, page, errors } = await phone({ serviceWorkers: 'block' }); await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor(); await page.waitForTimeout(300);
    await button(page, 'Receive a pack').click(); const said = await page.locator('main [role=alert]').innerText({ timeout: 2500 }).catch(() => 'nothing');
    check(/internet/i.test(said) && !errors.length, `if that part does not come, it says so, and the app does not break: ${said} ${errors.join('; ')}`);
    check(await page.locator('header .back').count() === 1, 'the way back to the list is still there');
    broken = false; await button(page, 'Try again').click({ timeout: 1500 }).catch(() => {}); check(await shows(button(page, 'Open the camera')) || await shows(button(page, 'Receive a pack')), 'and "Try again" gets it');
    hold = null; await context.close();
  }
  { // A student has the older version, meets the new one, and updates with the internet gone.
    site = OLD; const { context, page, errors } = await phone(); await page.goto(SITE); await page.locator('header').getByText('Works offline').waitFor(); await page.reload(); await page.locator('header').getByText('Works offline').waitFor();
    const packs = await page.locator('main li').count(); site = 'dist'; await page.reload(); await button(page, 'Update now').waitFor({ timeout: 15_000 });
    await context.setOffline(true); hold = () => 'broken'; await page.evaluate(() => { window.before = true; });
    await button(page, 'Update now').click(); await page.waitForFunction(() => !window.before); await page.locator('.home:not(.waiting) li').first().waitFor();
    check(await page.locator('main li').count() === packs && await page.evaluate((s) => performance.getEntriesByType('resource').some((r) => r.name.endsWith(s)) || new Promise((d) => setTimeout(() => d(performance.getEntriesByType('resource').some((r) => r.name.endsWith(s))), 1000)), second), `from ${OLD}: it updates with no internet, and all ${packs} packs are still there`);
    const wrong = await everyScreen(page); check(!wrong.length && !errors.length, `and then all ten screens open ${wrong.join(' | ')} ${errors.join('; ')}`);
    hold = null; await context.close();
  }
  { // Two windows. One updates while the other is on a lesson. That deletes the files the other one came from, here and on the website.
    kept = 'no-store'; // or the browser's own memory would hide it
    site = 'dist'; const { context, page: one } = await phone(); await one.goto(SITE); await one.locator('header').getByText('Works offline').waitFor(); await one.reload(); await one.locator('header').getByText('Works offline').waitFor();
    const two = await context.newPage(), errors = []; two.on('pageerror', (e) => errors.push(e.message)); await two.goto(SITE); await two.locator('.home:not(.waiting) li').first().waitFor(); await button(two, /^Open /).click(); await two.locator('article h2').first().waitFor();
    site = OLD; await one.reload(); await button(one, 'Update now').waitFor({ timeout: 15_000 }); await one.evaluate(() => { window.before = true; }); await button(one, 'Update now').click(); await one.waitForFunction(() => !window.before); await one.waitForTimeout(500);
    const gone = await two.evaluate((path) => fetch(path).then((r) => r.status, () => 0), `./assets/${second}`); await context.setOffline(true); hold = () => 'broken';
    await button(two, 'Answer from memory').click(); check(gone !== 200 && await shows(two.locator('#question')) && !errors.length, `a window on a lesson still opens Recall after another window updated and its file is gone (${gone}) ${errors.join('; ')}`);
    hold = null; await context.close();
  }
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
process.exit(process.exitCode ?? 0);
