// Small phones, quick fingers, and internet or a camera that stops in the middle. Run `npm run build` first.
// Each check is something that went wrong when a helper tried to break the app. Needs a Playwright Chromium, or CHROME_PATH.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { gzipSync } from 'node:zlib';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs';
import { textSize } from './text-size.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, SITE = 'http://localhost:5187/', PACK = 'Working with percentages';
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const server = await preview({ configFile: false, logLevel: 'error', preview: { port: 5187, strictPort: true } });
const browser = await chromium.launch(exe);
async function phone(width = 320, height = 568, options = {}, before = () => {}) {
  const page = await (await noTestPack(await browser.newContext({ viewport: { width, height }, ...options }))).newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => check(false, `a page error: ${e.message}`));
  await page.addInitScript(before);
  await page.goto(SITE); await page.getByText('Works offline').waitFor(); await page.locator('main li').waitFor();
  return page;
}
const b = (page, name) => page.getByRole('button', { name, exact: true });
// How far something is outside the window, in pixels. 0 means all of it can be seen.
const hidden = (what) => what.evaluate((e) => { const r = e.getBoundingClientRect(); return Math.round(Math.max(0, -r.top, r.bottom - innerHeight, -r.left, r.right - innerWidth)); });
const step = async (name, work) => { try { const problem = await work(); check(!problem, problem ? `${name}: ${problem}` : name); } catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 2).join(' ')}`); } };

try {
  await step('after "Works offline", everything works with no internet, even before the page is loaded again', async () => {
    const page = await phone(); await page.context().setOffline(true);
    await b(page, 'Pack library').click();
    await page.getByText('How to study so you remember').waitFor();
    await b(page, '← Packs').click(); await b(page, `Open ${PACK}`).click(); await page.locator('article').waitFor(); await page.waitForTimeout(500);
    const broken = await page.locator('img').evaluateAll((all) => all.filter((i) => !i.naturalWidth).length);
    await page.context().close(); return broken && `${broken} picture is missing`;
  });

  for (const [w, h] of [[320, 568], [360, 560], [640, 360], [700, 500], [1280, 720]]) await step(`the whole code is on the screen after tapping Start, at ${w} by ${h}`, async () => {
    const page = await phone(w, h);
    await b(page, `Share ${PACK}`).click(); const start = b(page, 'Start showing the code'); await start.waitFor();
    await start.evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 60)); await start.click(); await page.waitForTimeout(400);
    const out = await hidden(page.locator('canvas')); await page.context().close(); return out && `${out} px of it are not`;
  });

  await step('the screen stays on after they look at another app while sending', async () => {
    const page = await phone(320, 568, {}, () => {
      window.asked = 0; window.held = 0; let seen = 'visible'; Object.defineProperty(document, 'visibilityState', { get: () => seen });
      const mine = new Set(); Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { asked++; held++; const lock = { release: async () => { if (mine.delete(lock)) held--; } }; mine.add(lock); return lock; } } });
      window.look = (now) => { seen = now; if (now === 'hidden') for (const lock of [...mine]) void lock.release(); document.dispatchEvent(new Event('visibilitychange')); }; // a browser drops the lock itself
    });
    const locks = () => page.evaluate(() => new Promise((done) => setTimeout(() => done(held), 50)));
    await b(page, `Share ${PACK}`).click(); await b(page, 'Start showing the code').click(); const first = await locks();
    await page.evaluate(() => look('hidden')); const away = await locks(); await page.evaluate(() => look('visible')); const back = await locks();
    await b(page, 'Pause').click(); const paused = await locks(); await page.evaluate(() => { look('hidden'); look('visible'); }); const still = await locks(); await page.context().close();
    return [first, away, back, paused, still].join() !== '1,0,1,0,0' && `locks held: ${[first, away, back, paused, still]} instead of 1,0,1,0,0`;
  });

  await step('an answer that cannot be saved shows its message on the screen, also from the last choice of a long question', async () => {
    const page = await phone(320, 480); await b(page, `Start quiz: ${PACK}`).click(); await page.locator('.choice').first().waitFor();
    await page.evaluate(() => new Promise((yes, no) => { const r = indexedDB.open('studypack'); r.onerror = no; r.onsuccess = () => { const t = r.result.transaction(['packs'], 'readwrite'); t.objectStore('packs').clear(); t.oncomplete = () => { r.result.close(); yes(); }; }; })); // as if another window deleted it
    await page.waitForTimeout(600); await page.locator('.choice').last().scrollIntoViewIfNeeded(); await page.locator('.choice').last().click(); const alert = page.getByRole('alert'); await alert.waitFor(); await page.waitForTimeout(300);
    const out = await hidden(alert); await page.context().close(); return out && `${out} px of the message are not on the screen`;
  });

  for (const [w, h] of [[320, 568], [568, 320]]) await step(`with text at twice the size, the code is as big as before and all of it is on the screen, at ${w} by ${h}`, async () => {
    const sizes = [];
    for (const percent of [100, 200]) {
      const page = await phone(w, h); if (!await textSize(page, percent)) return 'the text did not get bigger';
      await b(page, `Share ${PACK}`).click(); await b(page, 'Start showing the code').click(); await page.waitForTimeout(400);
      const code = page.locator('canvas'), out = await hidden(code); if (out) return `${out} px of it are not`;
      sizes.push(await code.evaluate((e) => e.offsetWidth)); await page.context().close();
    }
    return sizes[0] !== sizes[1] && `${sizes[0]} px, then ${sizes[1]} px`;
  });

  for (const percent of [100, 200]) await step(`the Pause button is on the screen with the flashing code, with text at ${percent}%`, async () => {
    const page = await phone(320, 568); await textSize(page, percent);
    await b(page, `Share ${PACK}`).click(); await b(page, 'Start showing the code').click(); await page.waitForTimeout(400);
    const out = await hidden(b(page, 'Pause')); await page.context().close(); return out && `${out} px of it are not`;
  });

  await step('a double tap never presses something on the screen that opens', async () => {
    const page = await phone(320, 568, { hasTouch: true }); let onChoice = 0;
    const twice = async (button, y) => {
      await button.evaluate((e, y) => scrollBy(0, e.getBoundingClientRect().top - y), y);
      const r = await button.boundingBox(), at = [r.x + r.width / 2, r.y + r.height / 2];
      await page.touchscreen.tap(...at); await page.waitForTimeout(150);
      const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.className ?? '', at);
      await page.touchscreen.tap(...at); await page.waitForTimeout(150); return under;
    };
    const wrong = [];
    for (const y of [200, 260, 320, 380, 440]) {
      if ((await twice(b(page, `Start quiz: ${PACK}`), y)).includes('choice')) onChoice++;
      if (await page.locator('.feedback').count()) wrong.push(`it answered the first question, from ${y} px`);
      await b(page, '← Packs').click(); await b(page, `Share ${PACK}`).waitFor(); await page.waitForTimeout(400);
      await twice(b(page, `Share ${PACK}`), y);
      if (await page.locator('canvas:visible').count()) wrong.push(`it started the flashing code, from ${y} px`);
      await b(page, '← Packs').click(); await b(page, `Share ${PACK}`).waitFor(); await page.waitForTimeout(400);
    }
    await page.context().close(); return wrong.join('; ') || (!onChoice && 'this check never landed on a choice, so it proves nothing');
  });

  await step('each new question starts at the top, on a very small screen', async () => {
    const page = await phone(320, 460), out = [];
    await b(page, `Start quiz: ${PACK}`).click();
    for (let i = 1; i <= 9; i++) {
      await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor();
      const next = page.locator('button.main'), last = await next.innerText() === 'See score'; await press(page, next); if (last) break;
      await page.locator('.feedback').waitFor({ state: 'detached' });
      const top = await page.locator('main h1').evaluate((e) => e.getBoundingClientRect().top); if (top < 0) out.push(Math.round(-top));
    }
    await page.context().close(); return out.length && `hidden above the screen by ${out.join(', ')} px`;
  });

  await step('a download that fails says so where the student is looking, and keeps the focus', async () => {
    const page = await phone(320, 568); await b(page, 'Pack library').click();
    const get = page.getByRole('button', { name: /^Download/ }).first(); await get.waitFor();
    await page.context().setOffline(true);
    await get.evaluate((e) => e.scrollIntoView({ block: 'center' })); await get.focus(); await page.keyboard.press('Enter');
    const said = page.getByRole('alert'); await said.waitFor();
    const out = await hidden(said), where = await page.evaluate(() => document.activeElement?.innerText ?? '');
    await page.context().close(); return out ? `the message is ${out} px off the screen` : !/Download/.test(where) && `the focus went to "${where.slice(0, 20)}"`;
  });
  await step('a download that fails after the student has left still says so', async () => {
    const page = await phone(320, 568, {}, () => {
      const real = window.fetch; // the pack waits, then the internet is lost
      window.fetch = (what, ...rest) => (/how-to-study/.test(what.url ?? what) ? new Promise((_, no) => { window.lose = () => no(new TypeError('Failed to fetch')); }) : real(what, ...rest));
    });
    await b(page, 'Pack library').click();
    await page.getByRole('button', { name: /^Download.*How to study/ }).click(); await b(page, '← Packs').click(); await b(page, `Share ${PACK}`).waitFor(); await page.waitForTimeout(300); await page.evaluate(() => window.lose());
    const ok = await page.getByRole('alert').waitFor().then(() => true, () => false); await page.context().close(); return !ok && 'nothing was said';
  });

  await step('when the words arrive late, on a slow visit, the labels change language too', async () => {
    const context = await noTestPack(await browser.newContext({ locale: 'es-ES', viewport: { width: 320, height: 640 }, serviceWorkers: 'block' })), page = await context.newPage(); page.setDefaultTimeout(5000);
    const left = [];
    await page.goto(SITE); await page.locator('main li').first().waitFor(); // the first pack comes in the same file as the words, so it has to be here already
    for (const where of ['home', 'library', 'lesson']) {
      let come; const words = new Promise((r) => { come = r; });
      await page.route('**/assets/es-*.js', async (r) => { await words; await r.continue(); });
      await page.goto(SITE); await page.locator('main li').first().waitFor();
      if (where === 'library') { await b(page, 'Pack library').click(); await page.locator('main li').first().waitFor(); }
      if (where === 'lesson') { await page.getByRole('button', { name: /^Open / }).first().click(); await page.locator('article').waitFor(); }
      if (!/with AI/.test(await page.locator('main').innerText())) left.push(`${where}: no English at the start, so this proves nothing`);
      come(); await page.waitForTimeout(700);
      const now = await page.locator('main').innerText(); if (/with AI/.test(now) || !/IA/.test(now)) left.push(where);
      await page.unroute('**/assets/es-*.js');
    }
    await context.close(); return left.length && `still in English on: ${left.join(', ')}`;
  });

  await step('a camera that stops in the middle gets its own message', async () => {
    const page = await phone(320, 568, {}, () => {
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = c.height = 200; c.getContext('2d').fillRect(0, 0, 9, 9); const s = c.captureStream(10); window.stopCamera = () => { const [x] = s.getTracks(); x.stop(); x.dispatchEvent(new Event('ended')); }; return s; };
    });
    await b(page, 'Receive a pack').click(); await b(page, 'Open the camera').click(); await page.locator('video').waitFor(); await page.waitForTimeout(500);
    await page.evaluate(() => window.stopCamera());
    const said = await page.getByRole('alert').innerText().catch(() => 'nothing'); await page.context().close(); return !/camera stopped/i.test(said) && `it says: ${said}`;
  });

  await step('a pack file is opened with our own button, in the language of the app', async () => {
    const context = await noTestPack(await browser.newContext({ locale: 'es-ES', viewport: { width: 320, height: 568 } })), page = await context.newPage(); page.setDefaultTimeout(5000);
    await page.goto(SITE); await b(page, 'Recibir un paquete').click();
    const seen = await page.locator('input[type=file]:visible').count(); // the browser writes on it in its own language
    const choose = page.waitForEvent('filechooser', { timeout: 2000 }).then(() => true, () => false);
    await b(page, 'Elegir un archivo').focus(); await page.keyboard.press('Enter');
    const opened = await choose; await context.close(); return (seen && 'the button of the browser is on the screen') || (!opened && 'nothing opens');
  });
  await step('an error from the browser is never shown as it is', async () => {
    const page = await phone(320, 568, {}, () => { File.prototype.arrayBuffer = async () => { throw new Error('Zebra failure 7'); }; });
    await b(page, 'Receive a pack').click(); await page.locator('input[type=file]').setInputFiles({ name: 'a.studypack', mimeType: 'application/gzip', buffer: Buffer.from('x') });
    const said = await page.getByRole('alert').innerText(); await page.context().close(); return /Zebra/.test(said) && `it says: ${said}`;
  });

  await step('the picked answer can be seen in high contrast, and one under the mouse does not look picked', async () => {
    const wrong = [];
    for (const forcedColors of ['active', 'none']) {
      const page = await phone(700, 700, { forcedColors }); await b(page, `Start quiz: ${PACK}`).click();
      await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor(); await page.locator('.choice').nth(1).hover(); await page.waitForTimeout(400);
      const look = (i) => page.locator('.choice').nth(i).evaluate((e) => { const s = getComputedStyle(e); return forced() ? s.outlineStyle : s.backgroundColor; function forced() { return matchMedia('(forced-colors: active)').matches; } });
      if (await look(0) === await look(1)) wrong.push(forcedColors === 'active' ? 'high contrast' : 'under the mouse');
      await page.context().close();
    }
    return wrong.length && `they look the same: ${wrong.join(', ')}`;
  });

  await step('on a first visit, the big button never changes under a finger, and nothing below it moves', async () => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } }), page = await context.newPage();
    await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 }); // so that the moment before the packs load can be seen
    await page.addInitScript(() => {
      window.seen = [];
      const watch = () => {
        const button = document.querySelector('.actions button'), library = document.querySelector('nav button');
        const now = library && `${button?.checkVisibility({ visibilityProperty: true }) ? button.innerText : '-'} ${Math.round(library.getBoundingClientRect().top)}`;
        if (now && now !== window.seen.at(-1)) window.seen.push(now);
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await page.goto(SITE); await page.locator('main li').first().waitFor(); await page.waitForTimeout(400);
    const seen = await page.evaluate(() => window.seen), shown = seen.filter((s) => !s.startsWith('-')); await context.close();
    return shown.length !== 1 || !shown[0].startsWith('Start a quiz') || seen.some((s) => s.split(' ').at(-1) !== shown[0].split(' ').at(-1)) ? seen.join(' | ') : '';
  });
  await step('a size on the data meter never breaks in two', async () => {
    const page = await phone(); await b(page, 'Data meter').click(); await page.locator('dd').first().waitFor();
    const lines = await page.locator('dd, .hero h2').evaluateAll((all) => all.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }));
    await page.context().close(); return lines.some((n) => n > 1) && `lines: ${lines}`;
  });

  await step('a long answer written from memory stays on a small screen', async () => {
    const page = await phone(); await b(page, `Open ${PACK}`).click(); await b(page, 'Answer from memory').first().click();
    await page.locator('#typed').fill('You find ten percent first and then you take it away from the whole price of the shirt'); await page.waitForTimeout(500);
    await page.locator('.write button.main').click(); await page.locator('.compare').waitFor();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth); await page.context().close(); return wide > 320 && `the page is ${wide} px wide`;
  });

  // Every line ends in a different place, so some of these would be split if the app let them. Recall leaves out a question with two choices, or with its answer in it.
  const sums = Array.from({ length: 12 }, (_, i) => `${'so '.repeat(i % 5 + 1)}0.4 A and ${'x'.repeat(i + 1)} 3 : 6 or 10 − 3 here`).join(' ');
  const units = { formatVersion: 2, id: 'units', title: 'Units', language: 'en', subject: 'Physics', level: 'Any', edition: 1, sources: [], lesson: [{ heading: sums.slice(0, 115).trim(), body: sums }],
    questions: [{ prompt: sums.slice(0, 280), choices: [sums.slice(300, 440), sums.slice(60, 170), sums.slice(30, 170)], answer: 0, explanation: sums, reviewed: false }] };
  // Counts the ones on the screen, and lists those on two lines.
  const split = (page) => page.evaluate(() => {
    const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT), broken = []; let all = 0;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.data.matchAll(/0\.4\sA|3\s:\s6|10\s−\s3/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); all++;
      if (new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size > 1) broken.push(m[0]);
    }
    return { all, broken, wide: document.documentElement.scrollWidth };
  });
  for (const [screen, button] of [['the lesson'], ['the quiz', 'Start quiz'], ['Recall', 'Answer from memory'], ['the game', 'Play the game']]) await step(`a number stays with its unit, and a ratio on one line, in ${screen}`, async () => {
    const page = await phone(); await b(page, 'Receive a pack').click();
    await page.locator('input[type=file]').setInputFiles({ name: 'units.studypack', mimeType: 'application/gzip', buffer: gzipSync(JSON.stringify(units)) });
    await b(page, 'Open Units').click(); await page.locator('article').waitFor(); const seen = [];
    if (button) {
      await b(page, button).first().click(); await page.waitForTimeout(500);
      if (screen === 'the game') { await page.locator('button.main').click(); await page.waitForTimeout(500); }
      await page.locator('section h1, #question').first().waitFor(); seen.push(await split(page));
      if (screen === 'Recall') { await b(page, 'Show the choices').click(); await page.waitForTimeout(500); seen.push(await split(page)); }
      await page.locator('.choice').last().click(); await page.waitForTimeout(500);
      if (screen === 'the game') { await page.locator('.sure button, fieldset button').first().click(); await page.waitForTimeout(500); }
      await page.locator('.feedback').waitFor();
    }
    seen.push(await split(page)); await page.context().close();
    const broken = seen.flatMap((s) => s.broken), all = seen.reduce((n, s) => n + s.all, 0);
    return (broken.length || all < 20 || seen.some((s) => s.wide > 320)) && `${broken.length} of ${all} are split, widest ${Math.max(...seen.map((s) => s.wide))} px`;
  });

  await step('an iPad is told to install first, though it calls itself a Mac', async () => {
    const page = await phone(820, 1180, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', hasTouch: true }, () => { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); });
    const ok = await page.getByText('Add to Home Screen').count(); await page.context().close(); return !ok && 'it is not told';
  });

  await step('a missed question becomes ready while the app is open in the background', async () => {
    const page = await phone(); await b(page, `Start quiz: ${PACK}`).click(); await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor();
    if (!await page.locator('.bad.feedback').count()) { await press(page, page.locator('button.main')); await press(page, page.locator('.choice').last()); await page.locator('.feedback').waitFor(); }
    await b(page, '← Packs').click(); await b(page, `Start quiz: ${PACK}`).waitFor(); await page.waitForTimeout(300);
    await page.clock.setFixedTime(Date.now() + 26 * 3_600_000); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const ok = await page.getByRole('button', { name: /^Try 1 question again/ }).waitFor({ timeout: 2000 }).then(() => true, () => false); await page.context().close(); return !ok && 'the list still shows the old buttons';
  });
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
