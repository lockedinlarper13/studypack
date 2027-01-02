// What a student sees while the app's script is still on its way, on a slow link. Build first, then: node tests/e2e/start.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

const port = 5177, SITE = `http://localhost:${port}/`, server = await preview({ preview: { port, strictPort: true } });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };

// Opens the app and holds back everything but the page itself until go(): a slow phone gets the page first.
async function slow({ width = 320, locale = 'en-GB', before, clock, broken } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 640 }, locale, serviceWorkers: 'block' }), page = await context.newPage();
  const errors = [], asked = []; page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); page.on('pageerror', (e) => errors.push(e.message)); page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  if (before) await page.addInitScript(before);
  if (clock) await page.clock.install();
  let go; const held = new Promise((done) => { go = done; });
  await page.route(/assets\/rest-[^/]*\.js$/, () => {}); // the other screens never come here, so nothing below can be waiting for them: parts.mjs
  await page.route(/assets\/(index-[^/]*\.js|[^/]*\.css)$/, async (route) => { if (broken?.()) return route.abort(); await held; await route.continue(); });
  await page.goto(SITE, { waitUntil: 'commit' }); await page.waitForTimeout(700);
  return { page, errors, asked, go, close: () => context.close() };
}
// The name in the top bar: what it says, and exactly where and how it is drawn.
const bar = (page) => page.evaluate(() => {
  const name = document.querySelector('header .name'); if (!name) return null;
  const box = (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height].map((n) => Math.round(n * 10) / 10); };
  return JSON.stringify({ text: name.textContent, name: box(name), icon: box(name.querySelector('svg')), drawn: name.querySelector('svg').innerHTML, bar: box(document.querySelector('header')) });
});

