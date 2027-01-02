// The two screens for uploads, in an app built as if uploads were open: send a pack to the public library, and report one.
// The other end is our own upload program, on this computer, with a pretend database. Nothing leaves the computer.
// SHOTS=folder saves pictures of them, SIZE=390x844 uses another screen size, and PORT=5230 another port. With uploads closed, as they are now, no-uploads.mjs checks that none of this is there.
import { chromium } from 'playwright';
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { build, preview } from 'vite';
import { answer as program } from '../../scripts/uploads/program.ts';
import { packFromDraft } from '../../src/packs/make.ts';
import { decodePack, PackSchema } from '../../src/packs/pack.ts';
import { en } from '../../src/text/en.ts';
import es from '../../src/text/es.ts';
import hi from '../../src/text/hi.ts';
import it from '../../src/text/it.ts';
import { press } from './taps.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, PORT = Number(process.env.PORT ?? 5212), SITE = `http://localhost:${PORT}`, OUT = 'node_modules/.upload-screens-test/site';
const check = (ok, name, more = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || more === '' ? '' : `: ${String(more).slice(0, 400)}`}`); if (!ok) process.exitCode = 1; };
const fill = (word, values = {}) => word.replace(/\{(\w+)\}/g, (_, n) => values[n]);

const [WIDE, TALL] = (process.env.SIZE ?? '320x640').split('x').map(Number);

// What the preview has to say, made from the pack that was really sent. Each part is taken out by name, so a field that
// is added to packs later is left over, and then this fails until the preview shows it.
function previewOf(sent, t, language) {
  const left = [], rest = (o, where) => left.push(...Object.keys(o).map((k) => `${where}${k}`));
  const { formatVersion, id, title, language: of, subject, level, curriculum, class: forClass, madeBy, edition, lesson, questions, sources, ...more } = sent; rest(more, '');
  if (madeBy !== 'student' || sources.length) left.push('madeBy or sources'); // a student's pack has always the same ones
  const lines = [t('make.packTitle'), title, t('make.subject'), subject, ...(curriculum ? [t('make.curriculum'), curriculum] : []), ...(forClass ? [t('make.class'), forClass] : []), t('make.language'), new Intl.DisplayNames([language], { type: 'language' }).of(of)];
  for (const { heading, body, ...more } of lesson) { rest(more, 'lesson.'); lines.push(heading, body); }
  for (const [i, { prompt, choices, answer, explanation, reviewed, ...more }] of questions.entries()) {
    rest(more, 'questions.'); if (reviewed) left.push('a question that is marked as checked');
    lines.push(t('make.question', { n: i + 1 }), prompt, ...choices.flatMap((c, n) => (n === answer ? [c, `(${t('make.right')})`] : [c])), explanation);
  }
  lines.push(t('upload.byApp'), `${t('label.student')} · ${level === en['label.anyLevel'] ? t('label.anyLevel') : level} · ${id}`, t('upload.numbers', { n: edition, format: formatVersion }));
  return { left, text: lines.join(' ').replace(/\s+/g, ' ').trim() };
}
// Every field a pack can have. These two are refused in a pack from a student, so they are never sent.
const sortedKeys = (shape) => Object.keys(shape).sort().join();
const known = { pack: 'class,curriculum,edition,formatVersion,id,language,lesson,level,madeBy,questions,sources,subject,title,translationOf', lesson: 'body,heading', questions: 'answer,choices,explanation,prompt,reviewed' };

// ---- The other end ----
const saved = [], reports = [], asked = []; let says = 'yes';
const published = new Set(JSON.parse(readFileSync('public/packs/index.json', 'utf8')).map((p) => p.id));
const store = {
  receive: async (bytes) => { if (says !== 'yes') return says; const pack = JSON.stringify(decodePack(bytes)); if (saved.includes(pack)) return 'known'; saved.push(pack); return 'saved'; },
  isPublished: async (id) => says !== 'gone' && published.has(id),
  report: async (id, reason) => { if (says === 'broken') throw new Error('asleep'); if (says === 'busy') return 'busy'; reports.push({ id, reason }); return 'saved'; },
};
const other = createServer(async (q, r) => {
  const body = []; for await (const part of q) body.push(part);
  const bytes = Buffer.concat(body); asked.push({ method: q.method, headers: q.headers, bytes });
  if (says === 'nothing') return void q.socket.destroy();
  if (says === 'a page') return void r.writeHead(200, { 'content-type': 'text/html', 'access-control-allow-origin': SITE }).end('<h1>Sign in to the Wi-Fi</h1>');
  if (says === 'strange') return void r.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': SITE }).end('{"code":"<b>odd</b>","message":"<b>odd</b>"}');
  if (says === 'refused' && q.method === 'POST') return void r.writeHead(400, { 'content-type': 'application/json', 'access-control-allow-origin': SITE }).end('{"code":"not-ours","message":"odd"}');
  const reply = await program(new Request('http://x/', { method: q.method, headers: q.headers, ...(q.method === 'POST' && { body: Readable.toWeb(Readable.from([bytes])), duplex: 'half' }) }), store, SITE);
  setTimeout(async () => r.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer())), 150); // long enough to see "Sending…"
}).listen(0, '127.0.0.1');
await new Promise((done) => other.once('listening', done));

process.env.NODE_ENV = 'production'; process.env.VITE_UPLOADS = `http://127.0.0.1:${other.address().port}/`;
rmSync(OUT, { recursive: true, force: true }); await build({ logLevel: 'error', build: { outDir: OUT, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: PORT, strictPort: true } }), browser = await chromium.launch(exe);
const posts = () => asked.filter((a) => a.method === 'POST');

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });

