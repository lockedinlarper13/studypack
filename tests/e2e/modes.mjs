// The two other ways to practice, opened from the lesson the way a student does: by finger on a small phone with no
// internet, by keyboard on a laptop, and in each language. play.mjs tests the two screens themselves.
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import { packFromDraft } from '../../src/packs/make.ts';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs';
import { textSize } from './text-size.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const PORT = 5181, SITE = `http://localhost:${PORT}/`, FOLDER = 'node_modules/.modes-test', { SHOTS } = process.env;
const { questions, title } = JSON.parse(readFileSync('content/percentages.json', 'utf8'));
rmSync(FOLDER, { recursive: true, force: true });
process.env.NODE_ENV = 'production';
await build({ logLevel: 'error', build: { outDir: `${FOLDER}/site`, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: `${FOLDER}/site` }, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch(exe);

const errors = [];
async function openLesson(options = {}) {
  const phone = await noTestPack(await browser.newContext({ locale: 'en-GB', viewport: { width: 320, height: 568 }, ...options }));
  phone.setDefaultTimeout(5000);
  const page = await phone.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(SITE);
  await page.locator('main li button').first().waitFor(); // until the packs are there, the main button is another one
  await page.locator('.hero .main').click(); // the quiz, whatever the language
  await page.locator('.choice').first().waitFor();
  await press(page, page.locator('section > button:last-child'));
  await page.locator('article h1').waitFor();
  return { phone, page };
}
const words = async (page) => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
const calm = (page) => page.waitForTimeout(600); // after the screen changes, taps and keys do nothing for a moment
const tap = async (page, name) => { await calm(page); await page.getByRole('button', { name, exact: true }).last().click(); }; // the last one: two of them are at the top of the lesson too
const key = async (page, name) => { await calm(page); await page.keyboard.press(name); };
const focus = (page) => page.evaluate(() => document.activeElement?.innerText?.replace(/\u00a0/g, ' ') || document.activeElement?.id || document.activeElement?.tagName);
const onMain = (page) => page.evaluate(() => document.activeElement === document.querySelector('main'));
const atTop = (page) => page.evaluate(() => scrollY === 0);
const inLesson = (page) => page.locator('article h1').waitFor().then(() => true, () => false);
const right = async (page) => { const asked = (await page.locator('#question').innerText()).replace(/\u00a0/g, ' '); return questions.find((q) => q.prompt === asked); };

async function finger() {
  const { phone, page } = await openLesson();
  await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(500);
  await phone.setOffline(true);
  const all = await page.locator('main > button, main > .pair button').evaluateAll((list) => list.map((el) => { const b = el.getBoundingClientRect(); return { text: el.innerText, main: el.classList.contains('main'), top: b.top, bottom: b.bottom, width: b.width, height: b.height }; }));
  check(all.map((b) => b.text).join() === 'Start quiz,Answer from memory,Play the game' && all.map((b) => b.main).join() === 'true,false,false', `three ways to practice, and the quiz is the main one: ${all.map((b) => b.text)}`);
  check(all.every((b, i) => b.height >= 44 && b.width === all[0].width && (!i || b.top - all[i - 1].bottom >= 8)), `each is large enough for a thumb, with room between them: ${JSON.stringify(all.map((b) => [b.width, b.height]))}`);

  // Near the top, so that nobody has to read to the end to find them. But the lesson itself comes first.
  const near = page.locator('article .ways button'), first = await near.evaluateAll((list) => list.map((el) => { const b = el.getBoundingClientRect(); return { text: el.innerText, top: b.top, bottom: b.bottom, left: b.left, right: b.right }; }));
  check(first.map((b) => b.text).join() === 'Answer from memory,Play the game', `the two others are near the top too: ${first.map((b) => b.text)}`);
  check(first.length === 2 && first.every((b) => b.bottom - b.top >= 44) && (first[1].left - first[0].right >= 8 || first[1].top - first[0].bottom >= 8), `each is large enough for a thumb there, with room between them: ${JSON.stringify(first)}`);
  for (const [i, opened] of [[0, '#typed'], [1, '.start .main']]) { await calm(page); await near.nth(i).click(); await page.locator(opened).waitFor(); await tap(page, 'Back to lesson'); await page.locator('article h1').waitFor(); }
  check(await atTop(page), 'and both open from there with no internet, and lead back');

  await tap(page, 'Answer from memory');
  await page.locator('#typed').waitFor();
  check(await page.locator('.choice').count() === 0 && (await words(page)).includes(questions[0].prompt) && await atTop(page), 'answering from memory opens with no internet, at the top, and shows no choices');
  await tap(page, 'I don’t know'); await page.locator('.feedback').waitFor();
  await tap(page, 'Back to lesson');
  check(await inLesson(page) && await atTop(page) && (await words(page)).includes(title), 'Back to lesson leaves it, and shows the lesson from the top');

  await tap(page, 'Play the game'); await tap(page, 'Start the game'); await page.locator('.choice').first().waitFor();
  check((await words(page)).includes(`0 of ${questions.length} done`), 'the game opens with no internet');
  await calm(page); await page.locator('.choice').first().click(); await calm(page); await page.locator('.sure button').last().click(); await page.locator('.feedback').waitFor();
  await tap(page, 'Back to lesson');
  check(await inLesson(page) && await atTop(page), 'Back to lesson leaves the game too');

  await tap(page, 'Start quiz'); await page.locator('.choice').first().waitFor();
  check(await page.locator('.sure, #typed').count() === 0 && (await words(page)).includes(`0 of ${questions.length} done`), 'the quiz still opens, and starts at its own beginning');
  await phone.close();
}

async function keyboard() {
  const { phone, page } = await openLesson({ viewport: { width: 1280, height: 800 } });
  const tab = async (until) => { for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); if ((await focus(page)).startsWith(until)) return true; } return false; };
  check(await tab('Answer from memory') && await tab('Play the game') && await tab('Start quiz') && await tab('Answer from memory') && await tab('Play the game'), 'keyboard: Tab reaches the two near the top, and after the lesson the quiz and the two others');
  await page.keyboard.press('Shift+Tab'); await key(page, 'Enter'); await page.locator('#typed').waitFor();
  check(await onMain(page), 'keyboard: opening one starts at the top of its page, so a screen reader reads it from there');
  check(await tab('typed'), 'keyboard: Tab reaches the answer box');
  const q = await right(page);
  await page.keyboard.type(q.choices[q.answer]); await key(page, 'Enter'); await page.locator('.feedback').waitFor();
  await tab('Back to lesson'); await key(page, 'Enter');
  check(await inLesson(page) && await onMain(page), 'keyboard: the way back starts at the top of the lesson');

  await tab('Play the game'); await key(page, 'Enter'); await page.locator('.result h1').waitFor();
  await tab('Start the game'); await key(page, 'Enter');
  for (let i = 0; i < questions.length; i++) {
    const it = await right(page);
    await tab(it.choices[it.answer]); await key(page, 'Space'); await tab('Sure'); await key(page, 'Enter'); await page.locator('.feedback').waitFor(); await key(page, 'Enter');
  }
  await page.locator('.result h1').waitFor();
  check((await words(page)).includes(`You got all ${questions.length} questions right on the first try!`), `keyboard: a whole game from the lesson: ${await words(page)}`);
  await tab('Back to lesson'); await key(page, 'Enter');
  check(await inLesson(page) && await onMain(page), 'keyboard: and back to the lesson');
  if (SHOTS) { await page.locator('.pair').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/lesson-laptop.png` }); }
  await phone.close();
}

async function languages() {
  const seen = new Map();
  await Promise.all(['en-GB', 'es-MX', 'it-IT', 'hi-IN'].map(async (locale) => {
    const { phone, page } = await openLesson({ locale });
    const pair = page.locator('main > .pair button'); await pair.first().waitFor();
    seen.set(locale, await pair.allInnerTexts());
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main button')].every((el) => el.scrollWidth <= el.clientWidth + 1)), `${locale}: the buttons fit at 320 pixels: ${seen.get(locale).join(', ')}`);
    // The start of the lesson stays in sight above and below them, on the smallest phone.
    const top = await page.evaluate(() => {
      const ways = [...document.querySelectorAll('article .ways button')], p = document.querySelector('article section p'), box = (el) => el.getBoundingClientRect();
      return { words: ways.map((el) => el.innerText), in: ways.map((el) => el.closest('[lang]').lang), under: ways.length && box(ways[0]).top >= box(document.querySelector('article h1')).bottom && box(ways[0]).bottom <= box(document.querySelector('article h2')).top, lines: Math.floor((innerHeight - box(p).top) / parseFloat(getComputedStyle(p).lineHeight)) };
    });
    check(top.words.join() === seen.get(locale).join() && top.in.every((l) => l === locale.slice(0, 2)) && top.under && top.lines >= 1, `${locale}: near the top, with the same words, between the title and the lesson, and the lesson still starts on the first screen: ${JSON.stringify(top)}`);
    const quiz = await page.locator('main > button').innerText();
    check(/quiz|cuestionario|क्विज़/i.test(quiz), `${locale}: the main button says that it is the quiz: ${quiz}`);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/lesson-${locale.slice(0, 2)}.png` });
    await calm(page); await pair.first().click(); await page.locator('#typed').waitFor(); await calm(page); await page.locator('.back-to-lesson').click(); await page.locator('article h1').waitFor();
    await calm(page); await pair.last().click(); await page.locator('.result .main').waitFor(); await calm(page); await page.locator('.back-to-lesson').click();
    check(await inLesson(page), `${locale}: there and back works for both`);
    await phone.close();
  }));
  check(new Set([...seen.values()].flat()).size === 8, 'each language has its own words for them');
}

