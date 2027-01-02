// A phone closes a page when its memory is low, and a student goes back to the lesson to look something up. Either way the
// quiz carries on where it was. This uses the built app, with real reloads and a browser that is really closed.
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { noTestPack } from './no-test-pack.mjs';
import { calm, press, secondTap } from './taps.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const PORT = 5182, SITE = `http://localhost:${PORT}/`, FOLDER = 'node_modules/.place-test', { SHOTS } = process.env;
// The pack that comes with the app.
const { questions } = JSON.parse(readFileSync('content/percentages.json', 'utf8')), N = questions.length;
rmSync(FOLDER, { recursive: true, force: true });
process.env.NODE_ENV = 'production';
await build({ logLevel: 'error', build: { outDir: `${FOLDER}/site`, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: `${FOLDER}/site` }, preview: { port: PORT, strictPort: true } });

const errors = [], shared = await chromium.launch(exe);
// With a folder, it is a browser of its own that can be closed and opened again. The rest share one, because Chrome
// sometimes does not start when many are opened at once.
async function openApp(folder, options = {}) {
  const size = { viewport: { width: 320, height: 568 }, ...options };
  const phone = await noTestPack(await (folder ? chromium.launchPersistentContext(`${FOLDER}/${folder}`, { ...exe, ...size }) : shared.newContext(size)));
  phone.setDefaultTimeout(5000);
  const page = await phone.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(SITE);
  return { phone, page };
}
const main = (page) => page.locator('main'), words = async (page) => (await main(page).innerText()).replace(/\s+/g, ' ');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const quiz = async (page) => { await page.getByRole('button', { name: /^Start quiz/ }).first().click(); await page.getByRole('button', { name: 'Back to lesson' }).waitFor(); };
const asked = (page) => page.locator('.choice').first().waitFor().then(() => page.locator('section h1').innerText()).then((text) => text.replace(/\u00a0/g, ' ')); // the app draws some spaces so that a line cannot break there
const at = (prompt) => questions.findIndex((q) => q.prompt === prompt);
// Answers the question on the screen, and waits until it is marked.
async function reply(page, right) {
  const q = questions[at(await asked(page))];
  await calm(page);
  await page.locator('.choice').nth(right ? q.answer : (q.answer + 1) % q.choices.length).click();
  await page.locator('.feedback').waitFor();
}
const onward = (page) => press(page, page.locator('.feedback + .main'));
const offer = 'Carry on where you stopped?';
const offered = (page) => page.getByRole('heading', { name: offer }).waitFor().then(() => true, () => false);

