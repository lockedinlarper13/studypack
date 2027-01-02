// Choosing a language: once when the app first opens, and later from the home screen. languages.mjs tests the engine's half.
// Run `npm run build` first. Needs a Playwright Chromium, or CHROME_PATH.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs'; // the quiz takes no taps for a moment after each new screen
import { textSize } from './text-size.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, SITE = 'http://localhost:5186/';
const NAMES = { en: 'English', es: 'Español', it: 'Italiano', hi: 'हिन्दी' }, TITLE = { en: 'My packs', es: 'Mis paquetes', it: 'I miei pacchetti', hi: 'मेरे पैक' };
const STARTER = { en: 'Working with percentages', es: 'Cómo usar los porcentajes', hi: 'प्रतिशत के सवाल हल करना' };
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const step = async (name, work) => { try { const problem = await work(); check(!problem, problem ? `${name}: ${problem}` : name); } catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } };
const server = await preview({ configFile: false, logLevel: 'error', preview: { port: 5186, strictPort: true } }), browser = await chromium.launch(exe);

async function phone(locale, options = {}) {
  const context = await noTestPack(await browser.newContext({ locale, viewport: { width: 320, height: 640 }, ...options })), page = await context.newPage();
  page.on('pageerror', (e) => check(false, `a page error: ${e.message}`));
  await page.goto(SITE); await page.locator('main li').first().waitFor();
  if (options.serviceWorkers !== 'block') await page.locator('.state.ready').waitFor();
  page.setDefaultTimeout(4000); // only now, because opening the app takes longer than this on a very busy computer
  return page;
}
const b = (page, name) => page.getByRole('button', { name, exact: true });
const ask = (page) => page.getByRole('group', { name: /language|idioma|lingua|भाषा/i }); // the choice on the first screen
const opener = (page) => page.locator('nav button', { hasText: NAMES.hi });
const lang = (page) => page.evaluate(() => document.documentElement.lang);
const picked = (page) => page.locator('main button[aria-pressed=true][lang]').evaluateAll((all) => all.map((e) => e.lang).join());
const inWords = async (page, code) => { await page.getByRole('heading', { name: TITLE[code], exact: true }).waitFor(); return await lang(page) === code; };
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth);
const titles = (page) => page.locator('main li .open strong').allInnerTexts();
const rows = (page, store) => page.evaluate((store) => new Promise((done) => {
  const open = indexedDB.open('studypack');
  open.onsuccess = () => { const all = open.result.transaction(store).objectStore(store).getAll(); all.onsuccess = () => { open.result.close(); done(all.result.length); }; };
}), store);

