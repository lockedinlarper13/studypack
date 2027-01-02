// Saving the app for offline use, and updating it, when things go wrong:
// a file that will not load on the first visit, and an update while another window is in a quiz.
// Then the notice of a new version: it moves nothing, hides nothing, and interrupts nothing, in all four languages.
import { chromium } from 'playwright';
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { build, preview } from 'vite';
import { en } from '../../src/text/en.ts';
import es from '../../src/text/es.ts';
import hi from '../../src/text/hi.ts';
import it from '../../src/text/it.ts';
import { letters } from './letters.mjs';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs';
import { textSize } from './text-size.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const SITE = 'http://localhost:5191/', FOLDER = 'node_modules/.update-test', PUBLIC = `${FOLDER}/public`, OUT = `${FOLDER}/site`;

rmSync(FOLDER, { recursive: true, force: true });
cpSync('public', PUBLIC, { recursive: true });
process.env.NODE_ENV = 'production';
const publish = async (version) => {
  writeFileSync(`${PUBLIC}/version.json`, JSON.stringify({ version })); // one changed file is a new version
  await build({ publicDir: PUBLIC, logLevel: 'error', build: { outDir: OUT, emptyOutDir: true } });
};
await publish(1);
let broken = true, slow; // slow: until when one file waits
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5191, strictPort: true },
  plugins: [{ name: 'broken', configurePreviewServer(s) { s.middlewares.use((q, r, next) => { if (!q.url.includes('version.json')) next(); else if (broken) { r.statusCode = 500; r.end(); } else if (slow) void slow.then(next); else next(); }); } }] });
