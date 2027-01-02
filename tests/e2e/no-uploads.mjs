// The app before uploads are switched on, as a student gets it: no button for them, no error, and not one request more.
// The server counts what it is asked for, so nothing the page does can hide from this.
import { chromium } from 'playwright';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import { en } from '../../src/text/en.ts';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const SITE = 'http://localhost:5206/', OUT = 'node_modules/.no-uploads-test/site';
rmSync(OUT, { recursive: true, force: true });
process.env.NODE_ENV = 'production'; delete process.env.VITE_UPLOADS; // closed
await build({ logLevel: 'error', build: { outDir: OUT, emptyOutDir: true } });

// Addresses in the files we publish. These belong to React, SVG and the makers of our parts, and are never opened.
const known = /^https?:\/\/(localhost|www\.w3\.org|react\.dev|bit\.ly|goo\.gl|dexie\.org|github\.com|tinyurl\.com|json-schema\.org)\b/;
const files = readdirSync(OUT, { recursive: true }).filter((f) => /\.(js|html|css|webmanifest)$/.test(f)).map((f) => readFileSync(`${OUT}/${f}`, 'utf8'));
const strange = [...new Set(files.flatMap((f) => f.match(/https?:\/\/[\w.-]+/g) ?? []))].filter((a) => !known.test(a));
check(files.length > 3 && !strange.length && !files.some((f) => /supabase|PACK_LIST/i.test(f)), `the app knows no other server: ${JSON.stringify(strange)}`);

// upload-screens.mjs builds the same app with uploads open, and there it does have all of this.
check(!files.some((f) => /application\/octet-stream|unknown-pack|\.everything/.test(f)), 'the code and the styles of the upload screens are not in the app at all');

let asked = [], down = false;
// Each time the app opens, the browser itself asks if there is a newer version of it, which is these two files. It can do so late.
const ours = () => asked.filter((a) => !/^GET \/(sw|workbox-\w+)\.js$/.test(a));
// Without internet, the server stays where it is, answers nothing, and still writes down who asks. Chrome's own offline
// switch would hide that, because it stops a request before it leaves. And if the server closed, another run could take its
// port while our Chrome is open. Chrome looks for a new version of the app by itself, also with that switch on, so it would
// fetch what is different in the other run's app, and the other run would count that.
const count = { name: 'count', configurePreviewServer: (s) => void s.middlewares.use((req, _, next) => { asked.push(`${req.method} ${req.url}`); if (down) req.socket.destroy(); else next(); }) };
const server = await preview({ configFile: false, logLevel: 'error', plugins: [count], build: { outDir: OUT }, preview: { port: 5206, strictPort: true } });
const browser = await chromium.launch(exe);
try {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 } }), page = await context.newPage(), wrong = [], elsewhere = [];
  let questions = 0;
  page.on('dialog', (d) => { questions++; void d.dismiss(); });
  context.setDefaultTimeout(5000);
  page.on('pageerror', (e) => wrong.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
  context.on('request', (r) => { if (!r.url().startsWith(SITE) && !/^(blob|data):/.test(r.url())) elsewhere.push(r.url()); });
  await page.goto(SITE);
  await page.getByText('Works offline').waitFor();
  const first = asked.filter((a) => !/^GET \/(sw\.js|manifest\.webmanifest|$|assets\/|icon-|index\.html|packs\/(index|curricula)\.json|workbox-|registerSW\.js)/.test(a));
  check(!first.length, `the first visit asks only for the app and the two lists: ${JSON.stringify(first)}`);

  const main = page.locator('main'), buttons = main.getByRole('button');
  await main.getByRole('button', { name: 'English', exact: true }).click(); await main.getByRole('button', { name: 'Language' }).waitFor(); // the question goes away, and its buttons with it
  const words = Object.entries(en).filter(([k]) => /^(upload|report)\./.test(k)).map(([, v]) => v.split('{')[0].trim());
  const uploads = async () => { const all = await main.innerText(); return words.some((w) => all.includes(w)) || /\bupload|public library|send (it|this|your pack) (in|to (us|the library))|\breport\b|other students’ packs/i.test(all); };
  check(words.length > 20, `it looks for the ${words.length} sentences of the upload screens, and for other words like them`);
  for (const internet of ['online', 'offline']) {
    if (internet === 'offline') down = true;
    asked = []; wrong.length = 0;
    const names = [], dead = [], about = [], open = async () => { await page.reload(); await buttons.first().waitFor(); await page.waitForTimeout(400); };
    await open();
    for (let i = 0, n = await buttons.count(); i < n; i++) {
      await open(); questions = 0;
      const name = (await buttons.nth(i).getAttribute('aria-label')) ?? await buttons.nth(i).innerText(), before = await main.innerHTML();
      await buttons.nth(i).click(); names.push(name);
      await page.waitForFunction((b) => document.querySelector('main').innerHTML !== b, before, { timeout: 2000 }).catch(() => { if (!questions) dead.push(name); });
      await page.waitForTimeout(200);
      if (await uploads()) about.push(name);
    }
    for (const way of [['Pack library', 'Find my class'], ['Make a pack', 'Start a new pack']]) { // one step further, to where a button for uploads would be
      await open(); for (const name of way) await main.getByRole('button', { name }).click();
      if (/class/.test(way[1])) await main.getByRole('combobox').first().selectOption({ index: 1 });
      await page.waitForTimeout(300); if (await uploads()) about.push(way[1]);
    }
    // A pack the student made, on the screen that shares it: that is where the button for sending it would be.
    await open(); await main.getByRole('button', { name: 'Make a pack' }).click(); await main.getByRole('button', { name: 'Start a new pack' }).click();
    for (const [box, text] of [['Title', `Cells ${internet}`], ['Subject', 'Biology'], ['Heading', 'A cell'], ['Text', 'It is alive.']]) await main.getByRole('textbox', { name: box, exact: true }).first().fill(text);
    await page.waitForTimeout(450); await main.getByRole('button', { name: 'Make the pack' }).click(); await main.getByRole('heading', { name: 'Share this pack' }).waitFor(); await page.waitForTimeout(400);
    if (await uploads()) about.push('Share, for a pack made here');
    check(names.length > 4 && !dead.length && !about.length, `${internet}, each of the ${names.length} buttons on the first screen works, and none leads to uploads: ${JSON.stringify([dead, about])}`);
    const more = ours();
    check(!more.length && !elsewhere.length, `${internet}, opening every screen asks the internet for nothing: ${JSON.stringify([...more, ...elsewhere])}`);
    check(!wrong.length, `${internet}, there are no errors: ${JSON.stringify(wrong).slice(0, 300)}`);
    if (internet === 'offline') break;
    await open(); await page.getByRole('button', { name: 'Pack library' }).click();
    asked = []; await main.getByRole('button', { name: /^Download/ }).first().click(); await page.waitForFunction(() => !document.querySelector('[aria-disabled=true]')); await page.waitForTimeout(300);
    check(ours().length === 1 && /^GET \/packs\/[\w-]+\.studypack$/.test(ours()[0]) && !elsewhere.length, `a download is one request, for that pack: ${JSON.stringify(asked)}`);
  }
} finally { await browser.close(); await server.close().catch(() => {}); }
console.log(process.exitCode ? 'Some checks failed.' : 'All passed.');