try {
  for (const [width, locale] of [[320, 'en-GB'], [390, 'hi-IN'], [1280, 'es-MX']]) {
    const { page, errors, asked, go, close } = await slow({ width, locale }), first = await bar(page), said = await page.locator('body').innerText();
    check(!!first && said.trim() === 'Study Pack', `${width} px, ${locale}: the name shows before the script arrives, and nothing in another language (${JSON.stringify(said.trim())})`);
    go(); await page.locator('.home .hero .main').waitFor(); const then = await bar(page); await page.waitForTimeout(300);
    check(asked.some((path) => /^\/assets\/tiger-poses-/.test(path)), `${width} px, ${locale}: the tiger is found`);
    check(first === then, `${width} px, ${locale}: the bar does not move or change when the app takes over${first === then ? '' : `: ${first} then ${then}`}`);
    check(await page.locator('header').count() === 1 && !errors.length, `${width} px, ${locale}: there is one bar, and no error ${errors.join('; ')}`);
    await close();
  }
  // A script that never comes must not leave the student looking at an empty page. Each language says it in its own words.
  const SAID = {
    'en-GB': ['Still loading. Keep this page open.', 'The app could not be opened. Check your internet, then try again.', 'Try again'],
    'es-MX': ['Todavía se está cargando. Deja esta página abierta.', 'No se pudo abrir la aplicación. Revisa tu conexión a internet e inténtalo de nuevo.', 'Intentar de nuevo'],
    'it-IT': ['Caricamento ancora in corso. Lascia aperta questa pagina.', 'Non è stato possibile aprire l’app. Controlla la connessione a internet e riprova.', 'Riprova'],
    'hi-IN': ['अभी लोड हो रहा है। यह पेज खुला रखें।', 'ऐप नहीं खुल सका। अपना इंटरनेट जाँचें, फिर दोबारा कोशिश करें।', 'दोबारा कोशिश करें'],
  };
  const says = (page) => page.locator('main').innerText({ timeout: 1500 }).catch(() => ''), one = (text) => text.replace(/\s+/g, ' ').trim();
  for (const [locale, [, failed, again]] of Object.entries(SAID)) {
    let no = true; const { page, go, close } = await slow({ locale, broken: () => no }), first = await bar(page), said = one(await says(page));
    check(said === `${failed} ${again}` && await page.locator(`main[lang=${locale.slice(0, 2)}] [role=alert]`).count() === 1, `${locale}: if the script fails, the page says so, in a language a screen reader knows: ${said || 'nothing'}`);
    check(await page.evaluate(() => document.documentElement.scrollWidth) <= 320 && !!first, `${locale}: it fits a 320 px screen, under the same bar`);
    no = false; go(); await page.getByRole('button', { name: again }).click({ timeout: 1500 }).catch(() => {});
    check(await page.locator('.home .hero .main').waitFor({ timeout: 5000 }).then(() => true, () => false) && !(await page.locator('body').innerText()).includes(failed), `${locale}: "${again}" opens the app, and the message is gone`);
    await close();
  }
  {
    const [slowly, failed, again] = SAID['en-GB'], { page, go, close } = await slow({ clock: true }), first = await bar(page), said = [];
    for (const seconds of [10, 6, 60, 20]) { await page.clock.runFor(seconds * 1000); said.push(one(await says(page))); }
    check(JSON.stringify(said) === JSON.stringify(['', slowly, slowly, `${failed} ${again}`]), `a slow script: nothing after 10 s, "still loading" after 16 s, and a way out after 96 s: ${JSON.stringify(said)}`);
    check(await bar(page) === first, 'and the bar has not moved');
    go(); await page.locator('.home .hero .main').waitFor(); await page.clock.runFor(100_000);
    check(!(await page.locator('body').innerText()).includes(failed), 'if it does arrive after all, the app takes over and the message stays away'); await close();
  }
  // Every extra file costs a slow phone about half a second before the buttons work, so the first screen waits for none.
  {
    const { page, asked, go, close } = await slow(), before = asked.length; go(); await page.locator('.home:not(.waiting) li').first().waitFor();
    const extra = asked.slice(before).filter((path) => /\.(js|json)$/.test(path) && !/\/(workbox-window|rest-)/.test(path));
    check(!extra.length, `the student's packs show without fetching one more file ${extra.join(', ')}`);
    await close();
  }
  // A language is one file, with the words and the first pack in it. More files would mean more waiting, one after the other.
  for (const [locale, code] of [['hi-IN', 'hi'], ['es-MX', 'es'], ['it-IT', 'it']]) {
    const { page, asked, go, close } = await slow({ locale }), before = asked.length; go(); await page.locator('.home:not(.waiting) li').first().waitFor();
    const extra = asked.slice(before).filter((path) => /\.(js|json)$/.test(path) && !/\/(workbox-window|rest-)/.test(path)), title = await page.locator('.home li').first().getAttribute('lang') ?? await page.locator('.home li [lang]').first().getAttribute('lang');
    check(asked.filter((path) => new RegExp(`/${code}-[^/]*\\.js$`).test(path)).length === 1 && extra.filter((path) => !new RegExp(`/${code}-`).test(path)).length === 0, `${code}: the words and the first pack are one file (${extra.join(', ')})`);
    check(title === code && await page.evaluate(() => document.documentElement.lang) === code, `${code}: the screen and the first pack are in that language`);
    await close();
  }
  // The language is asked for together with the script, not after it. The student's choice counts before the phone's language.
  const chosen = (code) => `localStorage.setItem('language', '${code}')`, noStorage = `Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })`;
  for (const [what, options, code] of [
    ['a Hindi phone', { locale: 'hi-IN' }, 'hi'], ['an English phone', { locale: 'en-GB' }, null], ['a phone in a language we do not have', { locale: 'fi-FI' }, null],
    ['Spanish chosen on a Hindi phone', { locale: 'hi-IN', before: chosen('es') }, 'es'], ['English chosen on a Hindi phone', { locale: 'hi-IN', before: chosen('en') }, null],
    ['a Hindi phone that blocks storage', { locale: 'hi-IN', before: noStorage }, 'hi'],
  ]) {
    const { page, asked, errors, go, close } = await slow(options), languages = () => asked.map((path) => /\/([a-z]{2})-[^/]*\.js$/.exec(path)?.[1]).filter(Boolean), early = languages().join();
    go(); await page.locator('.home .hero .main').waitFor(); await page.waitForTimeout(300);
    check(early === (code ?? '') && languages().join() === early && await page.evaluate(() => document.documentElement.lang) === (code ?? 'en') && !errors.length,
      `${what}: ${code ? `${code} is asked for before the script arrives, and only once` : 'no language file is asked for'} (${early || 'none'}, then ${languages().join() || 'none'}) ${errors.join('; ')}`);
    await close();
  }
  // Everything is saved for offline one file at a time. The small ones go first, so that their waiting hides behind the big pictures.
  {
    const list = [...readFileSync('dist/sw.js', 'utf8').matchAll(/url:"([^"]+)"/g)].map((m) => m[1]), size = (path) => statSync(`dist/${path}`).size;
    const big = list.findIndex((path) => size(path) > 50_000), late = list.slice(big).filter((path) => size(path) < 50_000 && !/^(icon-\d+\.png|manifest\.webmanifest)$/.test(path));
    const built = readdirSync('dist/assets').filter((name) => !list.includes(`assets/${name}`));
    check(big > 0 && !late.length, `the small files are saved first ${late.join(', ')}`); check(!built.length, `and every built file is on the list ${built.join(', ')}`);
  }
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