async function closing() {
  let { phone, page } = await openApp('phone');
  await page.getByText('Works offline').waitFor();
  await quiz(page);
  check(await asked(page) === questions[0].prompt && !(await words(page)).includes(offer), 'the first time, the quiz starts at once');
  await page.reload(); await quiz(page);
  check(await asked(page) === questions[0].prompt, 'after leaving with nothing answered, it starts at once too');

  await reply(page, true); await onward(page); await reply(page, false);
  await page.reload(); await quiz(page); // the wrong answer is on the screen, and was never read
  check(await offered(page) && (await words(page)).includes(`1 of ${N} done`), `after a reload it offers to carry on, and says how far they were: ${await words(page)}`);
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main button')].every((b) => b.getBoundingClientRect().bottom <= innerHeight));
  check(fits, 'the whole offer fits on the smallest phone');
  const gap = await page.evaluate(() => { const [a, b] = [...document.querySelectorAll('.result button')].map((el) => el.getBoundingClientRect()); return b.top - a.bottom; });
  check(gap >= 8, `the two answers are far enough apart for a thumb: ${gap} px`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/place-320-offer.png` });
  await press(page, button(page, 'Carry on'));
  check(await asked(page) === questions[2].prompt && (await words(page)).includes(`1 of ${N} done`), 'it carries on with the next question');
  check(await page.evaluate(() => document.activeElement.tagName) === 'MAIN', 'a keyboard or a screen reader is moved to the question');

  await reply(page, true); await press(page, button(page, 'Back to lesson')); await button(page, 'Start quiz').click();
  check(await offered(page) && (await words(page)).includes(`2 of ${N} done`), 'going back to the lesson keeps the place too');
  await phone.setOffline(true); await phone.close();

  ({ phone, page } = await openApp('phone')); await phone.setOffline(true); await page.reload();
  await quiz(page); await offered(page); await press(page, button(page, 'Carry on'));
  check(await asked(page) === questions[3].prompt, 'the browser was closed, there is no internet, and it still carries on');
  for (let i = 3; i < N; i++) { await reply(page, true); await onward(page); }
  check(await asked(page) === questions[1].prompt, 'the question they missed before comes back at the end');
  await reply(page, true); await onward(page);
  const end = await words(page);
  check(end.includes(`${N - 1} of ${N} right on the first try`) && end.includes('You can try 1 missed question again tomorrow.'), `the score is the same as without stopping: ${end}`);
  await page.reload(); await quiz(page);
  check(await asked(page) === questions[0].prompt, 'after the end, the next quiz starts from the beginning');

  await reply(page, true); await page.reload(); await quiz(page); await offered(page);
  await press(page, button(page, 'Start again'));
  check(await asked(page) === questions[0].prompt && (await words(page)).includes(`0 of ${N} done`), 'Start again begins a new round');
  await phone.close();
}

// A question missed yesterday and right today was remembered. The end of the quiz and the list of packs must agree on that.
async function nextDay() {
  const { phone, page } = await openApp(''), again = page.getByRole('button', { name: /^Try \d+ questions? again/ });
  await quiz(page); await reply(page, false); await onward(page); await reply(page, true);
  await page.addInitScript(() => { const real = Date.now; Date.now = () => real() + 26 * 3_600_000; }); await page.goto(SITE);
  check(await again.first().waitFor().then(() => true, () => false), 'the next day, the list offers the missed question again');
  await page.locator('.open').first().click(); await button(page, 'Start quiz').click(); await offered(page); await press(page, button(page, 'Carry on')); // from the lesson, because the list now offers the missed question
  for (let i = 2; i < N; i++) { await reply(page, true); await onward(page); }
  check(await asked(page) === questions[0].prompt, 'the quiz carried on the next day still asks it at the end'); await reply(page, true); await onward(page);
  const end = await words(page); await page.goto(SITE); await page.locator('main li button').first().waitFor(); await page.waitForTimeout(300);
  check(end.includes(`${N - 1} of ${N} right on the first try`) && !end.includes('tomorrow') && !await again.count(), `it was remembered, so the end does not promise it for tomorrow, and the list does not ask it today: ${end}`);
  await phone.close();
}

// A finger that taps twice, 120 ms apart, on the same spot.
async function finger() {
  const { phone, page } = await openApp('', { hasTouch: true, isMobile: true });
  await quiz(page); await reply(page, true); await page.reload(); await quiz(page); await offered(page);
  const b = await button(page, 'Carry on').boundingBox(); await calm(page);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(120); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await asked(page); await page.waitForTimeout(400);
  check(await page.locator('.feedback, [aria-pressed=true]').count() === 0, 'a double tap on Carry on does not answer the next question');
  await phone.close();
}

// The same on a slow phone, everywhere a new screen of the quiz appears under the finger.
async function busy() {
  const ready = (page) => page.locator('main li button').first().waitFor(), answered = (page) => page.locator('.feedback').count();
  const stopped = async (page) => { await ready(page); await quiz(page); await reply(page, true); await page.reload(); await ready(page); await quiz(page); await offered(page); };
  const steps = { // what is pressed, what then appears, and what the second tap must not do
    'Start a quiz, on the home screen': { before: ready, first: '.hero .main', then: '.choice', harm: answered },
    'Start quiz, in the lesson': { before: async (page) => { await ready(page); await quiz(page); await asked(page); await calm(page); await button(page, 'Back to lesson').click(); await page.locator('article h1').waitFor(); }, first: 'main > button.main', then: '.choice', harm: answered },
    'a choice': { before: async (page) => { await ready(page); await quiz(page); await asked(page); }, first: '.choice', then: '.feedback + .main', harm: async (page) => !await answered(page) },
    'Next question': { before: async (page) => { await ready(page); await quiz(page); await reply(page, true); }, first: '.feedback + .main', then: '.choice[aria-disabled=false]', harm: answered },
    'Carry on': { before: stopped, first: '.result .main', then: '.choice', harm: answered },
    'Start again': { before: stopped, first: '.result .again', then: '.choice', harm: answered },
  };
  async function once(name, how, tries = 5) {
    const { before, first, then, harm } = steps[name], { phone, page } = await openApp('', how.finger ? { hasTouch: true, isMobile: true } : {});
    await before(page); await calm(page);
    const second = await secondTap(page, { first, then, ...how });
    if (!second.made && tries > 1) { await phone.close(); return once(name, how, tries - 1); }
    check(second.made && !await harm(page), `${second.name} on ${name} does nothing`);
    await calm(page); await second.tap(); await page.waitForTimeout(300);
    check(await harm(page), `and once the new button has been there for a moment, it works (${name})`);
    await phone.close();
  }
  for (const name of Object.keys(steps)) await Promise.all([{ freeze: 700, apart: 550, finger: true }, { freeze: 700, apart: 150 }, { slower: 6, apart: 300 }].map((how) => once(name, how)));
}

// The guard must never stop a keyboard or a screen reader, which presses a button with a click of its own.
async function otherWays() {
  for (const [how, push] of [['Enter', (at) => at.press('Enter')], ['Space', (at) => at.press('Space')], ['a click made by a screen reader', (at) => at.evaluate((el) => el.click())]]) {
    const { phone, page } = await openApp('');
    await quiz(page); const first = await asked(page);
    await calm(page); await push(page.locator('.choice').first()); await page.locator('.feedback').waitFor();
    await calm(page); await push(page.locator('.feedback + .main')); await page.waitForTimeout(100);
    check(await asked(page) !== first, `${how} still answers, and goes on`);
    await phone.close();
  }
}

// Two tabs with one quiz. Each question is asked and counted once in the round that ends.
async function tabs() {
  const { phone, page } = await openApp('');
  await quiz(page); await reply(page, true); await onward(page);
  const other = await phone.newPage(); await other.goto(SITE); await quiz(other); await offered(other); await press(other, button(other, 'Carry on'));
  await reply(page, true); await reply(other, true); // the same question, in both
  await page.reload(); await quiz(page); await offered(page);
  check((await words(page)).includes(`2 of ${N} done`), `the same question answered in two tabs counts once: ${await words(page)}`);
  await phone.close();
}

// In another window, a different pack takes the place of the one that is open here. The title must be the title of the questions.
async function replaced() {
  const { phone, page } = await openApp(''), home = page.locator('main li button').first(); await home.waitFor();
  const other = await phone.newPage(); await other.goto(SITE); await other.locator('main li button').first().waitFor();
  const pack = JSON.parse(readFileSync('content/percentages.json', 'utf8')), one = (title) => ({ ...pack, title, lesson: [{ heading: 'H', body: `About ${title}.` }], questions: [{ ...questions[0], prompt: `What is ${title}?` }] });
  const put = (p) => other.evaluate(([p, bytes]) => new Promise((done, fail) => {
    const opening = indexedDB.open('studypack'); opening.onerror = fail;
    opening.onsuccess = () => { const t = opening.result.transaction('packs', 'readwrite'), all = t.objectStore('packs'), get = all.get(p.id); get.onsuccess = () => all.put({ ...get.result, title: p.title, bytes: new Uint8Array(bytes) }); t.oncomplete = () => { opening.result.close(); done(); }; t.onerror = fail; };
  }), [p, [...gzipSync(JSON.stringify(p))]]);
  const together = async (name, title, before) => { await page.locator('#question, section h1').first().waitFor(); await page.waitForTimeout(300); const now = await words(page); check(now.includes(title) && !now.includes(before) && !now.includes(pack.title), `${name}: after another pack took its place, everything on the screen is from ${title}: ${now}`); };
  await page.locator('.open').first().click(); await page.locator('article h1').waitFor();
  await put(one('Tides')); await press(page, button(page, 'Start quiz')); await together('the quiz', 'Tides', pack.title);
  await press(page, button(page, 'Back to lesson')); await page.locator('article h1').waitFor(); await page.waitForTimeout(300); check((await words(page)).includes('About Tides.'), 'and the lesson is the new one too');
  await put(one('Winds')); await press(page, page.locator('.pair button').nth(0)); await together('active recall', 'Winds', 'Tides'); await press(page, button(page, 'Back to lesson'));
  await put(one('Rocks')); await press(page, page.locator('.pair button').nth(1)); await together('the game', 'Rocks', 'Winds');
  await press(page, page.locator('.start .main')); await press(page, page.locator('.choice').nth(questions[0].answer)); await press(page, page.locator('.sure button').first()); await press(page, page.locator('.feedback + .main')); await page.locator('.result .total').waitFor();
  await put(one('Stars')); await press(page, page.locator('.result .main')); await page.waitForTimeout(500); await press(page, button(page, 'Back to lesson')); await page.waitForTimeout(300); check((await words(page)).includes('About Stars.'), 'after Play again and back, the lesson is the newest one');
  await phone.close();
}

// The offer in the other languages, on the smallest phone.
async function languages() {
  await Promise.all([['es', 'es-MX', 'Empezar de nuevo'], ['it', 'it-IT', 'Ricomincia da capo'], ['hi', 'hi-IN', 'शुरू से करें']].map(async ([name, locale, again]) => {
    const { phone, page } = await openApp('', { locale });
    const open = async () => { await page.locator('main li button').first().waitFor(); await page.locator('.hero .main').click(); };
    await open(); await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor();
    await page.reload(); await open(); await page.locator('.result .again').waitFor();
    const seen = await words(page), fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main h1, main p, main button')].every((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight));
    check(seen.includes(again) && !/carry on|start again|back to/i.test(seen) && fits, `${name}: the offer is translated, and all of it fits: ${seen}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/place-320-offer-${name}.png` });
    await press(page, page.locator('.result .main')); await page.locator('.choice').first().waitFor();
    check(await page.locator('.result').count() === 0, `${name}: carrying on goes to a question`);
    await phone.close();
  }));
}

await Promise.all(Object.entries({ closing, nextDay, finger, busy, otherWays, tabs, replaced, languages }).filter(([name]) => !process.env.PART || name === process.env.PART).map(([name, run]) => run().catch((e) => check(false, `${name} stopped: ${String(e.message).split('\n')[0]} ${/place\.mjs:\d+/.exec(e.stack ?? '')?.[0] ?? ''}`))));
check(!errors.length, `no errors in the page ${errors.join(', ')}`);
await shared.close(); await server.close();
process.exit();
