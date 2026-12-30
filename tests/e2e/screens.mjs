// Uses the screens the way a student does, with the built app and the real library, quiz and meter.
// Any made-up pack or number left on a screen fails here.
// Not in "npm run test:browser" yet: it passes only once the new screens use the real engine.
import { chromium } from 'playwright';
import { cpSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { testFile } from './test-file.mjs';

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
  const phone = await chromium.launchPersistentContext(`${FOLDER}/phone`, { ...exe, viewport: { width: 320, height: 640 } });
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
const tap = (name) => page.getByRole('button', { name }).first().click();
const home = async () => { if (await page.getByRole('button', { name: '← Packs' }).count()) await tap('← Packs'); };
// What really arrived, to compare with the data meter.
let downloaded = 0, asFile = 0;
const openFile = async (f) => { await tap('Receive a pack'); await page.getByLabel('Or open a pack file').setInputFiles(f); asFile += f.buffer.length; };
const row = (title) => page.locator('li', { hasText: title });
const retry = (title) => row(title).getByRole('button', { name: /^(practi[cs]e|try|review)\b.*(missed|due|again)/i });
const saved = (title) => page.locator('li', { hasText: title }).getByRole('button', { name: 'Pass on' });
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
};

try {
  ({ phone, page } = await openApp());
  await step('no outline is drawn around the page when it opens', async () => {
    const line = await page.evaluate(() => getComputedStyle(document.querySelector('main')).outlineStyle);
    return line !== 'none' && line;
  });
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
    await tap(/جمع الأعداد.*Read lesson/s);
    const direction = await page.locator('article').evaluate((a) => getComputedStyle(a).direction);
    return direction !== 'rtl' && `it is ${direction}`;
  });
  await home();
  await step('the quiz marks an answer at once and explains it', async () => {
    await tap(/Zebra facts.*Read lesson/s); await tap(/quiz/i); await tap('Wrong one');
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
      await tap(new RegExp(`${title}.*Read lesson`, 's')); await page.locator('article').waitFor();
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
  await step('deleting a pack here also forgets its missed questions', async () => {
    const missed = () => page.evaluate(() => new Promise((done) => {
      const open = indexedDB.open('studypack');
      open.onsuccess = () => { const all = open.result.transaction('progress').objectStore('progress').getAll(); all.onsuccess = () => { open.result.close(); done(all.result.length); }; };
    }));
    if (!await missed()) return 'the quiz saved nothing, so there is nothing to forget';
    await page.getByRole('button', { name: 'Delete Zebra facts' }).click();
    await saved('Zebra facts').waitFor({ state: 'detached' });
    const left = await missed();
    return left && `${left} left behind`;
  });
  await step('the library list still opens offline', async () => {
    await tap('Pack library');
    return !await appears(page.getByText('Zebra facts')) && 'Zebra facts is not listed';
  });
  check(!errors.length, `no page errors ${errors.join('; ')}`);
} finally { await phone?.close(); await server.close().catch(() => {}); }
process.exit(process.exitCode ?? 0);
