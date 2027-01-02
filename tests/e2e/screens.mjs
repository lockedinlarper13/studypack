// Uses the screens the way a student does, with the built app and the real library, quiz and meter.
// Any made-up pack or number left on a screen fails here.
import { chromium } from 'playwright';
import { cpSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { testFile } from './test-file.mjs';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const SITE = 'http://localhost:5194/', FOLDER = 'node_modules/.screens-test', PUBLIC = `${FOLDER}/public`, DAY = 86_400_000;
const MADE_UP = ['Making ten', 'The water cycle', 'Equivalent fractions', 'example numbers', 'example packs', '7.5 KB'];

// Names no screen would show by chance. The Arabic pack has an English subject, as a real one may.
const q = (prompt, choices, explanation) => ({ prompt, choices, answer: 1, explanation, reviewed: true });
const pack = (id, title, extra) => ({ name: `${id}.json`, text: JSON.stringify({ formatVersion: 2, id, title, language: 'en', subject: 'Zoology', level: 'Any', edition: 1, sources: [],
  lesson: [{ heading: 'Start', body: 'Zebras have stripes.' }],
  questions: [q('First zebra question?', ['Wrong one', 'Right one'], 'Because of zebras.'), q('Second zebra question?', ['Wrong two', 'Right two'], 'Zebras again.')], ...extra }) });
const made = buildPacks([pack('zebras', 'Zebra facts'), pack('arabic', 'جمع الأعداد', { language: 'ar', lesson: [{ heading: 'البداية', body: 'نجمع الأعداد معا.' }] })], { release: true });
// Labels: one pack with unchecked questions, one with no questions at all, and one a student made.
const AI = 'Written with AI. Not checked by a teacher yet.', STUDENT = 'Made by a student';
const unchecked = { ...q('Whale question?', ['No', 'Yes'], 'Whales.'), reviewed: false };
const labelled = buildPacks([pack('whales', 'Whale facts', { questions: [q('Checked?', ['No', 'Yes'], 'x'), unchecked] }), pack('notes', 'Seal notes', { questions: [] })], { release: true });
made.packs.push(...labelled.packs); made.index.push(...labelled.index);
// An Arabic pack whose title, question and choices all begin with English letters.
const dna = buildPacks([pack('dna', 'DNA والوراثة', { language: 'ar', lesson: [{ heading: 'DNA', body: 'الحمض النووي.' }], questions: [q('DNA هو؟', ['RNA', 'DNA'], 'DNA هو الجواب.')] })], { release: true });
made.packs.push(...dna.packs); made.index.push(...dna.index);
// A Hindi pack with sources. A stranger can write anything there.
const SOURCES = ['NASA Science, <b>Moon Phases</b>', `https://example.com/${'long'.repeat(45)}`, 'javascript:alert(1)'];
const hindi = buildPacks([pack('hindi', 'चंद्रमा की कलाएँ', { language: 'hi', sources: SOURCES, lesson: [{ heading: 'शुरुआत', body: 'चंद्रमा पृथ्वी के चारों ओर घूमता है।' }] })], { release: true });
made.packs.push(...hindi.packs); made.index.push(...hindi.index);
const byStudent = { name: 'mine.studypack', mimeType: 'application/gzip', buffer: Buffer.from(gzipSync(JSON.stringify({ ...JSON.parse(pack('mine', 'Otter notes', { questions: [unchecked] }).text), madeBy: 'student' }))) };
const file = (id) => ({ name: `${id}.studypack`, mimeType: 'application/gzip', buffer: Buffer.from(made.packs.find((p) => p.id === id).bytes) });
const sizeOf = (id) => made.index.find((e) => e.id === id).size, kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

// Going around the engine once left a deleted pack's missed questions behind.
const around = ['src/App.tsx', ...readdirSync('src/screens').map((f) => `src/screens/${f}`)].flatMap((f) =>
  [...readFileSync(f, 'utf8').matchAll(/from '(\.{1,2}\/(?:packs|storage|quiz|share)\/[^']+)'/g)].map((m) => `${f} uses ${m[1]}`));
check(!around.length, `the screens use only the engine ${around.join(', ')}`);

rmSync(FOLDER, { recursive: true, force: true });
cpSync('public', PUBLIC, { recursive: true });
writeLibrary(made, `${PUBLIC}/packs`);
process.env.NODE_ENV = 'production';
await build({ publicDir: PUBLIC, logLevel: 'error', build: { outDir: `${FOLDER}/site`, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: `${FOLDER}/site` }, preview: { port: 5194, strictPort: true } });

const errors = [];
async function openApp(daysLater = 0) {
  const phone = await noTestPack(await chromium.launchPersistentContext(`${FOLDER}/phone`, { ...exe, viewport: { width: 320, height: 640 } }));
  phone.setDefaultTimeout(4000);
  const page = await phone.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  if (daysLater) await page.clock.setFixedTime(Date.now() + daysLater * DAY + 60_000);
  await page.goto(SITE);
  await page.getByText('Works offline').waitFor();
  return { phone, page };
}
let phone, page;
const text = () => page.locator('main').innerText();
// In the quiz, a new screen does not take taps for a moment.
const tap = async (name) => { const at = page.getByRole('button', { name }).first(); await at.waitFor(); await (await page.locator('.back-to-lesson').count() ? press(page, at) : at.click()); };
const home = async () => { if (await page.getByRole('button', { name: '← Packs' }).count()) await tap('← Packs'); };
// What really arrived, to compare with the data meter.
let downloaded = 0, asFile = 0;
const openFile = async (f) => { await tap('Receive a pack'); await page.getByLabel('Or open a pack file').setInputFiles(f); asFile += f.buffer.length; };
const row = (title) => page.locator('li', { hasText: title });
const retry = (title) => row(title).getByRole('button', { name: /^(practi[cs]e|try|review)\b.*(missed|due|again)/i });
const saved = (title) => page.locator('li', { hasText: title }).getByRole('button', { name: 'Share' });
const appears = (what) => what.waitFor().then(() => true, () => false);
// One missing button must not hide what the later steps would find.
const step = async (name, work) => {
  try { const problem = await work(); check(!problem, problem ? `${name}: ${problem}` : name); }
  catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 3).join(' ').replace(/\s+/g, ' ')}`); }
  const shown = await text().catch(() => '');
  const fake = MADE_UP.filter((x) => shown.includes(x));
  if (fake.length) check(false, `${name}: the screen shows made-up content: ${fake.join(', ')}`);
  // A pack from another phone can claim anything, so no screen may vouch for one.
  const promise = /\b(is|has been|already|was) (checked|verified|approved)\b|(?<!not )\bchecked by\b|\bverified\b/i.exec(shown);
  if (promise) check(false, `${name}: the screen says a pack was checked: ${promise[0]}`);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  if (width > 320) check(false, `${name}: too wide for a 320 px screen: ${width}`);
  const grammar = /\b1 (questions|pieces|packs)\b/.exec(shown);
  if (grammar) check(false, `${name}: the screen says "${grammar[0]}"`);
  // Not the tiger's blinking: the user has not decided about that yet.
  const forever = await page.evaluate(() => document.getAnimations().filter((a) => !a.effect.target.closest('.study') && a.effect.getComputedTiming().iterations === Infinity).length);
  if (forever) check(false, `${name}: something moves for ever, with no way to stop it`);
};

try {
  ({ phone, page } = await openApp());
  await step('no outline is drawn around the page when it opens', async () => {
    const line = await page.evaluate(() => getComputedStyle(document.querySelector('main')).outlineStyle);
    return line !== 'none' && line;
  });
  await step('the first screen says what the app does, and one tap leads to a question', async () => {
    const box1 = await page.locator('.hero').innerText();
    if (!/study offline/i.test(box1) || !/share/i.test(box1)) return `it says: ${box1.replace(/\s+/g, ' ')}`;
    if (!/a short lesson and a quiz/i.test(await text())) return 'it does not say what a pack is';
    const start = page.locator('.hero').getByRole('button', { name: /quiz/i });
    await start.waitFor();
    const box = await start.boundingBox();
    if (box.y + box.height > 640) return `the button is ${Math.round(box.y + box.height - 640)} px below the edge of a small phone`;
    await start.click();
    await page.locator('.choice').nth(1).waitFor();
    if (!(await text()).includes(AI)) return 'the quiz does not say who wrote the questions';
    await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor(); await page.waitForTimeout(200);
    const next = await page.getByRole('button', { name: /next question/i }).boundingBox();
    if (next.y + next.height > 640) return `"Next question" is ${Math.round(next.y + next.height - 640)} px below the edge of a small phone`;
    const marks = await page.locator('.choice').allInnerTexts();
    return marks.filter((m) => m.includes('✓')).length !== 1 && `the right choice is not marked: ${marks.join(', ')}`;
  });
  await home();
  await step('a new student is not warned about losing packs before they have any', async () =>
    /may (clear|delete)/i.test(await text()) && 'the storage warning is on the first screen');
  await step('the Back button of the phone goes to the list, and does not close the app', async () => {
    await tap(/^Open /); await page.locator('article').waitFor();
    await page.goBack().catch(() => {});
    if (page.url() !== SITE) { await page.goto(SITE); return 'it left the app'; }
    return !await appears(page.locator('.home')) && 'it stayed on the lesson';
  });
  await home();
  await step('the library shows which packs are already on this phone', async () => {
    await tap('Pack library'); await appears(page.getByText('Zebra facts'));
    await home(); await openFile(file('notes')); await saved('Seal notes').waitFor();
    await tap('Pack library'); await appears(row('Seal notes'));
    if (!/on this phone/i.test(await row('Seal notes').innerText())) return (await row('Seal notes').innerText()).replace(/\s+/g, ' ');
    await row('Seal notes').getByRole('button', { name: /open/i }).click();
    if (!await appears(page.locator('article'))) return 'it did not open';
    return await page.locator('main > button, main > .pair button, article .ways').count() && 'a pack with no questions offers a quiz or a game';
  });
  await home();
  await step('the library lists the real packs, with their sizes', async () => {
    await tap('Pack library');
    if (!await appears(page.getByText('Zebra facts'))) return 'Zebra facts is not listed';
    return !(await text()).includes(kb(sizeOf('zebras'))) && `${kb(sizeOf('zebras'))} is not shown`;
  });
  await step('a pack downloads from the library, and is then on this phone', async () => {
    await page.locator('li', { hasText: 'Zebra facts' }).getByRole('button', { name: /download|get/i }).click();
    await page.waitForTimeout(500); await home();
    if (!await appears(saved('Zebra facts'))) return 'it is not in My packs';
    downloaded = sizeOf('zebras');
  });
  await home();
  if (!await saved('Zebra facts').count()) { // so the steps below still run
    await openFile(file('zebras')); await appears(saved('Zebra facts'));
  }
  await step('an Arabic lesson with an English subject reads right to left', async () => {
    await openFile(file('arabic'));
    await tap(/^Open .*جمع الأعداد/);
    const direction = await page.locator('article').evaluate((a) => getComputedStyle(a).direction);
    return direction !== 'rtl' && `it is ${direction}`;
  });
  await home();
  await step('it still does when its words begin with English letters, in the lesson and the quiz', async () => {
    await openFile(file('dna')); await saved('DNA').waitFor();
    const way = (what) => page.locator(what).first().evaluate((e) => getComputedStyle(e).direction);
    const seen = [['the list', await way('li strong span')]];
    await tap(/^Open .*DNA/); await page.locator('article').waitFor();
    for (const part of ['article', 'article h1', 'article p:last-child']) seen.push([part, await way(part)]);
    await tap(/quiz/i); await press(page, page.locator('.choice').first()); await page.locator('.feedback').waitFor();
    for (const part of ['main h1', '.choice', '.feedback p']) seen.push([part, await way(part)]);
    const wrong = seen.filter(([, d]) => d !== 'rtl').map(([part]) => part);
    return wrong.length && `left to right: ${wrong.join(', ')}`;
  });
  await home();
  await step('Hindi letters are not squeezed together in headings', async () => {
    await openFile(file('hindi')); await saved('चंद्रमा').waitFor();
    const gap = (what) => page.locator(what).first().evaluate((e) => getComputedStyle(e).letterSpacing);
    const seen = [await gap('li strong span')];
    await tap(/^Open .*चंद्रमा/); await page.locator('article').waitFor();
    seen.push(await gap('article h1'), await gap('article h2'));
    return seen.some((g) => g !== 'normal' && g !== '0px') && `the gaps are ${seen}`;
  });
  await step('a lesson lists its sources, closed at first, as plain text, and by keyboard', async () => {
    const sources = page.locator('article details');
    if (!await sources.count()) return 'there are none';
    const first = page.getByText('NASA Science');
    if (await first.isVisible()) return 'they are open at first';
    await sources.locator('summary').focus(); await page.keyboard.press('Enter');
    await first.waitFor();
    const shown = await sources.locator('li').allInnerTexts();
    if (shown.join('|') !== SOURCES.join('|')) return `they are changed: ${shown.join(' | ')}`;
    if (await page.locator('article a, article b').count()) return 'a source became a link or bold text';
    return !(await sources.innerText()).includes('They have not checked this lesson.') && 'it does not say that they have not checked it';
  });
  await home();
  await step('a pack with no sources shows no list of them', async () => {
    await tap(/^Open .*Zebra facts/); await page.locator('article').waitFor();
    return await page.locator('details').count() && 'there is an empty list';
  });
  await home();
  await step('the quiz shows how far you are, with a bar', async () => {
    await tap(/^Open .*Zebra facts/); await tap(/quiz/i);
    const bar = page.getByRole('progressbar');
    if (!await appears(bar)) return 'there is no bar';
    const now = () => bar.evaluate((b) => `${b.value} of ${b.max}, ${b.getAttribute('aria-label')}`);
    const seen = [await now()];
    await tap('Right one'); await page.locator('.feedback').waitFor(); seen.push(await now());
    return seen.join('; ') !== '0 of 2, Questions answered; 1 of 2, Questions answered' && seen.join('; ');
  });
  await home();
  await step('the quiz marks an answer at once and explains it', async () => {
    await tap(/^Open .*Zebra facts/); await tap(/quiz/i); await tap('Start again'); // the step above stopped in the middle
    await tap('Wrong one');
    return !await appears(page.getByText('Because of zebras.')) && 'no explanation';
  });
  await step('a missed question comes back in the same round, until it is right', async () => {
    await tap(/next|continue/i); await tap('Right two'); await tap(/next|continue/i);
    if (!await appears(page.getByText('First zebra question?'))) return `it did not come back: ${(await text()).replace(/\s+/g, ' ')}`;
    await tap('Right one'); await tap(/next|continue|score|finish/i);
    return !/1 (of|out of|\/) ?2/.test(await text()) && `no score of 1 of 2: ${(await text()).replace(/\s+/g, ' ')}`;
  });
  await home();
  await step('the data meter shows the real numbers', async () => {
    await openFile(testFile()); await appears(saved('10 KB transfer test'));
    await tap('Data meter'); await page.waitForTimeout(300);
    const shown = await text(), missing = [kb(downloaded), kb(asFile)].filter((x) => !shown.includes(x));
    return missing.length && `${missing.join(' and ')} should be shown: ${shown.replace(/\s+/g, ' ')}`;
  });

  await home();
  await step('the library says which packs AI wrote, even one with no questions', async () => {
    await tap('Pack library'); await appears(page.getByText('Whale facts'));
    const shown = await Promise.all(['Whale facts', 'Seal notes', 'Zebra facts'].map(async (t) => (await row(t).innerText()).includes(AI)));
    return shown.join() !== 'true,true,false' && `Whale facts, Seal notes and Zebra facts show it: ${shown}`;
  });
  await home();
  await step('My packs and the lesson show the same label', async () => {
    for (const f of [file('whales'), file('notes'), byStudent]) await openFile(f);
    const missing = [];
    for (const [title, label] of [['Whale facts', AI], ['Seal notes', AI], ['Otter notes', STUDENT]]) {
      await saved(title).waitFor();
      if (!(await row(title).innerText()).includes(label)) missing.push(`${title} in the list`);
      await tap(`Open ${title}`); await page.locator('article').waitFor();
      if (!(await text()).includes(label)) missing.push(`${title} in the lesson`);
      await home();
    }
    return missing.length && `no label on ${missing.join(', ')}`;
  });

  await phone.close(); await server.close(); // a day later, with no internet
  ({ phone, page } = await openApp(1));
  await step('a day later, offline, the list says a missed question is ready', async () => {
    if (!await appears(saved('Zebra facts'))) return 'the pack is gone';
    const shown = (await row('Zebra facts').innerText()).replace(/\s+/g, ' ');
    return !/\b1\b[^·]*\b(due|ready|again|missed|review)/i.test(shown) && shown;
  });
  await step('on a full phone, an answer is marked and the screen says it was not saved', async () => {
    const storage = await phone.newCDPSession(page);
    const { usage } = await storage.send('Storage.getUsageAndQuota', { origin: SITE });
    await storage.send('Storage.overrideQuotaForOrigin', { origin: SITE, quotaSize: usage - 500_000 });
    try {
      await retry('Zebra facts').click(); await tap('Right one');
      return !await appears(page.getByText('Could not save. The phone may be out of space.')) && 'no message';
    } finally { await storage.send('Storage.overrideQuotaForOrigin', { origin: SITE }); await home(); }
  });
  await step('one button asks only the missed question, and then it is no longer ready', async () => {
    await retry('Zebra facts').click();
    if (!await appears(page.getByText('First zebra question?'))) return 'it asked something else';
    await tap('Right one'); await tap(/next|continue|score|finish/i);
    if (!/1 (of|out of|\/) ?1/.test(await text())) return `no score of 1 of 1: ${(await text()).replace(/\s+/g, ' ')}`;
    await home(); await saved('Zebra facts').waitFor();
    // The list shows its old numbers for a moment while it reloads.
    return !await retry('Zebra facts').waitFor({ state: 'detached' }).then(() => true, () => false) && 'it is still offered';
  });
  await step('every button has a different name, so a screen reader user knows which pack it is for', async () => {
    const twice = () => page.evaluate(() => {
      const names = [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.innerText.trim());
      return [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
    });
    const here = await twice();
    await tap('Pack library'); await appears(page.getByText('Whale facts'));
    const library = await twice();
    await home(); await saved('Zebra facts').waitFor();
    return (here.length || library.length) && `more than one button is called ${[...here, ...library].join(', ')}`;
  });
  await step('deleting a pack here also forgets its missed questions', async () => {
    const missed = () => page.evaluate(() => new Promise((done) => {
      const open = indexedDB.open('studypack');
      open.onsuccess = () => { const all = open.result.transaction('progress').objectStore('progress').getAll(); all.onsuccess = () => { open.result.close(); done(all.result.filter((r) => r.packId === 'zebras').length); }; };
    }));
    if (!await missed()) return 'the quiz saved nothing, so there is nothing to forget';
    await page.getByRole('button', { name: 'Delete Zebra facts' }).click();
    await saved('Zebra facts').waitFor({ state: 'detached' });
    const left = await missed();
    if (left) return `${left} left behind`;
    // The Delete button is gone, so the keyboard needs somewhere to be. Otherwise it starts again from the top.
    const lost = () => page.evaluate(() => document.activeElement === document.body);
    for (let i = 0; i < 20 && await lost(); i++) await page.waitForTimeout(100);
    return await lost() && 'the keyboard is sent back to the top of the page';
  });
  await step('a file that is too big, or is not a pack, gets a clear message', async () => {
    const open = async (size) => {
      await tap('Receive a pack');
      await page.getByLabel('Or open a pack file').setInputFiles({ name: 'x.studypack', mimeType: 'application/gzip', buffer: Buffer.alloc(size, 7) });
      const said = await page.getByRole('alert').innerText().catch(() => 'nothing');
      await home(); return said;
    };
    const said = [await open(200_001), await open(200_000)];
    return said.join() !== 'That file is too big to be a study pack.,That is not a valid study pack.' && said.join(' / ');
  });
  await step('the library list still opens offline', async () => {
    await tap('Pack library');
    return !await appears(page.getByText('Zebra facts')) && 'Zebra facts is not listed';
  });
  check(!errors.length, `no page errors ${errors.join('; ')}`);
} finally { await phone?.close(); await server.close().catch(() => {}); }
process.exit(process.exitCode ?? 0);
