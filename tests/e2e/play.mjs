// Active recall and the game, used the way a student does: by hand, by keyboard, at 320 pixels and with no internet.
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { letters } from './letters.mjs';
import { playApp } from './play-app.mjs';
import { secondTap } from './taps.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const PORT = 5184, FOLDER = 'node_modules/.play-test', SHOTS = process.env.SHOTS;

const q = (prompt, choices, answer, explanation) => ({ prompt, choices, answer, explanation, reviewed: false });
const QUESTIONS = [
  q('What is 9 + 8?', ['16', '17', '18', '98'], 1, 'Nine and eight make seventeen.'),
  q('What do plants need from the air to make sugar?', ['Oxygen', 'Carbon dioxide', 'Nitrogen'], 1, 'Leaves take in carbon dioxide.'),
  q('Why does the Moon shine?', ['It is hot', 'It reflects light from the Sun', 'It burns gas'], 1, 'The Moon makes no light of its own.'),
  q('Which of these is a planet?', ['The Moon', 'Mars', 'The Sun'], 1, 'Mars goes round the Sun.'),
];
const starter = { formatVersion: 2, id: 'percentages', title: 'Practice pack', language: 'en', subject: 'Science', level: 'Year 7', edition: 1, sources: [], lesson: [{ heading: 'Start', body: 'Read this.' }], questions: QUESTIONS };
const own = { name: 'own-pack', enforce: 'pre', load(id) { if (/\/content\/percentages\.json$/.test(id)) return JSON.stringify(starter); } };
await build({ plugins: [own, playApp], logLevel: 'error', build: { outDir: FOLDER, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: FOLDER }, preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch(exe);

// `offline` saves the app on the device first, as a real phone does, and then turns the internet off.
async function start({ offline = false, realTime = false, ...options } = {}) {
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 320, height: 640 }, serviceWorkers: offline ? 'allow' : 'block', reducedMotion: 'reduce', ...options }), page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.errors = [];
  page.realTime = realTime;
  if (!realTime) await page.clock.install();
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/`);
  if (offline) {
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
    await page.context().setOffline(true);
    await page.reload();
  }
  await page.locator('[data-go=recall]').first().waitFor();
  return page;
}
const go = async (page, where) => { await tap(page.locator(`[data-go=${where}]`).first()); await page.locator('section h1').first().waitFor(); };
// After the screen changes, taps do nothing for a moment. Moving the page's clock on saves waiting for it each time.
// A page in real time must never touch that clock, because it also changes the times of the taps.
const calm = (page) => page.realTime ? page.waitForTimeout(600) : page.clock.runFor(500);
const tap = async (at, times = 1) => { await at.waitFor(); await calm(at.page()); await (times === 2 ? at.dblclick() : at.click()); };
const key = async (page, name) => { await calm(page); await page.keyboard.press(name); };
const press = (page, name) => tap(page.getByRole('button', { name, exact: true }));
// Two taps on the same spot, as an impatient finger does. In real time. Each tap carries the time it was made. Otherwise a
// busy computer sends the second one late: once "300 ms" was 550, and then the app is right to take it.
const twice = async (page, at, apart) => {
  await at.scrollIntoViewIfNeeded(); const b = await at.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.waitForTimeout(600);
  const phone = await page.context().newCDPSession(page), first = Date.now() / 1000;
  const made = (timestamp) => Promise.all(['mousePressed', 'mouseReleased'].map((type) => phone.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, timestamp })));
  await made(first); await page.waitForTimeout(apart); await made(first + apart / 1000); await phone.detach(); await page.waitForTimeout(500);
};
const inSight = (page, ...selectors) => page.evaluate((all) => all.every((q) => { const el = document.querySelector(q), b = el?.getBoundingClientRect(); return b && b.top >= 0 && b.top + Math.min(b.height, 24) <= innerHeight && (() => { const hit = document.elementFromPoint(b.left + 6, b.top + 8); return el.contains(hit) || hit?.contains(el); })(); }), selectors);
const prompt = async (page) => { await page.locator('#question').waitFor(); return (await page.locator('#question').innerText()).replace(/\u00a0/g, ' '); }; // the app draws some spaces so that a line cannot break there
const text = (page) => page.locator('main').innerText();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const focus = (page) => page.evaluate(() => document.activeElement?.innerText || document.activeElement?.id || document.activeElement?.tagName);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };
const FIRST = 'Only your first game with this pack each day can set a best score. If you stop early, the points you have so far still count.';
const party = (page) => page.locator('.tiger.complete').count();
const right = (p) => QUESTIONS.find((x) => x.prompt === p);

{
  // ---- Active recall ----
  async function recall() {
    const page = await start({ offline: true });
    await go(page, 'recall');
    check(await prompt(page) === QUESTIONS[0].prompt && !(await text(page)).includes('98'), 'recall: the question comes without its choices');
    check((await text(page)).includes('0 of 3 done'), 'recall: a question that needs its choices is left out');
    await shot(page, 'recall-1-question');
    await press(page, 'Check');
    check(await page.getByRole('alert').isVisible() && (await text(page)).includes('0 of 3') && await focus(page) === 'typed', 'recall: Check with nothing written asks for an answer, and shows nothing');
    await page.locator('#typed').fill('17');
    await key(page, 'Enter');
    await page.getByText('Correct!').waitFor();
    check(await focus(page) === 'Next question', 'recall: after a right number, Enter goes on');
    await key(page, 'Enter');

    check(await prompt(page) === QUESTIONS[1].prompt && await page.locator('#typed').inputValue() === '', 'recall: then the next question, with an empty box');
    await page.locator('#typed').fill('dioxide gas'); await press(page, 'Check');
    await page.getByText('Did you know it?').waitFor();
    let now = await text(page);
    check(now.includes('dioxide gas') && now.includes('Carbon dioxide') && /Also in the right answer:\s*Carbon/.test(now), 'recall: words are shown next to the right answer, with the word that is missing');
    check(!/wrong|incorrect|not right|✗/i.test(now) && await page.locator('.bad').count() === 0, 'recall: it never says that an answer in words is wrong');
    check((await page.locator('.marks button').allInnerTexts()).map((x) => x.split('\n')[0]).join() === 'I knew it,Partly,Not yet', 'recall: three clear ways to say how it went');
    check((await focus(page)).startsWith('Did you know it?'), 'recall: a screen reader goes on to the question about it');
    check(await fits(page), 'recall: the comparison fits 320 pixels');
    await shot(page, 'recall-2-compare');
    await tap(page.getByRole('button', { name: /^Partly/ }), 2);
    await page.locator('.note').waitFor();
    check(await prompt(page) === QUESTIONS[2].prompt && (await text(page)).includes('The question before this one comes back'), 'recall: Partly goes on, and says that the question comes back');
    check((await text(page)).includes('1 of 3 done'), 'recall: a double tap marks one question, not two');

    await press(page, 'Show the choices');
    await page.locator('.choice').first().waitFor();
    check(await page.locator('.choice').count() === 3 && await page.locator('#typed').count() === 0, 'recall: the choices are always one tap away');
    await shot(page, 'recall-3-choices');
    await tap(page.locator('.choice').nth(1));
    await page.getByText('Right, with the choices. It comes back once without them.').waitFor();
    await press(page, 'Next question');

    check(await prompt(page) === QUESTIONS[1].prompt, 'recall: the one that was Partly is back');
    await press(page, 'I don’t know');
    await page.getByText('The right answer:').waitFor();
    now = await text(page);
    check(now.includes('Carbon dioxide') && now.includes('comes back') && !/wrong|incorrect/i.test(now) && !now.includes('You wrote'), 'recall: I don’t know shows the answer kindly');
    await press(page, 'Next question');
    check(await prompt(page) === QUESTIONS[2].prompt && await page.locator('#typed').count() === 1, 'recall: the one that needed its choices is asked again without them');
    await page.locator('#typed').fill('light from the sun bounces off'); await press(page, 'Check'); await tap(page.getByRole('button', { name: /^I knew it/ }));
    await page.locator('#typed').fill('carbon dioxide'); await press(page, 'Check');
    await page.getByText('Correct!').waitFor(); await press(page, 'See score');
    now = await text(page);
    check(now.includes('1 of 3 right on the first try') && now.includes('2 missed questions again tomorrow') && now.includes('1 more question is in the quiz'), `recall: the end says what comes next: ${now.replace(/\s+/g, ' ')}`);
    await shot(page, 'recall-4-end');
    await press(page, 'Try again');
    check((await prompt(page)) === QUESTIONS[0].prompt && (await text(page)).includes('0 of 3 done'), 'recall: Try again starts from the beginning');
    await press(page, 'Back to lesson');
    check(!page.errors.length, `recall: no page errors ${page.errors}`);
    await page.context().close();
  }

  // ---- The game ----
  async function game() {
    const page = await start({ offline: true });
    await go(page, 'game');
    check((await text(page)).includes('Right answer: 3 points if you are sure, 2 if not. Wrong answer: 0 points if you are sure, 1 if not.') && !(await text(page)).includes('Your best'), 'game: one line explains the points before the start');
    check((await text(page)).includes(FIRST) && !(await text(page)).includes('for practice'), 'game: before the first game of the day, it says what stopping early does');
    await shot(page, 'game-1-start');
    await press(page, 'Start the game');
    const total = QUESTIONS.length;
    check(await page.getByRole('button', { name: /^Sure/ }).isDisabled(), 'game: how sure comes after an answer');
    let points = 0, known = 0, seen = [], back = 0;
    // Each question once: right and sure, right but not sure, wrong but not sure, wrong and sure. Then all right.
    for (let turn = 0; turn < 20; turn++) {
      const p = await prompt(page), it = right(p), first = !seen.includes(p);
      const how = first ? [[true, true], [true, false], [false, false], [false, true]][seen.length] : [true, true];
      if (first) seen.push(p); else { back++; check((await text(page)).includes('This one came back. No points now'), 'game: a question that is back says it gives no points'); }
      await tap(page.locator('.choice').nth(how[0] ? it.answer : (it.answer + 1) % it.choices.length));
      check(!/Correct!|right answer/.test(await text(page)), 'game: picking shows nothing yet');
      if (turn === 1) await shot(page, 'game-2-how-sure');
      await tap(page.getByRole('button', { name: how[1] ? /^Sure/ : /^Not sure/ }), 2);
      await page.locator('.feedback').waitFor();
      const before = points;
      if (first) points += how[0] ? (how[1] ? 3 : 2) : how[1] ? 0 : 1;
      if (how[0] && how[1]) known++;
      const now = (await text(page)).replace(/\s+/g, ' ');
      check(now.includes(`Points ${points} ${known} of ${total} done`) && (!first || now.includes(points === before ? '0 points, because you said you were sure.' : `+${points - before} point`)) && await inSight(page, '.feedback', '.feedback strong + p'), `game: ${how[0] ? 'right' : 'wrong'}, ${how[1] ? 'sure' : 'not sure'}: ${points} points, ${known} done`);
      check(await fits(page), 'game: it fits 320 pixels');
      if (turn < 4) await shot(page, `game-3-${how[0] ? 'right' : 'wrong'}-${how[1] ? 'sure' : 'not-sure'}`);
      const end = await page.getByRole('button', { name: 'See score' }).count();
      check(await focus(page) === (end ? 'See score' : 'Next question'), 'game: Enter goes on');
      await key(page, 'Enter');
      if (end) break;
    }
    let now = (await text(page)).replace(/\s+/g, ' ');
    check(back === 3 && now.includes('You got all 4 questions right in the end.') && !/know/i.test(now) && now.includes('6 of 12 points') && now.includes('New best score!') && now.includes('Playing again today is for practice. Your best score can go up again tomorrow.'), `game: the end says what is true after seeing some answers first: ${now}`);
    check(await page.locator('.tiger').count() === 1 && await party(page) === 0, 'game: no big celebration when half the points were missed');
    await shot(page, 'game-4-end');
    await press(page, 'Play again');
    for (let turn = 0; turn < total; turn++) {
      const it = right(await prompt(page));
      if (!turn) check((await text(page)).replace(/\s+/g, ' ').includes('Points 0 Best 6 0 of 4 done'), 'game: Play again starts at once, and shows the score to beat');
      await tap(page.locator('.choice').nth(it.answer)); await tap(page.getByRole('button', { name: /^Sure/ })); await page.locator('.feedback').waitFor(); await key(page, 'Enter');
    }
    now = (await text(page)).replace(/\s+/g, ' ');
    check(now.includes('You got all 4 questions right on the first try!') && now.includes('12 of 12 points') && now.includes('Your best: 6 of 12 points') && !now.includes('New best'), `game: full marks just after seeing every answer do not change the best score: ${now}`);
    await press(page, 'Back to lesson'); await go(page, 'game');
    check((await text(page)).includes('Playing again today is for practice.') && !(await text(page)).includes(FIRST), 'game: a student who comes back the same day is told that before the start instead');
    check(!page.errors.length, `game: no page errors ${page.errors}`);
    await page.context().close();
  }

  // What the first screen promises: a student who stops early keeps the points so far, and later games that day add none.
  async function early() {
    const page = await start();
    const win = async () => { const it = right(await prompt(page)); await tap(page.locator('.choice').nth(it.answer)); await tap(page.getByRole('button', { name: /^Sure/ })); await page.locator('.feedback').waitFor(); };
    await go(page, 'game'); await press(page, 'Start the game'); await win(); await press(page, 'Back to lesson');
    await go(page, 'game');
    check((await text(page)).includes('Your best: 3 of 12 points') && !(await text(page)).includes(FIRST), `game: stopping after one question keeps its points: ${(await text(page)).replace(/\s+/g, ' ')}`);
    await press(page, 'Start the game'); for (let i = 0; i < QUESTIONS.length; i++) { await win(); await key(page, 'Enter'); }
    check((await text(page)).includes('12 of 12 points') && (await text(page)).includes('Your best: 3 of 12 points'), 'game: a perfect second game on the same day does not change the best score');
    await page.clock.fastForward(24 * 3600 * 1000); await press(page, 'Back to lesson'); await go(page, 'game');
    check((await text(page)).includes(FIRST) && !(await text(page)).includes('for practice'), 'game: the next day, the first game counts again, and says so');
    await page.context().close();
  }

  // "You chose:" is only for the choice that was tapped and marked.
  async function chose() {
    const page = await start(), choices = async () => { await press(page, 'Show the choices'); await page.locator('.choice').first().waitFor(); };
    await go(page, 'recall');
    await page.locator('#typed').fill('about twelve'); await choices(); await press(page, 'I don’t know'); await page.getByText('The right answer:').waitFor();
    let now = await text(page);
    check(!now.includes('You chose') && !now.includes('about twelve'), `recall: someone who saw the choices and took none is not told that they chose one: ${now.replace(/\s+/g, ' ')}`);
    await press(page, 'Next question'); await choices(); await calm(page);
    await page.evaluate(() => { const all = document.querySelectorAll('.choice'); all[0].click(); all[2].click(); }); await page.getByText('The right answer:').waitFor();
    now = await text(page);
    check(/You chose:\s*Oxygen/.test(now) && !now.includes('Nitrogen'), `recall: after two quick taps on two choices, it shows the one that was marked: ${now.replace(/\s+/g, ' ')}`);
    await page.context().close();
  }

  // Nobody can beat full marks, so the app must not promise it.
  async function perfect() {
    const page = await start(), MOST = 'Your best score is already the highest possible. Playing again is for practice.', promises = (now) => now.includes('tomorrow') || now.includes(FIRST);
    await go(page, 'game'); await press(page, 'Start the game');
    for (let i = 0; i < QUESTIONS.length; i++) { const it = right(await prompt(page)); await tap(page.locator('.choice').nth(it.answer)); await tap(page.getByRole('button', { name: /^Sure/ })); await page.locator('.feedback').waitFor(); await key(page, 'Enter'); }
    let now = await text(page);
    check(now.includes('12 of 12 points') && now.includes('New best score!') && now.includes(MOST) && !promises(now), `game: after full marks it does not promise a better score: ${now.replace(/\s+/g, ' ')}`);
    await press(page, 'Back to lesson'); await go(page, 'game'); now = await text(page);
    check(now.includes(MOST) && !promises(now), `game: nor does the first screen, on the same day: ${now.replace(/\s+/g, ' ')}`);
    await page.clock.fastForward(24 * 3600 * 1000); await press(page, 'Back to lesson'); await go(page, 'game'); now = await text(page);
    check(now.includes(MOST) && !promises(now), `game: nor on the next day: ${now.replace(/\s+/g, ' ')}`);
    await page.context().close();
  }

  // ---- By keyboard only, on a laptop, with movement allowed ----
  async function keyboard() {
    const page = await start({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
    const tab = async (until) => { for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); if ((await focus(page)).startsWith(until)) return true; } return false; };
    await go(page, 'recall');
    check(await tab('typed'), 'keyboard: Tab reaches the answer box');
    await page.keyboard.type('no idea about seventeen'); await key(page, 'Enter'); await page.getByText('Did you know it?').waitFor();
    await shot(page, 'laptop-recall');
    await page.keyboard.press('Tab');
    check((await focus(page)).startsWith('I knew it'), 'keyboard: the next Tab is “I knew it”');
    await key(page, 'Enter'); await page.getByText('1 of 3 done').waitFor();
    check(await focus(page) === 'typed', 'keyboard: with a mouse or keyboard, the next box is ready to type in');
    await tab('Back to lesson'); await key(page, 'Enter');
    await go(page, 'game'); await tab('Start the game'); await key(page, 'Enter');
    for (let i = 0; i < QUESTIONS.length; i++) {
      const it = right(await prompt(page));
      await tab(it.choices[it.answer]); await key(page, 'Space'); await tab('Sure'); await key(page, 'Enter'); await page.locator('.feedback').waitFor();
      if (i === 1) { await page.waitForTimeout(1800); await shot(page, 'laptop-game'); }
      await key(page, 'Enter');
    }
    await page.getByText('You got all 4 questions right on the first try!').waitFor();
    check(await party(page) === 1, 'keyboard: a perfect game gets the big celebration');
    check((await text(page)).includes('12 of 12 points'), 'keyboard: a whole game with no mouse');
    await page.waitForTimeout(2200); await shot(page, 'laptop-game-end');
    await page.context().close();
  }

  // ---- When something goes wrong, and when nothing may move ----
  async function trouble() {
    const page = await start(), other = await page.context().newPage();
    await go(page, 'game'); await press(page, 'Start the game');
    await tap(page.locator('.choice').first());
    check(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length) === 0, 'with less motion asked for, nothing moves');
    await other.goto(`http://localhost:${PORT}/`);
    await other.evaluate(() => new Promise((done, fail) => { const open = indexedDB.open('studypack'); open.onsuccess = () => { try { const names = [...open.result.objectStoreNames]; const t = open.result.transaction(names, 'readwrite'); for (const n of names) t.objectStore(n).clear(); t.oncomplete = () => { open.result.close(); done(); }; } catch (e) { fail(e); } }; }));
    await tap(page.getByRole('button', { name: /^Sure/ }));
    await page.getByRole('alert').waitFor();
    check(!/undefined|Error|null/.test(await page.getByRole('alert').innerText()), `a pack that is gone gives a clear message: ${await page.getByRole('alert').innerText()}`);
    check(await inSight(page, '[role=alert]'), 'and it is in sight');
    check(await page.getByRole('button', { name: 'Back to lesson' }).isVisible(), 'and there is a way back');
    await page.context().close();
  }
  // ---- An impatient finger ----
  async function taps() {
    const page = await start({ realTime: true, viewport: { width: 320, height: 568 } });
    await go(page, 'recall'); await page.waitForTimeout(600);
    for (const apart of [120, 200, 300]) {
      const asked = await prompt(page);
      await page.locator('#typed').fill('not a number'); await twice(page, page.getByRole('button', { name: 'Check' }), apart);
      check(await prompt(page) === asked && await page.locator('.marks').count() === 1, `a double tap on Check (${apart} ms apart) does not answer “Did you know it?”`);
      await page.locator('.marks button').first().click(); await page.waitForTimeout(600);
      if (apart === 120) { await twice(page, page.getByRole('button', { name: 'Show the choices' }), 150); check(await page.locator('.choice').count() === 3 && await page.locator('.feedback').count() === 0, 'a double tap on Show the choices does not press what appears there'); await page.locator('.choice').nth(1).click(); await page.waitForTimeout(600); await page.getByRole('button', { name: 'Next question' }).click(); await page.waitForTimeout(600); }
      if (await page.getByText('on the first try').count()) break;
    }
    await page.goto(`http://localhost:${PORT}/`); await go(page, 'game'); await page.waitForTimeout(600); await page.getByRole('button', { name: 'Start the game' }).click(); await page.waitForTimeout(600);
    const asked = await prompt(page);
    await twice(page, page.locator('.choice').last(), 150);
    check(await page.locator('.feedback').count() === 0, 'a double tap on a choice does not also say “Sure”');
    await twice(page, page.getByRole('button', { name: /^Sure/ }), 150);
    check(await prompt(page) === asked && await page.locator('.feedback').count() === 1, 'a double tap on Sure does not skip the explanation');
    await page.getByRole('button', { name: 'Next question' }).focus(); await page.waitForTimeout(600); await page.keyboard.down('Enter'); for (let i = 0; i < 25; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(30); } await page.keyboard.up('Enter');
    check(await page.locator('.feedback').count() === 0 && await page.locator('[aria-pressed=true]').count() === 0 && await prompt(page) !== asked, 'holding Enter goes on once, and answers nothing');
    await page.context().close();
  }

  // ---- A slow phone, busy drawing ----
  async function busy() {
    const steps = { // what is pressed, what then appears, and what the second tap must not do
      'Check': { where: 'recall', before: (page) => page.locator('#typed').fill('not a number'), first: '.write .main', then: '.marks button', harm: (page) => page.locator('.marks').count().then((n) => !n) },
      'Show the choices': { where: 'recall', before: async (page) => { await page.locator('#typed').fill('not a number'); await page.locator('.write .main').click(); await page.locator('.marks').waitFor(); await page.waitForTimeout(700); await page.locator('.marks button').nth(2).click(); await page.waitForTimeout(700); }, first: '.pair button:nth-child(2)', then: '.choice', harm: (page) => page.locator('.feedback').count() },
      'Start the game': { where: 'game', before: () => {}, first: '.result .main', then: '.choice', harm: (page) => page.locator('[aria-pressed=true]').count() },
      'a choice': { where: 'game', before: async (page) => { await page.locator('.result .main').click(); await page.locator('.choice').first().waitFor(); }, first: '.choice', then: '.sure:enabled button', harm: (page) => page.locator('.feedback').count() },
      'Sure': { where: 'game', before: async (page) => { await page.locator('.result .main').click(); await page.locator('.choice').first().waitFor(); await page.waitForTimeout(700); await page.locator('.choice').first().click(); }, first: '.sure button', then: '.feedback + .main', harm: (page) => page.locator('.feedback').count().then((n) => !n) },
    };
    async function once(name, how, tries = 5) {
      const { where, before, first, then, harm } = steps[name], page = await start({ realTime: true });
      await go(page, where); await page.waitForTimeout(700); await before(page); await page.waitForTimeout(700);
      const second = await secondTap(page, { first, then, ...how });
      if (!second.made && tries > 1) { await page.context().close(); return once(name, how, tries - 1); }
      check(second.made && !await harm(page), `${second.name} on ${name} does nothing`);
      await page.waitForTimeout(500); await second.tap(); await page.waitForTimeout(300);
      check(await harm(page), `and once the new button has been there for a moment, a tap on it works (${name})`);
      await page.context().close();
    }
    for (const name of Object.keys(steps)) await Promise.all([{ freeze: 700, apart: 150 }, { freeze: 700, apart: 150, stamp: 5 }, { freeze: 700, apart: 550 }, { slower: 6, apart: 120 }, { slower: 6, apart: 300 }].map((how) => once(name, how)));
  }

  // The guard against double taps must never stop the ways of pressing a button that are not a finger.
  async function otherWays() {
    for (const [how, press] of [['Enter on a keyboard', (at) => at.press('Enter')], ['Space on a keyboard', (at) => at.press('Space')], ['a click made by a screen reader', (at) => at.evaluate((el) => el.click())]]) {
      const page = await start({ realTime: true }); await go(page, 'game'); await page.waitForTimeout(600);
      await press(page.locator('.result .main')); await page.locator('.choice').first().waitFor(); await page.waitForTimeout(600);
      await press(page.locator('.choice').first()); await page.locator('.sure:enabled').waitFor(); await page.waitForTimeout(600);
      await press(page.locator('.sure button').first()); await page.locator('.feedback').waitFor(); await page.waitForTimeout(600);
      const asked = await prompt(page); await press(page.locator('.feedback + .main')); await page.waitForTimeout(100);
      check(await prompt(page) !== asked, `${how} still works everywhere`);
      await page.context().close();
    }
    const page = await start({ realTime: true }); await go(page, 'game');
    await page.evaluate(() => Object.defineProperty(Event.prototype, 'timeStamp', { get: () => 1 }));
    await page.waitForTimeout(700); await page.locator('.result .main').click(); await page.waitForTimeout(200);
    check(await page.locator('.choice').count() === 0, 'a phone with a wrong clock for taps waits longer');
    await page.waitForTimeout(3000); await page.locator('.result .main').click();
    check(await page.locator('.choice').first().waitFor().then(() => true, () => false), 'but its buttons still work after 3 seconds');
    await page.context().close();
  }

  // ---- What a student can see without scrolling ----
  async function small() {
    for (const locale of ['en-GB', 'es-MX', 'it-IT', 'hi-IN']) for (const [width, height] of [[320, 568], [360, 640]]) {
      const page = await start({ locale, viewport: { width, height } });
      await go(page, 'game');
      const ends = []; for (const font of ['', 'wide', 'Arial']) { await letters(page, font); ends.push(await page.locator('.result .main').evaluate((el) => Math.round(el.getBoundingClientRect().bottom))); }
      const bar = 64; // the app has a bar at the top, and this page has not. In wide letters there is no room for both
      check(Math.max(ends[0], ends[1], ends[2] + bar) <= height, `${width} x ${height}, ${locale}: the whole button that starts the game is in sight (it ends at ${ends[0]}, in wide letters at ${ends[1]}, and in Arial under the bar at ${ends[2] + bar})`);
      await page.context().close();
    }
    for (const [width, height] of [[320, 568], [360, 640], [360, 740], [1366, 657]]) {
      const page = await start({ viewport: { width, height } });
      await go(page, 'recall'); await page.locator('#typed').fill('17'); await key(page, 'Enter'); await press(page, 'Next question');
      await page.locator('#typed').fill('something in the air that they breathe'); await press(page, 'Check'); await page.locator('.marks').waitFor();
      check(await inSight(page, '.compare div:nth-child(1) dd', '.compare div:nth-child(2) dd', '.marks legend') && !(await text(page)).includes('Also in the right answer'), `${width} x ${height}: both answers and the question about them are in sight`);
      if (width === 320) await shot(page, 'small-compare');
      if (width === 320) {
        const colour = (at) => at.evaluate((el) => getComputedStyle(el).backgroundColor), first = page.locator('.marks button').first();
        await page.mouse.move(1, 1); await page.waitForTimeout(300); const plain = await colour(first);
        await first.hover(); await page.waitForTimeout(300);
        check(await colour(first) === plain, 'no answer to “Did you know it?” looks chosen already, even under a finger or a mouse');
        await page.goto(`http://localhost:${PORT}/`); await go(page, 'game'); await press(page, 'Start the game');
        await tap(page.locator('.choice').nth(0)); await page.locator('.choice').nth(1).hover(); await page.waitForTimeout(300);
        check(await colour(page.locator('.choice').nth(1)) !== await colour(page.locator('.choice').nth(0)), 'only the picked choice looks picked, whatever is under the mouse');
      }
      await page.context().close();
    }
    const page = await start({ viewport: { width: 320, height: 568 }, forcedColors: 'active' });
    await go(page, 'recall');
    // One question left, and it comes straight back.
    await page.locator('#typed').fill('17'); await key(page, 'Enter'); await press(page, 'Next question');
    await page.locator('#typed').fill('two\nlines'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('more');
    check(await page.locator('#typed').inputValue() === 'two\nlines\nmore' && await page.locator('.feedback').count() === 0, 'a long answer can have more than one line');
    await press(page, 'Check'); await tap(page.getByRole('button', { name: /^I knew it/ }));
    await page.locator('#typed').fill('x'); await press(page, 'Check'); await tap(page.getByRole('button', { name: /^Not yet/ }));
    check(await page.locator('.note').innerText() === 'Here it is again. Try once more.' && await inSight(page, '.note', '#question'), 'the last question comes straight back, and says so');
    await page.locator('#typed').fill('x'); await press(page, 'Check'); await tap(page.getByRole('button', { name: /^I knew it/ })); await press(page, 'Try again');
    await prompt(page);
    check(await focus(page) !== 'BODY' && await page.evaluate(() => document.activeElement !== document.body), 'Try again keeps a keyboard or a screen reader in its place');
    await press(page, 'Back to lesson'); await go(page, 'game'); await press(page, 'Start the game');
    check(await inSight(page, '.score', '#question', '.choice'), 'the points, the question and the first choice fit on the smallest phone');
    await tap(page.locator('.choice').first());
    check(await page.evaluate(() => getComputedStyle(document.querySelector('[aria-pressed=true]')).outlineWidth) === '3px', 'in high contrast, the picked choice is easy to see');
    check(await inSight(page, '.sure', '.sure button'), 'after a choice, “How sure are you?” is in sight');
    await page.context().close();
  }

  // ---- Pictures at 320 pixels, in each language, as the phone shows them. Long lines are looked for here too ----
  async function pictures() {
    await Promise.all([['en', 'en-GB', 'the gas we breathe out'], ['es', 'es-MX', 'el gas que soltamos'], ['it', 'it-IT', 'il gas che espiriamo'], ['hi', 'hi-IN', 'सौ में से कुछ']].map(async ([name, locale, wrote]) => {
      const page = await start({ locale, viewport: { width: 320, height: 640 }, reducedMotion: 'no-preference' });
      const seen = async (n) => { await page.waitForTimeout(1500); await page.screenshot({ path: `${SHOTS}/${name}-${n}.png` }); check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main p, main button, main h1, main strong, main dt')].every((el) => !el.clientWidth || el.scrollWidth <= el.clientWidth + 1)), `${name} ${n}: every line fits at 320 pixels`); };
      await go(page, 'recall'); await seen('recall-1');
      for (let i = 0; i < 9 && !await page.locator('.marks').count(); i++) { if (i) await key(page, 'Enter'); await page.locator('#typed').fill(wrote); await tap(page.locator('.write .main')); await page.locator('.feedback').waitFor(); }
      await seen('recall-2'); await tap(page.locator('.marks button').nth(1)); await tap(page.locator('.pair button').nth(1)); await page.locator('.choice').first().waitFor(); await seen('recall-3');
      let right = false; const next = new Map(); // the choice to try the next time a question comes
      for (let i = 0; i < 30; i++) { // until a first try is right, but only with the choices
        const asked = await prompt(page), at = next.get(asked) ?? 1; next.set(asked, (at + 1) % 3);
        await tap(page.locator('.choice').nth(at)); await page.locator('.feedback').waitFor();
        if (await page.locator('.look.feedback > strong').count()) { right = true; await seen('recall-4'); break; }
        await tap(page.locator('.feedback ~ .main')); if (!await page.locator('.pair button').count()) break;
        await tap(page.locator('.pair button').nth(1)); await page.locator('.choice').first().waitFor();
      }
      check(right, `${name}: right on the first try with the choices comes back once without them`);
      await page.goto(`http://localhost:${PORT}/`); await go(page, 'game'); await seen('game-1'); await tap(page.locator('.result .main'));
      const taken = new Set(), known = new Map();
      for (let i = 0; i < 40 && !await page.locator('.result').count(); i++) {
        const asked = await prompt(page); if (await page.locator('.note').count() && !taken.has('again')) { taken.add('again'); await seen('game-4-again'); }
        await tap(page.locator('.choice').nth(known.get(asked) ?? 0)); if (!i) await seen('game-2');
        await tap(page.locator('.sure button').first()); await page.locator('.feedback').waitFor();
        known.set(asked, await page.locator('.choice').evaluateAll((all) => all.findIndex((el) => el.textContent.includes('✓'))));
        const kind = await page.locator('.ok.feedback').count() ? 'right' : 'wrong'; if (!taken.has(kind)) { taken.add(kind); await seen(`game-3-${kind}`); }
        await tap(page.locator('.feedback + .main'));
      }
      check(await page.locator('.result').count() === 1, `${name}: a whole game can be played`); await seen('game-5-end');
      await tap(page.locator('.result .main')); // again, now with every right answer
      for (let i = 0; i < 40 && !await page.locator('.result').count(); i++) { await tap(page.locator('.choice').nth(known.get(await prompt(page)))); await tap(page.locator('.sure button').first()); await page.locator('.feedback').waitFor(); await tap(page.locator('.feedback + .main')); }
      check(await party(page) === 1, `${name}: a perfect game gets the big celebration`); await seen('game-7-perfect');
      await tap(page.locator('.result ~ .back-to-lesson')); await go(page, 'game'); await seen('game-6-start-again');
      await page.context().close();
    }));
  }

  // Each part has its own storage, so they can run at the same time. One that breaks does not hide the others.
  const parts = { recall, chose, game, early, perfect, keyboard, trouble, taps, busy, otherWays, small, ...(SHOTS && { pictures }) }, only = process.env.PART;
  await Promise.all(Object.entries(parts).filter(([name]) => !only || name === only).map(([name, run]) => run().catch((e) => { check(false, `${name} stopped: ${String(e.message).split('\n')[0]} ${/play\.mjs:\d+/.exec(e.stack)?.[0] ?? ''}`); })));
  await browser.close(); await server.close();
}
process.exit(process.exitCode ?? 0);