// ---- The phone ----
const wrong = [];
async function phone(language, words) {
  const context = await browser.newContext({ viewport: { width: WIDE, height: TALL }, locale: language }); context.setDefaultTimeout(6000);
  const page = await context.newPage(); page.on('pageerror', (e) => wrong.push(e.message));
  const t = (key, values) => fill(words[key] ?? `(no word for ${key})`, values), button = (name) => page.getByRole('button', { name, exact: true }).first();
  await page.addInitScript((code) => localStorage.getItem('language') ?? localStorage.setItem('language', code), language);
  await page.goto(SITE); await page.locator('.home:not(.waiting) li').first().waitFor();
  const ask = page.locator('.ask button', { hasText: { en: 'English', es: 'Español', it: 'Italiano', hi: 'हिन्दी' }[language] }); if (await ask.count()) await press(page, ask.first());
  const home = async () => { await press(page, page.locator('header .back')); await page.locator('.home:not(.waiting) li').first().waitFor(); };
  const share = async (title) => { await press(page, page.getByRole('button', { name: t('home.shareOf', { title }), exact: true })); await page.getByRole('heading', { name: t('send.heading') }).waitFor(); await page.waitForTimeout(300); };
  const receive = async (bytes) => { await press(page, button(t('home.receive'))); await page.locator('input[type=file]').setInputFiles({ name: 'a.studypack', mimeType: 'application/gzip', buffer: Buffer.from(bytes) }); await page.locator('.home:not(.waiting) li').nth(2).waitFor(); };
  // Writes a pack with the real pack maker, which then shows the Share screen.
  const make = async (title, { subject = 'Biology', heading = 'What a cell is', text = 'The smallest living part.\n\n<b>It has parts too.</b>', prompt = 'Is a cell alive?', yes = 'Yes', no = 'No', why = 'It grows.', forClass } = {}) => {
    await press(page, page.locator('.on-device button')); await press(page, button(t('make.new')));
    const box = (name, n = 0) => page.getByRole('textbox', { name, exact: true }).nth(n);
    await box(t('make.packTitle')).fill(title); await box(t('make.subject')).fill(subject); await box(t('make.heading')).fill(heading); await box(t('make.text')).fill(text);
    if (forClass) { await page.locator('main details summary').first().click(); await box(t('make.curriculum')).fill(forClass[0]); await box(t('make.class')).fill(forClass[1]); }
    await box(t('make.prompt')).fill(prompt); await box(t('make.choice', { n: 1 })).fill(yes); await box(t('make.choice', { n: 2 })).fill(no); await page.getByRole('radio', { name: t('make.isRight', { n: 1 }) }).check();
    await box(t('make.why')).fill(why); await press(page, button(t('make.make'))); await page.getByRole('heading', { name: t('send.heading') }).waitFor(); await page.waitForTimeout(300);
  };
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('main *')].every((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.getBoundingClientRect().left >= -1));
  return { context, page, t, button, home, share, receive, make, fits, main: () => page.locator('main').innerText(), alert: () => page.locator('main [role=alert]').innerText() };
}
const draft = { title: 'From a friend', subject: 'Biology', language: 'en', lesson: [{ heading: 'Cells', body: 'Alive.' }], questions: [] };

