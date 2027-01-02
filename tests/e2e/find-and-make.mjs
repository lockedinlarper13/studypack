// The way to "Find my class" and "Make a pack" and back again, in the whole app: at 320 px, by keyboard, in all four
// languages, with the server switched off. class-and-make.mjs tests what is on the two screens.
// Run `npm run build` first. Needs a Playwright Chromium, or CHROME_PATH.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { preview } from 'vite';
import { en } from '../../src/text/en.ts';
import es from '../../src/text/es.ts';
import hi from '../../src/text/hi.ts';
import it from '../../src/text/it.ts';
import { noTestPack } from './no-test-pack.mjs';
import { letters } from './letters.mjs';
import { trouble } from './trouble.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, SITE = 'http://localhost:5207/';
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const step = async (name, work) => { try { const problem = await work(); check(!problem, problem ? `${name}: ${problem}` : name); } catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } };
const server = await preview({ configFile: false, logLevel: 'error', preview: { port: 5207, strictPort: true } }), browser = await chromium.launch(exe), errors = [];

async function phone(locale, options = {}) {
  const context = await noTestPack(await browser.newContext({ locale, viewport: { width: 320, height: 640 }, ...options })), page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(SITE); await page.locator('main li').first().waitFor();
  if (options.serviceWorkers !== 'block') await page.locator('.state.ready').waitFor();
  return page;
}
// Every lesson we have, to know which ones exist in the student's language.
const packs = JSON.parse(readFileSync('dist/packs/index.json', 'utf8')), first = (p) => p.translationOf ?? p.id;
const shown = (page) => page.locator('main li strong[lang]:not(.here)').evaluateAll((all) => all.map((e) => ({ title: e.innerText, language: e.lang })));
// Lessons shown in another language although there is one in the student's own.
const missed = (list, code) => list.map((s) => packs.find((p) => p.title === s.title && p.language === s.language)).filter((p) => p.language !== code && packs.some((q) => q.language === code && first(q) === first(p))).map((p) => p.id);
// Nothing a student can press may move while the first screen opens, or their tap lands on something else. This watches
// every frame. The lessons and the answer about storage come late on purpose, one after the other, as on a slow phone.
const slowly = () => {
  const late = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess');
  Object.defineProperty(IDBOpenDBRequest.prototype, 'onsuccess', { ...late, set(f) { late.set.call(this, (e) => setTimeout(() => f.call(this, e), 300)); } });
  navigator.storage.persisted = () => new Promise((done) => setTimeout(done, 250, false));
  window.moved = []; const at = new Map();
  const look = () => {
    for (const e of document.querySelectorAll('.home button')) {
      if (!e.checkVisibility({ visibilityProperty: true })) continue;
      const top = Math.round(e.getBoundingClientRect().top + scrollY), was = at.get(e), name = e.getAttribute('aria-label') ?? e.innerText.split('\n')[0].trim();
      if (was !== undefined && Math.abs(top - was) > 1) window.moved.push(`${name} by ${top - was} px`);
      at.set(e, top);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
const title = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
// Moves with the Tab key only, as someone without a mouse does, and then presses the button.
async function press(page, name) {
  const seen = [];
  await page.getByRole('button', { name }).first().waitFor(); // the buttons come with the lessons, and nobody can press them before
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const [text, label, hidden] = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return [e.innerText?.split('\n')[0].trim(), e.getAttribute('aria-label'), Math.max(-r.top, r.bottom - innerHeight)]; });
    seen.push(label ?? text);
    if (text === name || label === name) { if (hidden >= 1) throw new Error(`${name} has the focus, but ${hidden} px of it are out of sight`); return page.keyboard.press('Enter'); }
  }
  throw new Error(`the Tab key never reaches “${name}”: ${[...new Set(seen)].join(' | ')}`);
}