// A long question, as many real ones are. On a phone, the page has to move to show what comes after it.
const LONG = {
  title: 'Long questions', subject: 'Chemistry', language: 'en', lesson: [{ heading: 'Atoms', body: 'The number of protons tells you the element.' }],
  questions: [1, 2].map((n) => ({
    prompt: `Atom ${n} has 7 protons, 8 neutrons and 7 electrons. The atomic number of nitrogen is 7, of oxygen 8, and of phosphorus 15. Which element is it?`, choices: ['Oxygen', 'Nitrogen', 'Phosphorus'], answer: 1,
    explanation: 'Only the number of protons tells you the element. There are 7 protons, so this is nitrogen. The 8 neutrons do not make it oxygen. 15 is the mass number, not the atomic number.',
  })),
};
// The words on the screen that something else lies on top of.
const covered = (page) => page.evaluate(() => {
  const found = new Set(), words = document.createTreeWalker(document.querySelector('main section'), NodeFilter.SHOW_TEXT);
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const range = document.createRange(); range.selectNodeContents(n);
    for (const b of range.getClientRects()) for (const x of [b.left + 2, (b.left + b.right) / 2, b.right - 2]) for (const y of [b.top + b.height * .3, b.top + b.height * .7]) {
      if (b.width < 4 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(Math.floor(x), Math.floor(y)); // whole pixels, or the browser rounds the last one up and looks below the screen
      if (!n.parentElement.contains(top) && !top?.contains(n)) found.add(`“${n.data.slice(0, 30)}” under ${top?.closest('[class]')?.className ?? top?.tagName}`);
    }
  }
  return [...found];
});
const sees = (page, what) => page.locator(what).first().evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.top + Math.min(b.height, 24) <= innerHeight; });