const browser = await chromium.launch({ ...exe, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); // a pretend camera
const appears = (what, timeout = 10_000) => what.waitFor({ timeout }).then(() => true, () => false);
try {
  const phone = await noTestPack(await browser.newContext({ viewport: { width: 320, height: 640 } })), one = await phone.newPage();
  await one.goto(SITE);
  const header = one.locator('header [role=status]');
  check(await appears(one.locator('header').getByText(/not saved/i)), `when a file will not load, the header stops saying it is still saving: ${await header.innerText()}`);
  broken = false;
  await one.getByRole('button', { name: /try again/i }).click({ timeout: 4000 }).catch(() => {});
  check(await appears(one.getByText('Works offline')), `one tap tries again, and then it works offline: ${await header.innerText()}`);
  await one.reload(); await one.getByText('Works offline').waitFor();

  // Two windows. The second one is in the middle of a quiz.
  const two = await phone.newPage();
  await two.goto(SITE); await two.getByText('Works offline').waitFor();
  await two.getByRole('button', { name: /^Open / }).first().click();
  await two.getByRole('button', { name: /start.*quiz/i }).click();
  await press(two, two.locator('.choice').first());
  const next = two.getByRole('button', { name: /next question/i });
  await next.waitFor();
  for (const page of [one, two]) await page.evaluate(() => { window.sameVisit = true; });
  const same = (page) => page.evaluate(() => window.sameVisit === true).catch(() => false);

  await publish(2);
  await one.reload(); await one.evaluate(() => { window.sameVisit = true; });
  const update = one.getByRole('button', { name: 'Update now' });
  check(await appears(update), 'the first window offers the new version');
  await two.waitForTimeout(500);
  check(!await two.getByRole('button', { name: 'Update now' }).count(), 'the window in a quiz does not offer it, because updating there loses the place');
  await update.click();
  await one.waitForFunction(() => !window.sameVisit, null, { timeout: 10_000 }).catch(() => {});
  check(!await same(one), 'the first window updates');
  await two.waitForTimeout(1500);
  check(await same(two) && await next.count() === 1, 'the window in a quiz keeps its place');
  await two.getByRole('button', { name: '← Packs' }).click();
  await two.waitForFunction(() => !window.sameVisit, null, { timeout: 5000 }).catch(() => {});
  check(!await same(two), 'it updates later, when the student goes back to the list');
  await two.getByText('Works offline').waitFor();
  check(!await two.getByRole('button', { name: 'Update now' }).count() && await appears(two.getByRole('button', { name: /^Open / }).first()), 'after that, both show the list, with nothing left to update');
  await phone.close();

  // ---- The notice of a new version ----
  // It arrives while the app is open, so it must not move what a finger is about to press.
  const watch = () => {
    window.sameVisit = true; window.said = [];
    // What a screen reader says: words that come into a part of the page that is marked for it, and was there before.
    new MutationObserver((all) => { for (const { addedNodes, target } of all) if (addedNodes.length && target.parentElement?.closest('[role=status]')) window.said.push(target.innerText ?? target.data); else if (addedNodes.length && target.role === 'status') window.said.push(target.innerText); }).observe(document, { childList: true, subtree: true });
    // A finger may be on its way to a button when the notice comes over it. For a moment, that button must still get the tap.
    const look = (now) => {
      const b = document.querySelector('.ok > button'), r = b?.getBoundingClientRect(), at = b && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (b) window.came ??= now; if (b && b.contains(at)) window.presses ??= now - window.came; requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  };
  // Where everything is, except the tiger, which moves. And then what is not there any more.
  const remember = (page) => page.evaluate(() => {
    window.where = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    window.spots = [...document.querySelectorAll('header *, main *')].filter((e) => !e.closest('svg, .tiger, video')).map((e) => [e, window.where(e)]); window.focused = document.activeElement;
  });
  const moved = (page) => page.evaluate(() => window.spots.map(([e, was]) => [e, was, window.where(e)]).filter(([, was, now]) => was.join() !== now.join())
    .map(([e, was, now]) => `${e.tagName} “${(e.getAttribute('aria-label') ?? e.innerText ?? '').split('\n')[0].slice(0, 30)}” ${was} → ${now}`));
  const notice = (page, w) => page.locator('.ok').filter({ has: page.getByText(w['app.newVersion'], { exact: true }) });
  const looksForNew = (page) => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  const ready = async (page) => { await page.goto(SITE); await page.getByRole('button', { name: /./ }).first().waitFor(); await page.locator('.state.ready').waitFor(); await page.locator('main li').first().waitFor();
    if (await page.locator('.ask').count()) { await page.locator('.ask button[aria-pressed=true]').click(); await page.locator('.to-language').waitFor(); await page.goto(SITE); await page.locator('main li').first().waitFor(); } }; // not their first visit
  const text = (page, size) => textSize(page, size ? 200 : 100);

  const homes = [];
  for (const [locale, w] of [['en-US', en], ['es-MX', es], ['it-IT', it], ['hi-IN', hi]]) {
    const context = await noTestPack(await browser.newContext({ locale, viewport: { width: 320, height: 640 }, permissions: ['camera'] })); await context.addInitScript(watch);
    for (const size of ['', '200%']) { // at the top with normal text, and at the end of the page with large text
      const page = await context.newPage(); page.setDefaultTimeout(5000); await ready(page); await text(page, size);
      if (size) await page.evaluate(() => scrollTo(0, 1e6)); else await page.getByRole('button', { name: w['home.library'] }).focus();
      homes.push({ page, w, context, name: `${locale}${size && ', large text'}` });
    }
  }
  // One window on every other screen, each with something half done where that is possible.
  const { context: mine } = homes[0], others = [];
  const other = async (name, ...steps) => { const page = await mine.newPage(); page.setDefaultTimeout(5000); await ready(page); for (const step of steps) await step(page); others.push({ name, page }); return page; };
  const tap = (name) => (page) => press(page, page.getByRole('button', { name }).first());
  const camera = await other('the camera', tap(en['home.receive']), tap(en['receive.camera']), (p) => p.waitForFunction(() => document.querySelector('video')?.currentTime > 0));
  const sending = await other('the moving code', tap(/^Share/), tap(en['send.start']), (p) => p.getByRole('button', { name: en['send.pause'] }).waitFor());
  const making = await other('a half-made lesson', tap(en['make.title']), async (p) => { if (await p.getByRole('button', { name: en['make.new'] }).count()) await tap(en['make.new'])(p); await p.getByLabel(en['make.packTitle']).fill('Half a lesson'); });
  const quiz = await other('a quiz', tap(en['home.firstQuiz']), (p) => press(p, p.locator('.choice').first()), (p) => p.getByRole('button', { name: /next question/i }).waitFor());
  await other('a lesson', tap(/^Open /)); await other('the library', tap(en['home.library'])); await other('Find my class', tap(en['home.library']), tap(en['class.title']));
  await other('the data meter', tap(en['home.meter'])); await other('the languages', tap(en['language.title']));
  for (const { page } of others) await page.waitForTimeout(300);

  for (const { page } of [...homes, ...others]) await remember(page);
  await publish(3);
  for (const { page, w, name } of homes) {
    await looksForNew(page); const came = await appears(notice(page, w));
    const now = came ? await moved(page) : ['it never came'], focus = await page.evaluate(() => document.activeElement === window.focused);
    check(!now.length && focus, `${name}: nothing moves when a new version is ready, and the focus stays: ${now.length} moved${now.length ? `, such as ${now.slice(-1)}` : ''}`);
  }
  for (const { page, name } of others) {
    const now = await moved(page), shown = await notice(page, en).count();
    check(!now.length && !shown, `${name}: nothing moves and nothing covers it: ${JSON.stringify(now.slice(0, 2))}`);
  }

  // Everything can be reached and seen: with the Tab key, and at the end of the page. The iPhone's bar at the bottom is 34 px.
  for (const { page, w, name } of homes) {
    await page.waitForFunction(() => window.presses !== undefined, null, { timeout: 3000 }).catch(() => {}); // it waits for a finger first
    const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34, bottomMax: 34 } });
    for (const font of ['', 'wide']) { // in wide letters the notice is taller
      await letters(page, font); const where = `${name}${font && ', wide letters'}`;
      await page.evaluate(() => { document.querySelector('main').focus(); scrollTo(0, 0); });
      const names = [], behind = [];
      for (let i = 0; i < 80; i++) {
        await page.keyboard.press('Tab');
        const [label, hidden, last] = await page.evaluate(() => {
          const e = document.activeElement, box = document.querySelector('.news'), r = e.getBoundingClientRect(), n = box.getBoundingClientRect(), own = box.contains(e);
          const tall = r.height > n.top && r.top > -1 && r.top < 44; // with large text, one button can be taller than the room. Then its beginning is what they see
          return [(e.getAttribute('aria-label') ?? e.innerText).split('\n')[0], own ? r.bottom > innerHeight - 34 || r.left < 0 || r.right > innerWidth || Math.min(r.width, r.height) < 44 : !tall && r.bottom > n.top + 1 && r.top < n.bottom, own && e === box.querySelector('button:last-of-type')];
        });
        names.push(label); if (hidden) behind.push(label); if (last) break;
      }
      const both = names.slice(-2).join() === [w['app.update'], w['home.hideWarning']].join();
      check(both && names.length > 10 && !behind.length, `${where}: the Tab key goes to all ${names.length} buttons, the notice last, and none is behind it or the iPhone's bar: ${JSON.stringify(both ? behind : names.slice(-3))}`);
      const end = await page.evaluate(() => {
        scrollTo(0, 1e6); const box = document.querySelector('.news'), n = box.getBoundingClientRect(), words = [...document.querySelectorAll('main button, main p, main li')].map((e) => e.getBoundingClientRect().bottom);
        return { gap: Math.round(n.top - Math.max(...words)), below: Math.round(innerHeight - n.bottom), wide: document.documentElement.scrollWidth - innerWidth, cut: [...box.querySelectorAll('p, button')].filter((e) => e.scrollWidth > e.clientWidth + 1).length };
      });
      check(end.gap >= 0 && end.below >= 34 && !end.wide && !end.cut, `${where}: at the end of the page, the last pack is above the notice, and the notice is above the iPhone's bar: ${JSON.stringify(end)}`);
    }
    await letters(page, '');
    const wait = await page.evaluate(() => window.presses); check(wait >= 300 && wait < 1500, `${name}: a finger that is already on its way does not press it: ${Math.round(wait)} ms`);
  }

  // A screen reader says it once, also when they leave the list and come back.
  const { page: home } = homes[0], heard = (page) => page.evaluate((words) => window.said.filter((s) => s?.includes(words)).length, en['app.newVersion']);
  await tap(en['home.library'])(home); check(!await notice(home, en).count(), 'the notice is only with the list of packs'); await tap(/Packs$/)(home); await notice(home, en).waitFor(); await home.waitForTimeout(200);
  check(await heard(home) === 1, `a screen reader hears it once: ${await heard(home)}`);
  const lesson = others.find((o) => o.name === 'a lesson').page; await tap('← Packs')(lesson); await notice(lesson, en).waitFor(); await lesson.waitForTimeout(200);
  check(await heard(lesson) === 1, `also when it came during a lesson, and they see it later: ${await heard(lesson)}`);

  // Closed with the keyboard, in the middle of the page. It comes back when the app opens again.
  const { page: closing, w: words } = homes[2]; await closing.evaluate(() => scrollTo(0, 300)); await remember(closing);
  await closing.getByRole('button', { name: words['home.hideWarning'] }).focus(); await closing.keyboard.press('Enter');
  check(!await notice(closing, words).count() && !(await moved(closing)).length && await closing.evaluate(() => document.activeElement.tagName) === 'MAIN', `the keyboard closes it, nothing moves, and the focus goes to the list: ${JSON.stringify((await moved(closing)).slice(0, 2))}`);
  await closing.reload(); check(await appears(notice(closing, words)), 'closed is not lost: it is offered again the next time the app opens');

  // One window updates. The others keep what is half done, and take the new version when they are back at the list.
  const alive = (page) => page.evaluate(() => window.sameVisit === true && !performance.getEntriesByType('navigation').some((n) => n.type === 'reload')).catch(() => false);
  await home.evaluate(() => { window.before = true; }); await home.getByRole('button', { name: en['app.update'] }).focus(); await home.keyboard.press('Enter');
  await home.waitForFunction(() => !window.before, null, { timeout: 10_000 }).catch(() => {}); await home.locator('main li').first().waitFor(); await home.waitForTimeout(1500);
  check(!await notice(home, en).count() && !await home.evaluate(() => window.before), 'the keyboard updates it too, and then there is no notice');
  const film = (page) => page.evaluate(() => document.querySelector('video')?.currentTime ?? -1), code = (page) => page.evaluate(() => document.querySelector('canvas.code').toDataURL());
  const [f, c] = [await film(camera), await code(sending)]; await sending.waitForTimeout(900);
  const turns = await sending.waitForFunction((c) => document.querySelector('canvas.code').toDataURL() !== c, c, { timeout: 3000 }).then(() => true, () => false); // a short pack has few codes, so after a moment the same one can be back by chance
  check(await alive(camera) && await film(camera) > f, 'the camera of the student who is receiving goes on');
  check(await alive(sending) && turns && await sending.getByRole('button', { name: en['send.pause'] }).count() === 1, 'the moving code of the student who is sending goes on');
  check(await alive(making) && await making.getByLabel(en['make.packTitle']).inputValue() === 'Half a lesson', 'the half-made lesson is still there');
  check(await alive(quiz) && await quiz.getByRole('button', { name: /next question/i }).count() === 1, 'the quiz is still at its question');
  await tap('← Packs')(making); await making.waitForFunction(() => performance.getEntriesByType('navigation')[0].type === 'reload', null, { timeout: 5000 }).catch(() => {}); await tap(en['make.title'])(making);
  check(await making.getByRole('button', { name: /Half a lesson/ }).first().waitFor().then(() => true, () => false), 'and after that window updates at the list, the half-made lesson can be finished');

  // The same on somebody's very first visit, when the page was open before the app was saved. Here with a second window.
  const newcomer = await noTestPack(await browser.newContext({ locale: 'en-US', viewport: { width: 320, height: 640 } })), [a, b] = [await newcomer.newPage(), await newcomer.newPage()], loads = new Map([[a, 0], [b, 0]]);
  let go; slow = new Promise((done) => { go = done; }); // both windows are open before the app is saved
  for (const page of [a, b]) { await page.goto(SITE); await page.locator('main li').first().waitFor(); }
  go(); slow = undefined; await Promise.all([a, b].map((page) => page.locator('.state.ready').waitFor()));
  await tap(en['home.firstQuiz'])(b); await press(b, b.locator('.choice').first()); await b.getByRole('button', { name: /next question/i }).waitFor();
  for (const page of [a, b]) page.on('load', () => loads.set(page, loads.get(page) + 1));
  const times = () => [loads.get(a), loads.get(b)].join();
  await publish(4); await looksForNew(a); await notice(a, en).waitFor(); await a.waitForTimeout(1500);
  check(times() === '0,0', `on a first visit, the new version waits for the tap: ${times()}`);
  await press(a, a.getByRole('button', { name: en['app.update'] })); await a.waitForTimeout(2500);
  check(times() === '1,0' && !await notice(a, en).count() && await b.getByRole('button', { name: /next question/i }).count() === 1, `then “Update now” opens it, once, and a quiz in another window goes on: ${times()}`);
  await tap('← Packs')(b); await b.waitForTimeout(2500);
  check(times() === '1,1' && !await notice(b, en).count(), `that window takes it at the list, once: ${times()}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