try {
  // ---- Sending ----
  let p = await phone('en', en), { page, t } = p;
  await p.share('Working with percentages'); check(!await p.button(t('upload.title')).count(), 'a pack of ours has no button for sending it');
  await p.home(); await p.receive(await packFromDraft(draft, 'en')); await p.share('From a friend'); check(!await p.button(t('upload.title')).count(), 'nor has a pack that came from another student');
  await p.home(); await p.make('Cells of a leaf', { forClass: ['National plan', 'Year 9'] }); check(await p.button(t('upload.title')).count() === 1, 'a pack made on this phone has one');

  // By keyboard only, from here to the answer.
  const tab = async (at) => { for (let i = 0; i < 40; i++) { if (await at.evaluate((e) => e === document.activeElement)) return true; await page.keyboard.press('Tab'); } return false; };
  const reached = await tab(p.button(t('upload.title'))); await page.waitForTimeout(450); await page.keyboard.press('Enter');
  await page.getByRole('heading', { level: 1, name: t('upload.title') }).waitFor();
  await page.getByRole('heading', { name: t('upload.all') }).waitFor(); const shown = await p.main(), seen = (await page.locator('.everything').innerText()).replace(/\s+/g, ' ').trim();
  check([t('upload.person'), t('upload.free'), t('upload.stays'), t('upload.noName')].every((s) => shown.includes(s)) && /no name, email or account/.test(shown), 'it says that a person checks it first, who may use it, and that we ask for no name, email or account');
  check(!/anonym|private|(store|keep|save|collect)s? (nothing|no )|no personal/i.test(Object.entries(en).filter(([k]) => /^(upload|report)\./.test(k)).map(([, v]) => v).join('\n')), 'and never promises that no personal data is kept');
  check(asked.length === 0, 'nothing was sent yet', asked.length);

  const send = page.getByRole('button', { name: new RegExp(`^${t('upload.send', { size: '' }).replace(/[()]/g, '').trim()}`) }), tick = page.getByRole('checkbox', { name: t('upload.agree') });
  check(reached && await tab(send), 'the button can be reached with the keyboard'); await page.waitForTimeout(450); await page.keyboard.press('Enter');
  check(await p.alert() === t('upload.tick') && !asked.length && await tick.evaluate((e) => e === document.activeElement), 'without the tick it says to tick the box, goes there, and sends nothing');
  await page.keyboard.press('Space'); await tab(send); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  check((await page.getByText(t('upload.sending')).count()) > 0, 'it says that it is sending');
  await page.getByText(t('upload.sent')).waitFor();
  const one = posts()[0];
  check(posts().length === 1 && saved.length === 1, 'two presses send it once', posts().length);
  const pack = decodePack(new Uint8Array(one.bytes));
  const want = previewOf(JSON.parse(JSON.stringify(pack)), t, 'en');
  check(!want.left.length && pack.curriculum === 'National plan' && pack.class === 'Year 9', 'every field that was sent is one the preview knows', want.left);
  check(seen === want.text, 'the preview was exactly what arrived: nothing missing, and nothing more', `\n  shown: ${seen}\n  sent:  ${want.text}`);
  const { shape } = PackSchema, inside = (list) => sortedKeys(list.def.element.shape);
  check(sortedKeys(shape) === known.pack && inside(shape.lesson) === known.lesson && inside(shape.questions) === known.questions, 'and packs have no newer field that the preview would have to show', [sortedKeys(shape), inside(shape.lesson), inside(shape.questions)]);
  check(one.headers['content-type'] === 'application/octet-stream' && !one.headers.cookie && !one.headers.referer && !one.headers.authorization, 'and nothing with it: no cookie, no address of a page');
  check(await page.getByText(t('upload.sent')).evaluate((e) => e.closest('[role=status]') === document.activeElement), 'the answer has the focus, so a screen reader reads it');
  await p.home(); check(await page.getByRole('button', { name: t('library.openOf', { title: 'Cells of a leaf' }) }).count() === 1, 'the pack is still on the phone');

  // Everything that can go wrong. Each time it says what to do, and a second try is possible.
  await p.share('Cells of a leaf'); await press(page, p.button(t('upload.title'))); await tick.check();
  for (const [mode, key, what] of [['yes', 'upload.known', 'the same pack again'], ['full', 'upload.closed', 'uploads are full'], ['busy', 'upload.busy', 'too many at once'], ['refused', 'upload.notOurs', 'the program refuses it'], ['nothing', 'upload.failed', 'no answer'], ['a page', 'upload.failed', 'the page of a Wi-Fi instead of an answer'], ['strange', 'upload.failed', 'an answer we do not know']]) {
    says = mode; await press(page, send); await page.locator('main [role=alert]').waitFor(); await send.waitFor(); const said = await p.alert();
    check(said === t(key) && await send.getAttribute('aria-disabled') !== 'true', `${what}: “${said}”`, t(key)); await tick.uncheck(); await tick.check(); await page.locator('main [role=alert]').waitFor({ state: 'detached' });
  }
  says = 'yes'; await p.context.setOffline(true); await press(page, send); await page.locator('main [role=alert]').waitFor(); check(await p.alert() === t('upload.failed'), 'no internet: it says to check it'); await p.context.setOffline(false);
  await p.home();

  // ---- Reporting ----
  const openReport = async () => { await press(page, p.button(t('home.library'))); await press(page, p.button(t('report.title'))); await page.getByRole('heading', { level: 1, name: t('report.title') }).waitFor(); };
  await openReport(); const before = posts().length, which = page.getByRole('combobox', { name: t('report.which') }), report = p.button(t('report.send')); await which.locator('option').nth(5).waitFor({ state: 'attached' });
  check(await page.locator('main :is(textarea, input:not([type=radio]), [contenteditable])').count() === 0, 'there is no box to type in');
  check((await p.main()).includes(t('report.only')), 'it says what is sent');
  await press(page, report); check(await p.alert() === t('report.pick') && posts().length === before, 'without a pack and a reason it says to choose, and sends nothing');
  await which.selectOption('photosynthesis'); await press(page, report); check(await p.alert() === t('report.pick') && posts().length === before, 'nor with only a pack');
  check((await p.main()).split('How plants make their food').length > 1, 'the chosen pack is named in full');
  for (const [i, reason] of ['wrong', 'copied', 'name', 'harmful'].entries()) {
    if (i) { await p.home(); await openReport(); await which.locator('option').nth(5).waitFor({ state: 'attached' }); await which.selectOption('photosynthesis'); }
    await page.getByRole('radio', { name: t(`report.${reason}`) }).check(); await press(page, report); await page.getByText(t('report.sent')).waitFor();
    check(posts().at(-1).bytes.toString() === JSON.stringify({ id: 'photosynthesis', reason }) && reports.at(-1)?.reason === reason, `“${t(`report.${reason}`)}” sends the id and that reason, and nothing else`, posts().at(-1).bytes);
  }
  await p.home(); await openReport(); await which.locator('option').nth(5).waitFor({ state: 'attached' }); await which.selectOption('photosynthesis'); await page.getByRole('radio').first().check();
  for (const [mode, key, what] of [['gone', 'report.gone', 'a pack that is not in the library any more'], ['busy', 'report.busy', 'too many at once'], ['broken', 'report.closed', 'the database is asleep'], ['nothing', 'report.failed', 'no answer'], ['strange', 'report.failed', 'an answer we do not know']]) {
    says = mode; await press(page, report); await page.locator('main [role=alert]').waitFor(); const said = await p.alert(); check(said === t(key), `${what}: “${said}”`, t(key)); await page.getByRole('radio').nth(1).check(); await page.getByRole('radio').first().check();
  }
  says = 'yes'; await p.context.close();

  // ---- The other languages, and a small screen ----
  for (const [language, words, title, pack] of [['en', en, 'How a leaf gets water', { heading: 'From root to leaf', text: 'Roots take in water from the soil.\n\nThin tubes carry it up the stem to every leaf.', prompt: 'Which part takes in water from the soil?', yes: 'The roots', no: 'The flowers', why: 'Roots grow in the soil, where the water is.' }], ['es', es, 'Las células'], ['it', it, 'Le cellule'], ['hi', hi, 'पत्ती तक पानी कैसे पहुँचता है', { subject: 'जीव विज्ञान', heading: 'जड़ से पत्ती तक', text: 'जड़ें मिट्टी से पानी लेती हैं।\n\nपतली नलियाँ उसे तने से होकर हर पत्ती तक ले जाती हैं।', prompt: 'कौन-सा भाग मिट्टी से पानी लेता है?', yes: 'जड़ें', no: 'फूल', why: 'जड़ें मिट्टी में होती हैं, जहाँ पानी होता है।' }]]) {
    p = await phone(language, words); ({ page, t } = p); await p.make(title, pack); const ok = [await p.fits()]; await shot(page, `${language}-1-share`);
    const small = () => page.locator('main button, main select, main label').evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.innerText.slice(0, 40)));
    await press(page, p.button(t('upload.title'))); await page.getByRole('checkbox', { name: t('upload.agree') }).check(); ok.push(await p.fits(), !(await small()).length, (await p.main()).includes(words['label.anyLevel'])); await shot(page, `${language}-2-preview`); const seen = (await page.locator('.everything').innerText()).replace(/\s+/g, ' ').trim();
    await press(page, page.locator('main button.main')); await page.getByText(t('upload.sent')).waitFor(); ok.push(await p.fits(), decodePack(new Uint8Array(posts().at(-1).bytes)).title === title, seen === previewOf(decodePack(new Uint8Array(posts().at(-1).bytes)), t, language).text); await shot(page, `${language}-3-sent`);
    await p.home(); await press(page, p.button(t('home.library'))); await press(page, p.button(t('report.title'))); const which = page.getByRole('combobox', { name: t('report.which') }); await which.locator('option').nth(5).waitFor({ state: 'attached' }); await which.selectOption({ index: 1 });
    await page.getByRole('radio', { name: t('report.copied') }).check(); ok.push(await p.fits(), !(await small()).length); await shot(page, `${language}-4-report`); await press(page, p.button(t('report.send'))); await page.getByText(t('report.sent')).waitFor(); ok.push(await p.fits(), reports.at(-1).reason === 'copied');
    check(ok.every(Boolean), `${language}: both screens, from start to end, 320 pixels wide, with nothing cut off and every button big enough`, ok); await p.context.close();
  }
  const keys = Object.keys(en).filter((k) => /^(upload|report)\./.test(k));
  check(keys.length > 20 && [es, it, hi].every((words) => keys.every((k) => words[k] && words[k] !== en[k])), `all ${keys.length} sentences are in the four languages`);
  check(!wrong.length, 'no errors', wrong);
} catch (e) { check(false, 'the test ran to the end', e.stack.split('\n').slice(0, 6).join(' | ')); } finally { await browser.close(); await server.close().catch(() => {}); other.close(); other.closeAllConnections(); }
console.log(process.exitCode ? 'Some checks failed.' : 'All passed.'); process.exit();