async function uncovered() {
  const file = { name: 'long.studypack', mimeType: 'application/gzip', buffer: Buffer.from(await packFromDraft(LONG, 'en')) };
  for (const [width, height] of [[320, 568], [390, 844]]) for (const size of [100, 200]) {
    const { phone, page } = await openLesson({ viewport: { width, height } }), where = `${width} x ${height}, text at ${size}%`, bad = [], unseen = [];
    await press(page, page.locator('header .back')); await tap(page, 'Receive a pack'); await page.locator('input[type=file]').setInputFiles(file);
    await tap(page, `Open ${LONG.title}`); await page.locator('article h1').waitFor(); await textSize(page, size);
    const look = async (when) => { await page.waitForTimeout(150); const now = await covered(page); if (now.length) bad.push(`${when}: ${now.join(', ')}`); if (SHOTS) await page.screenshot({ path: `${SHOTS}/covered-${width}-${size}-${when.replace(/\W+/g, '-')}.png` }); };
    // Looks again after the student has gone back up to read the question.
    const both = async (when) => { await look(when); await page.locator('section h1').evaluate((el) => el.scrollIntoView({ block: 'start' })); await look(`${when}, back at the question`); };
    for (const way of ['Start quiz', 'Answer from memory', 'Play the game']) {
      await tap(page, way); if (way === 'Play the game') await tap(page, 'Start the game');
      for (const turn of [1, 2]) {
        await page.locator(way === 'Answer from memory' ? '#typed' : '.choice').first().waitFor(); await look(`${way} ${turn}, asked`);
        if (way === 'Answer from memory') await tap(page, 'I don’t know'); else { await calm(page); await page.locator('.choice').first().click(); }
        if (way === 'Play the game') { await both(`${way} ${turn}, chosen`); await calm(page); await page.locator('.sure button').first().click(); }
        await page.locator('.feedback').waitFor(); await page.waitForTimeout(150); if (way === 'Play the game' && !await sees(page, '.feedback')) unseen.push(`${way} ${turn}`);
        await both(`${way} ${turn}, answered`); if (turn === 1) await tap(page, 'Next question');
      }
      await tap(page, 'Back to lesson'); await page.locator('article h1').waitFor();
    }
    check(!bad.length, `${where}: nothing lies on top of the words, in the quiz, in active recall and in the game${bad.length ? `: ${bad.join(' | ')}` : ''}`);
    check(!unseen.length, `${where}: after an answer in the game, the page shows what it earned ${unseen}`);
    await phone.close();
  }
}

await Promise.all(Object.entries({ uncovered, finger, keyboard, languages }).map(([name, run]) => run().catch((e) => check(false, `${name} stopped: ${String(e.message).split('\n')[0]} ${/modes\.mjs:\d+/.exec(e.stack ?? '')?.[0] ?? ''}`))));
check(!errors.length, `no errors in the page ${errors.join(', ')}`);
await browser.close(); await server.close();
process.exit();