try {
  const pages = new Map(); // every phone visits once, and then there is no internet
  for (const locale of ['en-US', 'es-MX', 'it-IT', 'hi-IN']) pages.set(locale, await phone(locale));
  for (const [locale, w] of [['en-US', en], ['es-MX', es], ['it-IT', it], ['hi-IN', hi]]) for (const lessons of ['one lesson', 'two lessons']) await step(`with ${lessons}, no button moves while the first screen opens, ${locale}`, async () => {
    const page = await phone(locale); await page.locator('.ask button[aria-pressed=true]').click(); await page.locator('nav .to-language').waitFor();
    if (lessons === 'two lessons') { await page.locator('nav button').first().click(); await page.locator('main li button').first().click(); await page.locator('main li').nth(1).waitFor(); await page.locator('.home').waitFor(); }
    await page.addInitScript(slowly); await page.reload(); await page.locator('main li').first().waitFor(); await page.waitForTimeout(500);
    const [moved, notice, buttons] = await page.evaluate(() => [window.moved, !!document.querySelector('.storage-notice'), document.querySelectorAll('.home button').length]);
    // The words beside the name change when the app is ready to work offline, and must not change the height of the top.
    const tall = []; for (const font of ['', 'wide']) { await letters(page, font); tall.push(...await page.evaluate((all) => { const state = document.querySelector('.state'), header = document.querySelector('header'), now = state.textContent; return [now, ...all].map((words) => { state.textContent = words; return header.offsetHeight; }); }, [w['app.saving'], w['app.offline'], w['offline.failed']])); }
    await page.context().close();
    if (notice !== (lessons === 'two lessons') || buttons < 8) return `this proves nothing: notice ${notice}, ${buttons} buttons`;
    return moved.length ? moved.slice(0, 4).join(', ') : new Set(tall).size > 1 ? `the top is ${tall} px tall` : '';
  });
  await step('if the storage never answers, the buttons still come after a few seconds, so nobody is stuck', async () => {
    const page = await phone('en-US'); await page.addInitScript(() => { Object.defineProperty(IDBOpenDBRequest.prototype, 'onsuccess', { set() {} }); });
    await page.reload(); await page.locator('.hero').waitFor(); const library = page.getByRole('button', { name: en['home.library'] }), early = await library.isVisible();
    await library.click({ timeout: 6000 }); await title(page, en['home.library']); await page.context().close(); return early && 'they were there at once, so this proves nothing';
  });
  // The new lesson is below the hero and the other buttons, so nobody would know that it is there.
  for (const way of ['a download', 'a file from a friend']) await step(`after ${way}, the new lesson is in view, says that it is saved, and is where the keyboard and a screen reader are`, async () => {
    const page = await phone('en-US'), SAVED = en['saved.new'] ?? 'nothing yet'; await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('nav button').first().click(); const get = page.getByRole('button', { name: /^Download .*: / }).first(); await get.waitFor();
    const name = (await get.getAttribute('aria-label')).split(': ').slice(1).join(': ');
    if (way === 'a download') await get.click();
    else { await page.goBack(); await page.getByRole('button', { name: en['home.receive'] }).click(); await page.locator('input[type=file]').setInputFiles(`dist/packs/${JSON.parse(readFileSync('dist/packs/index.json', 'utf8')).find((p) => p.title === name).id}.studypack`); }
    await page.locator('.home').waitFor(); const card = page.locator('main li', { hasText: name }); await card.waitFor(); await page.waitForTimeout(400);
    const seen = await card.evaluate((li) => { const { top, bottom } = li.getBoundingClientRect(), on = document.activeElement; return { inView: top >= 0 && bottom <= innerHeight, open: li.contains(on) && on.matches('.open'), about: document.getElementById(on.getAttribute('aria-describedby'))?.innerText ?? '' }; });
    const good = seen.inView && seen.open && seen.about.includes(SAVED), cards = await page.locator('main li .here').count();
    await page.keyboard.press('Enter'); await page.locator('article h1').waitFor(); await page.goBack(); await card.waitFor(); await page.waitForTimeout(400);
    const later = await page.locator('main li .here').count(); await page.context().close(); // it is not new any more
    return good && cards === 1 && later === 0 ? '' : JSON.stringify({ name, ...seen, cards, later });
  });
  await step('after a download, “Start a quiz” stays and starts the newest lesson, and so does the hint about titles until they have more than three', async () => {
    const page = await phone('en-US'), seen = [], names = [], hint = page.getByText(en['home.about'], { exact: true });
    for (let n = 2; n <= 4; n++) {
      await page.locator('nav button').first().click(); const get = page.getByRole('button', { name: /^Download .*: / }).first(); await get.waitFor();
      names.push((await get.getAttribute('aria-label')).split(': ').slice(1).join(': ')); await get.click(); await page.locator('.home li .here').waitFor();
      seen.push([n, (await page.locator('.hero .actions button').allInnerTexts()).map((x) => x.trim()).join(' | '), await hint.count()]);
    }
    const both = `${en['home.firstQuiz']} | ${en['home.receive']}`, good = JSON.stringify(seen) === JSON.stringify([[2, both, 1], [3, both, 1], [4, both, 0]]);
    if (!good) { await page.context().close(); return JSON.stringify(seen); }
    await page.locator('.hero .main').click(); await page.locator('.choice').first().waitFor(); const quiz = await page.locator('main').innerText(); await page.context().close();
    return quiz.includes(names.at(-1)) ? '' : `it starts another quiz than ${names.at(-1)}: ${quiz.slice(0, 120)}`;
  });
  // Leaving the screen while a pack downloads: the reason must still reach the student. This one needs the server.
  await step('a download that fails after they have left “Find my class” is explained on the first screen', async () => {
    const page = await phone('en-US', { serviceWorkers: 'block' }); let stop; const wait = new Promise((r) => { stop = r; });
    await page.route('**/*.studypack', async (r) => { await wait; await r.abort(); });
    await page.getByRole('button', { name: en['home.library'] }).click(); await page.getByRole('button', { name: en['class.title'] }).click();
    await page.getByRole('combobox').first().selectOption({ index: 1 }); await page.getByRole('button', { name: /^Download/ }).first().click();
    await page.goBack(); await title(page, en['home.title']); stop();
    const said = await page.getByRole('alert').innerText(); await page.context().close();
    return said === en['error.offline'] ? '' : said;
  });
  await server.close();
  for (const [locale, w] of [['en-US', en], ['es-MX', es], ['it-IT', it], ['hi-IN', hi]]) {
    const page = pages.get(locale), named = (name) => `${name}, ${locale}`, fits = async (where) => { const t = await trouble(page); return t && `${where}: ${t}`; };
    await page.context().setOffline(true); await page.reload(); await page.locator('main li').first().waitFor();
    await step(named('the first screen still fits, and the quiz and receiving are still its main buttons'), async () => {
      const main = await page.locator('.hero .actions button').allInnerTexts();
      const shape = () => page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(); return [y('.home > nav').top - y('.hero').bottom, y('.on-device').height]; }), [gap] = await shape(); await letters(page, 'Arial'); const [, line] = await shape(); await letters(page, '');
      if (gap < 8) return `only ${gap} px between the purple box and the cards under it`;
      if (locale === 'en-US' && line > 60) return `“On this device” and its button take ${line} px, so they are not on one line`;
      // Once they have chosen a language, that question goes and a language button comes.
      await page.locator('.ask button[aria-pressed=true]').click(); await page.locator('nav .to-language').waitFor(); const [after] = await shape();
      if (after < 8) return `only ${after} px between the purple box and the cards under it, once a language is chosen`;
      return JSON.stringify(main) !== JSON.stringify([w['home.firstQuiz'], w['home.receive']]) ? JSON.stringify(main) : fits('home');
    });
    await step(named('from the library to “Find my class”, and back to the library'), async () => {
      await press(page, w['home.library']); await title(page, w['home.library']);
      const first = await page.locator('main button, main select').first().innerText(), bad = await fits('library');
      if (!first.startsWith(w['class.title'])) return `the first thing in the library is ${first}`;
      await press(page, w['class.title']); await title(page, w['class.title']);
      await page.getByRole('combobox').first().selectOption({ index: 1 }); await page.locator('main section li').first().waitFor();
      const bad2 = await fits('class'); await press(page, w['class.library']); await title(page, w['home.library']); return bad || bad2;
    });
    await step(named('lessons in their own language come first in the library, and are the ones offered in “Find my class”'), async () => {
      const code = locale.slice(0, 2), list = await (async () => { await page.locator('main li').first().waitFor(); return shown(page); })(), own = packs.filter((p) => p.language === code).length;
      const first = list.slice(0, own).filter((s) => s.language !== code).map((s) => s.title), once = new Set(packs.map((p) => p.translationOf ?? p.id)).size;
      if (!own || first.length || missed(list, code).length || list.length !== once) return JSON.stringify({ own, notFirst: first, missed: missed(list, code), shown: list.length, lessons: once });
      await page.getByRole('button', { name: w['class.title'] }).click(); await title(page, w['class.title']); const box = page.getByRole('combobox').first(), found = []; await box.waitFor();
      for (let i = 1, n = await box.locator('option').count(); i < n; i++) { await box.selectOption({ index: i }); await page.locator('main section li').first().waitFor(); found.push(...await shown(page)); }
      // Countries and the notice are in their language too. The name of a board stays as it is officially written.
      const places = (await box.locator('option').allInnerTexts()).slice(1).map((o) => o.split(': ')[0]), country = (c) => new Intl.DisplayNames([code], { type: 'region' }).of(c);
      const want = [...new Set([w['class.england'], ...['BD', 'IN', 'IT', 'NP', 'PK', 'RW', 'ZA', 'ES', 'TZ', 'UG'].map(country)])].sort(), got = [...new Set(places)].sort();
      if (JSON.stringify(got) !== JSON.stringify(want)) return `countries: ${got}`;
      await box.selectOption({ label: `${country('IN')}: Central Board of Secondary Education (CBSE)` }); const notice = await page.locator('main section > .fine').last().innerText();
      if (notice !== `${w['class.notApproved']} ${w['class.notConnected'].replaceAll('{board}', 'CBSE')}`) return `the notice says: ${notice}`;
      if (code === 'en' && notice !== 'Nobody at the exam board or ministry has approved these packs. Study Pack is not connected with CBSE.') return `the English notice changed: ${notice}`;
      const bad = await trouble(page); if (bad) return bad;
      await page.getByRole('button', { name: w['class.library'] }).click(); await title(page, w['home.library']);
      return missed(found, code).length || !found.some((s) => s.language === code) ? JSON.stringify([...new Set(missed(found, code))]) : '';
    });
    await step(named('each subject is in the library’s list once, and choosing it shows its lessons in every language'), async () => {
      await page.goto(SITE); await page.getByRole('button', { name: w['home.library'] }).click(); await page.locator('main li').first().waitFor();
      const code = locale.slice(0, 2), originals = packs.filter((p) => !p.translationOf), subjects = [...new Set(originals.map((p) => p.subject))], box = page.locator('main select');
      const options = await box.locator('option').evaluateAll((all) => all.slice(1).map((o) => [o.value, o.textContent, o.lang])), wrong = [];
      if (options.length !== subjects.length) return `${options.length} subjects, and there are ${subjects.length}: ${options.map((o) => o[1])}`;
      for (const [value, name, lang] of options) {
        await box.selectOption(value); const got = (await shown(page)).map((s) => first(packs.find((p) => p.title === s.title && p.language === s.language))).sort();
        const subject = originals.find((p) => p.id === got[0])?.subject, all = originals.filter((p) => p.subject === subject);
        if (String(got) !== String(all.map((p) => p.id).sort())) wrong.push(`${name} shows ${got}`);
        const own = packs.some((p) => p.language === code && all.some((q) => q.id === first(p))); if ((lang === code) !== own) wrong.push(`${name} is named in ${lang}`);
      }
      await box.selectOption(''); return wrong.join(', ');
    });
    await step(named('the same lesson is described with the same words in the library and in “Find my class”'), async () => {
      const cards = () => page.locator('main li').evaluateAll((all) => all.map((li) => [li.querySelector('strong').innerText, li.querySelector('small').innerText.split(' · ').at(-1), li.innerText, li.querySelector('button').innerText, li.querySelector('button').getAttribute('aria-label')]));
      const before = new Map((await cards()).map((c) => [c[0], c])); await page.getByRole('button', { name: w['class.title'] }).click(); await page.locator('main select').first().selectOption({ index: 1 }); await page.locator('main li').first().waitFor();
      const now = await cards(); await page.getByRole('button', { name: w['class.library'] }).click(); await title(page, w['home.library']);
      const wrong = now.filter(([name, , text, button, label]) => { const b = before.get(name); return !b || b[3] !== button || b[4] !== label || !text.includes(b[1]); });
      return !now.length ? 'no lessons, so this proves nothing' : wrong.length ? `${wrong[0][0]}: ${wrong[0].slice(3)} | ${before.get(wrong[0][0])}`.replace(/\n/g, ' / ') : '';
    });
    await step(named('the Back button of the phone, and the one at the top, lead from there to the first screen'), async () => {
      await page.goBack(); await title(page, w['home.title']);
      await press(page, w['home.library']); await press(page, w['class.title']); await title(page, w['class.title']);
      await page.locator('header button').click(); await title(page, w['home.title']);
      return await page.evaluate(() => document.activeElement.tagName) === 'MAIN' ? '' : 'the focus is lost';
    });
    await step(named('a pack that is half written is kept when they leave with the Back button'), async () => {
      await press(page, w['make.title']); await title(page, w['make.title']); const bad = await fits('drafts');
      await press(page, w['make.new']); await page.getByLabel(w['make.packTitle'], { exact: true }).focus(); await page.keyboard.type('Rivers');
      await page.waitForTimeout(200); await page.goBack(); await title(page, w['home.title']); await page.reload();
      await press(page, w['make.title']); const again = w['make.continueOf'].replace('{title}', 'Rivers');
      await page.getByRole('button', { name: again, exact: true }).waitFor(); await press(page, again);
      const kept = await page.getByLabel(w['make.packTitle'], { exact: true }).inputValue(); return kept === 'Rivers' ? bad : `it says “${kept}”`;
    });
    await step(named('a finished pack opens ready to share, and is on the list with its own Share button'), async () => {
      const fill = (label, text) => page.getByLabel(label, { exact: true }).first().fill(text), choice = page.locator('.pick input:not([type=radio])');
      await fill(w['make.subject'], 'Geography'); await fill(w['make.heading'], 'Start'); await fill(w['make.text'], 'A river flows to the sea.');
      await page.locator('[data-part=question-1] textarea').first().fill('Where does a river flow?'); await choice.nth(0).fill('Uphill'); await choice.nth(1).fill('To the sea');
      await page.locator('.pick input[type=radio]').nth(1).check(); const bad = await fits('form');
      await page.getByRole('button', { name: w['make.addQuestion'] }).focus(); await press(page, w['make.make']); await title(page, w['send.heading']);
      if (!(await page.locator('main').innerText()).includes('Rivers')) return 'the Share screen shows another pack';
      const bad2 = await fits('send'), flashing = await page.locator('canvas').isVisible();
      await page.goBack(); await title(page, w['home.title']); const card = page.locator('main li', { hasText: 'Rivers' }); await card.waitFor();
      const share = await card.getByRole('button', { name: w['home.shareOf'].replace('{title}', 'Rivers') }).count(); return bad || bad2 || (flashing ? 'the codes flash before anyone starts them' : share === 1 ? '' : `${share} Share buttons`);
    });
    await page.context().close();
  }
  check(!errors.length, `no errors in the page ${errors.join('; ')}`);
} finally { await browser.close(); await server.close().catch(() => {}); }
console.log(process.exitCode ? 'Some checks failed.' : 'All passed.');
