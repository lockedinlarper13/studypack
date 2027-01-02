// Checks the app's words in a real browser: the first language, changing it with no internet, and what a screen sees.
import { chromium } from 'playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { noTestPack } from './no-test-pack.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5192/', OUT = `${process.cwd()}/.tmp/text-test`;

process.env.NODE_ENV = 'production';
await build({
  configFile: 'vite.config.ts', logLevel: 'error',
  build: {
    outDir: OUT, emptyOutDir: true,
    rollupOptions: { // the normal app, plus the engine and the words under names this test can load
      input: { index: 'index.html', engine: 'src/engine.ts', words: 'src/text/words.ts' }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (f) => (f.name === 'index' ? 'assets/[name]-[hash].js' : `${f.name}.js`) },
    },
  },
});
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5192, strictPort: true } });
const browser = await chromium.launch(exe);

async function phone(work, { locale = 'en-US', offline = false, route } = {}) {
  const context = await noTestPack(await browser.newContext({ locale, serviceWorkers: offline ? 'allow' : 'block' })), page = await context.newPage();
  if (route) await page.route('**/assets/*.js', route);
  await page.goto(SITE + (offline ? '' : 'icon-192.png'));
  if (offline) { await page.evaluate(() => navigator.serviceWorker.ready.then(() => {})); await page.reload(); await context.setOffline(true); await page.reload(); }
  const result = await page.evaluate(`(async () => {
    const e = await import('/engine.js'), w = await import('/words.js'), root = document.documentElement;
    root.lang ||= 'en'; // as index.html does
    const gone = () => e.openPack('nothing').then(() => 'no error', (x) => x.message);
    return (${work})({ e, w, root, gone });
  })()`).catch((x) => x.message.split('\n')[0]);
  await context.close();
  return result;
}
const GONE = { en: 'That pack is no longer on this phone.', es: 'Ese paquete ya no está en este teléfono.', hi: 'वह पैक अब इस फ़ोन पर नहीं है।' };
const file = (code) => { // the built file with one language's words
  const start = { es: 'Hecho por un estudiante', it: 'Creato da uno studente', hi: 'एक विद्यार्थी ने बनाया' }[code];
  return readdirSync(`${OUT}/assets`).find((f) => f.endsWith('.js') && readFileSync(`${OUT}/assets/${f}`, 'utf8').includes(start));
};

try {
  let r = await phone(async ({ w, root, gone }) => { await w.startWords(); return [root.lang, root.dir, await gone()]; }, { locale: 'es-MX' });
  check(same(r, ['es', 'ltr', GONE.es]), `a phone in Mexican Spanish starts in Spanish, before anyone chooses: ${JSON.stringify(r)}`);
  r = await phone(async ({ w, root, gone }) => { await w.startWords(); return [root.lang, await gone()]; }, { locale: 'ja' });
  check(same(r, ['en', GONE.en]), `a phone in a language the app does not have starts in English: ${JSON.stringify(r)}`);

  r = await phone(async ({ e, root, gone }) => { const seen = []; for (const code of ['hi', 'es', 'en']) { await e.setLanguage(code); seen.push([root.lang, await gone()]); } return seen; }, { offline: true });
  check(same(r, [['hi', GONE.hi], ['es', GONE.es], ['en', GONE.en]]), `with no internet, it changes to languages this phone has never opened: ${JSON.stringify(r)}`);

  r = await phone(async ({ e }) => {
    await e.listPacks(); // adds the pack that comes with the app
    const label = async () => [(await e.listPacks())[0].label, (await e.getLibrary())[0].label, (await e.getCurricula()).flatMap((c) => c.courses.flatMap((x) => x.packs))[0]?.label, e.packLabel(await e.openPack((await e.listPacks())[0].id))];
    await e.setLanguage('it'); const italian = await label(); await e.setLanguage('en');
    return { italian: [...new Set(italian)], english: [...new Set(await label())] };
  });
  check(r.italian?.every((x) => /^Scritto/.test(x)) && r.english?.every((x) => /^Written/.test(x)), `labels follow the language everywhere, and nothing saved is in the old one: ${JSON.stringify(r)}`);

  r = await phone(async ({ e }) => {
    await e.setLanguage('es');
    const draft = { title: 'Mi paquete', subject: 'Ciencias', lesson: [{ heading: 'H', body: 'B' }], questions: [{ prompt: '¿?', choices: ['a'], answer: 0 }] };
    const problem = await e.makePack(draft).catch((x) => [x.code, x.message]);
    const made = await e.makePack({ ...draft, questions: [] });
    const level = [made.level, (await e.listPacks())[0].level, (await e.openPack(made.id)).level]; await e.setLanguage('it'); level.push((await e.openPack(made.id)).level);
    return { problem, made: [made.language, made.label], level };
  });
  check(same(r, { problem: ['error.fewChoices', 'La pregunta 1 necesita al menos 2 opciones.'], made: ['es', 'Hecho por un estudiante'], level: ['Cualquier nivel', 'Cualquier nivel', 'Cualquier nivel', 'Qualsiasi livello'] }), `making a pack in Spanish on an English phone: the message and the pack are in Spanish, and its level follows the app: ${JSON.stringify(r)}`);

  // The app itself
  const context = await noTestPack(await browser.newContext({ locale: 'es' })), page = await context.newPage(), seen = [];
  await page.exposeFunction('seen', (lang) => seen.push(lang));
  await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector('#root main') && !window.drawn) { window.drawn = true; window.seen(document.documentElement.lang); } }).observe(document, { childList: true, subtree: true }));
  await page.goto(SITE); await page.locator('h1').first().waitFor();
  check(same(seen, ['es']), `the app is already in Spanish when the first screen is drawn: ${JSON.stringify(seen)}`);
  await context.close();

  const spanish = file('es');
  r = await phone(async ({ w, root }) => { const from = performance.now(); await w.startWords(); const waited = performance.now() - from, first = root.lang; await new Promise((d) => setTimeout(d, 1500)); return { ok: waited > 1900 && waited < 2600, first, then: root.lang }; },
    { locale: 'es', route: async (x) => { if (x.request().url().includes(spanish)) await new Promise((d) => setTimeout(d, 3000)); await x.continue(); } });
  check(same(r, { ok: true, first: 'en', then: 'es' }), `a slow connection starts in English after 2 seconds, then changes: ${JSON.stringify(r)}`);
  r = await phone(async ({ e, root, gone }) => { await e.setLanguage('es'); return [e.getLanguage(), root.lang, await gone()]; }, { route: (x) => (x.request().url().includes(spanish) ? x.abort() : x.continue()) });
  check(same(r, ['es', 'en', GONE.en]), `if the words cannot be opened, the choice is kept and the old words stay: ${JSON.stringify(r)}`);

  const sizes = ['es', 'it', 'hi'].map((code) => [code, gzipSync(readFileSync(`${OUT}/assets/${file(code)}`)).length]);
  check(new Set(['es', 'it', 'hi'].map(file)).size === 3 && sizes.every(([, n]) => n < 20_000), `each language is a file of its own, under 20 KB: ${sizes.map(([c, n]) => `${c} ${(n / 1024).toFixed(1)} KB`).join(', ')}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