try {
  await step('the first time, it asks for a language, each in its own words, with the language of the phone picked', async () => {
    const page = await phone('hi-IN'), all = await ask(page).getByRole('button').evaluateAll((x) => x.map((e) => [e.lang, e.innerText.replace('✓', '').trim()]));
    const now = await picked(page); await page.context().close();
    return JSON.stringify(all) !== JSON.stringify(Object.entries(NAMES)) ? JSON.stringify(all) : now !== 'hi' && `picked: ${now}`;
  });
  // The pack's own title starts below a 640 px screen with or without the question. This button opens it.
  for (const locale of ['en-US', 'es-MX', 'it-IT', 'hi-IN']) await step(`it leaves the button for the first pack on a small screen, and takes little room, ${locale}`, async () => {
    const page = await phone(locale); await ask(page).waitFor(); await page.locator('.actions .main svg').waitFor();
    const [below, tall] = await page.evaluate(() => [Math.round(document.querySelector('.actions .main').getBoundingClientRect().bottom - innerHeight), document.querySelector('.ask').offsetHeight]);
    const w = await wide(page); await page.context().close(); return w > 320 ? `${w} px wide` : below > 0 ? `the button is ${below} px below the screen` : tall > 90 && `the question is ${tall} px tall`;
  });
  await step('asking loads only the language of the phone', async () => {
    const context = await noTestPack(await browser.newContext({ locale: 'hi-IN', serviceWorkers: 'block' })), page = await context.newPage(), asked = [];
    page.on('request', (r) => { const m = /assets\/(es|it|hi)-/.exec(r.url()); if (m) asked.push(m[1]); });
    await page.goto(SITE); await ask(page).waitFor(); await page.waitForTimeout(500); await context.close(); return asked.join() !== 'hi' && `it loaded ${asked}`;
  });
  await step('one tap on the picked language is enough, and it never asks again, offline too', async () => {
    const page = await phone('hi-IN'); await ask(page).getByRole('button', { name: NAMES.hi }).click(); await ask(page).waitFor({ state: 'detached' });
    const lost = await page.evaluate(() => document.activeElement === document.body);
    await page.context().setOffline(true); await page.reload(); const ok = await inWords(page, 'hi'); await page.locator('main li').first().waitFor();
    const again = await ask(page).count(); await page.context().close(); return lost ? 'the keyboard is sent back to the top' : again ? 'it asks again' : !ok && 'it is not in Hindi';
  });
  await step('one tap on another language changes the app and the first pack', async () => {
    const page = await phone('en-US'); await ask(page).getByRole('button', { name: NAMES.es }).click();
    const ok = await inWords(page, 'es'); await page.getByText(STARTER.es).waitFor(); const now = await titles(page), again = await ask(page).count(); await page.context().close();
    return !ok ? 'the page does not say it is in Spanish' : again ? 'it still asks' : now.join() !== STARTER.es && `the packs are ${now}`;
  });
  await step('a phone in a language we do not have gets English, and can choose', async () => {
    const page = await phone('fr-FR'), now = await picked(page); await page.context().close(); return now !== 'en' && `picked: ${now}`;
  });

  await step('someone who cannot read the current language finds theirs on the home screen', async () => {
    const page = await phone('en-US'); await ask(page).getByRole('button', { name: NAMES.en }).click(); await opener(page).waitFor();
    const text = await opener(page).innerText(), marked = await opener(page).locator('[lang]').evaluateAll((x) => x.map((e) => `${e.lang} ${e.textContent}`));
    await opener(page).click(); await b(page, NAMES.hi).click(); await page.waitForFunction(() => document.documentElement.lang === 'hi');
    const said = await page.getByRole('status').filter({ hasText: 'हिन्दी' }).count(), kept = await page.evaluate(() => document.activeElement?.lang), now = await picked(page);
    await page.locator('.back').click(); const ok = await inWords(page, 'hi'); await page.context().close();
    if (!Object.values(NAMES).every((n) => text.includes(n)) || marked.length !== 4) return `the button says ${text} ${marked}`;
    return !said ? 'nothing says that it changed' : kept !== 'hi' ? `the keyboard is on ${kept}` : now !== 'hi' ? `picked: ${now}` : !ok && 'the home screen is not in Hindi';
  });
  await step('Hindi, then English, then Hindi, with no internet: packs, favorites, nicknames and missed questions all stay', async () => {
    const page = await phone('hi-IN'); await page.context().setOffline(true);
    await ask(page).getByRole('button', { name: NAMES.hi }).click(); await opener(page).waitFor();
    await page.locator('[id^=star-]').first().click(); await page.locator('li[data-favorite]').waitFor();
    await page.locator('li button[aria-label*="नाम"]').first().click(); await page.locator('dialog input').fill('मेरा गणित'); await page.locator('dialog button[type=submit], dialog .main').first().click();
    await page.locator('.actions .main').click(); let missed = 0;
    for (let i = 0; i < 9 && !missed; i++) { await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor(); missed = await page.locator('.bad.feedback').count(); if (!missed) await press(page, page.locator('button.main')); }
    await page.locator('.back').click(); await opener(page).waitFor();
    const look = async () => JSON.stringify([await titles(page), await page.locator('li[data-favorite]').count(), await rows(page, 'packs'), await rows(page, 'progress')]), before = await look(), seen = [];
    for (const code of ['en', 'hi']) {
      await opener(page).click(); await b(page, NAMES[code]).click(); await page.waitForFunction((code) => document.documentElement.lang === code, code); await page.locator('.back').click();
      if (!await inWords(page, code)) seen.push(`not in ${code}`);
      await page.locator('li[data-favorite]').waitFor(); await page.waitForTimeout(300); const now = await look(); if (now !== before) seen.push(`${code}: ${now}, was ${before}`);
    }
    await page.context().close(); return !missed ? 'no question was missed, so this proves too little' : !before.includes('मेरा गणित') ? `no nickname: ${before}` : seen.join('; ');
  });
  await step('a pack we do not have in Hindi says so, and which language it is in', async () => {
    // Every pack can be in Hindi by now, so this phone gets a list without one of them.
    const page = await phone('hi-IN', { serviceWorkers: 'block' }); await page.route('**/packs/index.json', async (r) => { const all = await (await r.fetch()).json(); await r.fulfill({ json: all.filter((p) => p.id !== 'photosynthesis-hi') }); });
    await ask(page).getByRole('button', { name: NAMES.hi }).click(); await page.locator('nav button').first().click(); await page.locator('main li').first().waitFor();
    const english = page.locator('main li:has(strong[lang=en])'), n = await english.count(), all = (await english.allInnerTexts()).map((x) => x.normalize('NFC')); await page.context().close();
    return n !== 1 ? `${n} packs are not in Hindi, not 1` : all.find((x) => !x.includes('अंग्रेज़ी'.normalize('NFC')))?.replace(/\s+/g, ' ');
  });
  await step('all of it works with the keyboard alone', async () => {
    const page = await phone('en-US');
    const press = async (want) => { for (let i = 0; i < 30; i++) { await page.keyboard.press('Tab'); if (await page.evaluate((want) => document.activeElement?.innerText?.includes(want), want)) { await page.keyboard.press('Enter'); return; } } throw new Error(`cannot reach ${want}`); };
    // The question goes away a moment after the words change, and its buttons with it. And a new screen starts at its top.
    const atTheTop = () => page.waitForFunction(() => document.activeElement?.tagName === 'MAIN');
    await press(NAMES.it); if (!await inWords(page, 'it')) return 'not in Italian'; await ask(page).waitFor({ state: 'detached' }); await atTheTop();
    await press(NAMES.hi); await b(page, NAMES.es).waitFor(); await atTheTop(); await press(NAMES.es); await page.waitForFunction(() => document.documentElement.lang === 'es');
    await page.keyboard.press('Shift+Tab'); await page.locator('.back').focus(); await page.keyboard.press('Enter'); const ok = await inWords(page, 'es'); await page.context().close(); return !ok && 'not in Spanish';
  });
  for (const code of Object.keys(NAMES)) await step(`both places fit at 320 px, with normal and with double-size text, in ${code}`, async () => {
    const page = await phone(code), wrong = [];
    const fits = async (where) => { for (const size of ['', '200%']) { await textSize(page, size ? 200 : 100); await page.waitForTimeout(100); const w = await wide(page), small = await page.locator('main button[lang]:visible').evaluateAll((x) => x.filter((e) => e.offsetHeight < 44 || e.scrollWidth > e.clientWidth + 1).length); if (w > 320 || small) wrong.push(`${where} ${size}: ${w} px, ${small} buttons too small or cut off`); } await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); };
    await fits('first screen'); await ask(page).getByRole('button', { name: NAMES[code] }).click(); await opener(page).waitFor(); await fits('home'); await opener(page).click(); await b(page, NAMES[code]).waitFor(); await fits('language screen');
    await page.context().close(); return wrong.join('; ');
  });
  // The message beside the button is longest while the app saves itself for offline use. 131.25% is 21 px, the largest text
  // with both still side by side. The browser takes whole pixels only.
  for (const code of Object.keys(NAMES)) await step(`at 320 px the back button stays on one line beside every message, from normal to double-size text, in ${code}`, async () => {
    const page = await phone(code), file = await import(`../../src/text/${code}.ts`), words = file.default ?? file.en, wrong = [];
    await ask(page).getByRole('button', { name: NAMES[code] }).click(); await opener(page).click(); await page.locator('header .back').waitFor();
    for (const size of [100, 125, 131.25, 200]) { await textSize(page, size); await page.waitForTimeout(100); for (const key of ['app.saving', 'app.offline', 'offline.failed']) {
      const [lines, page320, cut] = await page.evaluate((message) => {
        const back = document.querySelector('header .back'), state = document.querySelector('.state'), range = document.createRange(); state.textContent = message; range.selectNodeContents(back);
        const b = back.getBoundingClientRect(), s = state.getBoundingClientRect(), apart = s.left >= b.right || s.top >= b.bottom;
        return [new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, document.documentElement.scrollWidth, !apart || [back, state].some((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)];
      }, words[key]);
      if (lines !== 1 || page320 > 320 || cut) wrong.push(`${size}% ${key}: ${lines} lines, ${page320} px wide${cut ? ', cut off or on top of each other' : ''}`);
    } }
    await page.context().close(); return wrong.join('; ');
  });
  await step('two quick taps on a slow connection: the last one counts, and nothing looks wrong', async () => {
    const page = await phone('en-US', { serviceWorkers: 'block' }); await page.route('**/assets/es-*.js', async (r) => { await new Promise((d) => setTimeout(d, 700)); await r.continue(); });
    await ask(page).getByRole('button', { name: NAMES.en }).click(); await opener(page).click();
    await b(page, NAMES.es).click(); const at = await picked(page); await b(page, NAMES.hi).click();
    await page.waitForTimeout(1200); const wrong = await page.getByRole('alert').count(), now = await lang(page), then = await picked(page);
    await page.context().close(); return at !== 'es' ? `a tap shows nothing until the words come: ${at}` : wrong ? 'it says that something failed' : (now !== 'hi' || then !== 'hi') && `the page is ${now}, picked ${then}`;
  });
  await step('someone who moves on with the keyboard while the words are still coming is not sent back to the top', async () => {
    const page = await phone('en-US', { serviceWorkers: 'block' }); let go; const held = new Promise((done) => { go = done; });
    await page.route(/\/assets\/it-/, async (route) => { await held; await route.continue(); });
    const at = () => page.evaluate(() => document.activeElement?.innerText);
    await b(page, NAMES.it).focus(); await page.keyboard.press('Enter'); for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    const outside = await page.evaluate(() => !document.activeElement.closest('.ask, header') && document.activeElement.tagName === 'BUTTON'); await page.evaluate(() => { window.mine = document.activeElement; });
    go(); await inWords(page, 'it'); await ask(page).waitFor({ state: 'detached' }); await page.waitForTimeout(300);
    const kept = await page.evaluate(() => document.activeElement === window.mine), now = await at(); await page.context().close();
    return !outside ? 'the test did not get past the question' : !kept && `the keyboard is on "${now?.slice(0, 30)}"`;
  });
  await step('a quiz opened while the words are still coming keeps the keyboard where it was', async () => {
    const page = await phone('en-US', { serviceWorkers: 'block' }); await page.route('**/assets/es-*.js', async (r) => { await new Promise((d) => setTimeout(d, 900)); await r.continue(); });
    await ask(page).getByRole('button', { name: NAMES.es }).click(); await page.locator('.actions .main').click(); await page.locator('.choice').first().focus();
    await page.waitForFunction(() => document.documentElement.lang === 'es'); await page.waitForTimeout(300);
    const kept = await page.evaluate(() => document.activeElement?.className); await page.locator('.back').click(); await opener(page).waitFor(); const again = await ask(page).count();
    await page.context().close(); return !kept?.includes('choice') ? `the keyboard is on "${kept}"` : again && 'it asks again';
  });
  await step('if the words cannot be opened, it says so, and the app goes on as it was', async () => {
    const page = await phone('en-US', { serviceWorkers: 'block' }); await page.route('**/assets/es-*.js', (r) => r.abort());
    await ask(page).getByRole('button', { name: NAMES.es }).click(); const said = await page.getByRole('alert').innerText().catch(() => 'nothing'), still = await ask(page).count(), now = await lang(page);
    await page.context().close(); return !/language/i.test(said) ? `it says ${said}` : !still ? 'the choice is gone' : now !== 'en' && `the page is ${now}`;
  });
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
