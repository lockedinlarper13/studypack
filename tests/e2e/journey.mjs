// The whole journey with the built app: get packs, lose the internet, close the app,
// open it again and study. Then the same phone with its storage full, and a day later.
import { chromium } from 'playwright';
import { cpSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { testFile } from './test-file.mjs';
import { noTestPack } from './no-test-pack.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5195/', FOLDER = 'node_modules/.journey-test', PUBLIC = `${FOLDER}/public`, OUT = `${FOLDER}/site`;
const FULL = 'Could not save. The phone may be out of space.', DAY = 86_400_000;

const lesson = [
  { heading: '¿Qué es una célula?', body: 'La célula es pequeña.\nTiene un núcleo.' },
  { heading: 'ما هي الخلية؟', body: 'الخلية صغيرة.' },
  { heading: '细胞是什么？', body: '细胞很小。' },
];
const pack = (id, title) => ({ name: `${id}.json`, text: JSON.stringify({ formatVersion: 2, id, title, language: 'es', subject: 'Biología', level: 'Any', edition: 1, lesson, sources: [],
  questions: ['Primera', 'Segunda'].map((prompt) => ({ prompt, choices: ['a', 'b'], answer: 0, explanation: `${prompt}: a`, reviewed: true })) }) });
const made = buildPacks([pack('cells', 'La célula'), pack('later', 'Otra')], { release: true });
const received = { name: 'later.studypack', mimeType: 'application/gzip', buffer: Buffer.from(made.packs.find((p) => p.id === 'later').bytes) };

rmSync(FOLDER, { recursive: true, force: true });
cpSync('public', PUBLIC, { recursive: true });
writeLibrary(made, `${PUBLIC}/packs`);
process.env.NODE_ENV = 'production';
await build({
  publicDir: PUBLIC, logLevel: 'error',
  build: {
    outDir: OUT, emptyOutDir: true,
    rollupOptions: { // the normal app, plus the engine under a name this test can load
      input: { index: 'index.html', engine: 'src/engine.ts' }, preserveEntrySignatures: 'exports-only',
      output: { entryFileNames: (f) => (f.name === 'engine' ? 'engine.js' : 'assets/[name]-[hash].js') },
    },
  },
});
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5195, strictPort: true } });

// Keeps its data in a folder, like a phone does, so the browser can really be closed and opened again.
async function openApp(daysLater = 0) {
  const phone = await noTestPack(await chromium.launchPersistentContext(`${FOLDER}/phone`, { ...exe, viewport: { width: 390, height: 844 } }));
  const page = await phone.newPage();
  if (daysLater) await page.clock.setFixedTime(Date.now() + daysLater * DAY + 60_000);
  await page.goto(SITE);
  await page.getByText('Works offline').waitFor();
  return { phone, page };
}
async function openFile(page, file) {
  await page.getByRole('button', { name: 'Receive a pack' }).click();
  await page.getByLabel('Or open a pack file').setInputFiles(file);
}
// The pack that comes with the app. It was saved first, so it is always last in the list.
const STARTER = 'Working with percentages';
const titles = (page) => page.locator('li strong').allInnerTexts();
const read = (page, id) => page.evaluate(async (id) => (await (await import('/engine.js')).openPack(id)).lesson, id).catch((e) => e.message);

// Plays a round with these choices. 0 is always the right one. Returns what the student sees after each tap.
const play = (page, which, choices) => page.evaluate(async ([which, choices]) => {
  const e = await import('/engine.js'), seen = [];
  let round = await e.startRound('cells', which);
  if (!round) return 'nothing to ask';
  for (const choice of choices) {
    const { prompt } = round.question, a = await e.answer(round, choice);
    seen.push(`${prompt} ${a.correct ? 'right' : `wrong, ${a.explanation}`}${a.notSaved ? `, ${a.notSaved}` : ''}`);
    if (!a.next) return [...seen, `${a.rightFirstTry} of ${round.total} first time`];
    round = a.next;
  }
  return [...seen, 'not finished'];
}, [which, choices]).catch((e) => e.message.split('\n')[0].replace('page.evaluate: Error: ', ''));
const due = (page) => page.evaluate(async () => (await (await import('/engine.js')).listPacks()).find((p) => p.id === 'cells').due);
const limit = async (phone, page, spare) => {
  const storage = await phone.newCDPSession(page);
  const { usage } = await storage.send('Storage.getUsageAndQuota', { origin: SITE });
  await storage.send('Storage.overrideQuotaForOrigin', { origin: SITE, quotaSize: usage + spare });
  return () => storage.send('Storage.overrideQuotaForOrigin', { origin: SITE }); // back to normal
};
const listed = (page, title) => page.locator('li strong', { hasText: title }).waitFor({ timeout: 5000 });

let phone, page;
try {
  // A phone that is already full the first time it opens the app. The limit has to be there before the app is.
  const full = await chromium.launch(exe), visit = await (await noTestPack(await full.newContext())).newPage();
  await visit.goto(`${SITE}icon-192.png`);
  const space = await visit.context().newCDPSession(visit);
  await space.send('Storage.overrideQuotaForOrigin', { origin: SITE, quotaSize: 1 });
  await visit.goto(SITE);
  await visit.getByRole('button', { name: 'Receive a pack' }).waitFor();
  await visit.waitForTimeout(500);
  const said = await visit.getByRole('alert').allInnerTexts();
  await openFile(visit, testFile());
  said.push(await visit.getByRole('alert').innerText({ timeout: 5000 }).catch(() => 'no message'));
  await space.send('Storage.overrideQuotaForOrigin', { origin: SITE });
  await visit.getByRole('button', { name: '← Packs' }).click();
  await openFile(visit, testFile());
  const kept = await listed(visit, '10 KB transfer test').then(() => true, () => false);
  check(same([said, kept], [[FULL], true]), `a phone that is full on its first visit gets the right message, and can save once there is room: ${said}, ${kept}`);
  await full.close();

  ({ phone, page } = await openApp());
  await listed(page, STARTER).catch(() => {});
  check(same(await titles(page), [STARTER]), `a new phone starts with one pack: ${await titles(page)}`);
  await page.evaluate(async (entry) => { await (await import('/engine.js')).downloadPack(entry); }, made.index.find((e) => e.id === 'cells'));
  await openFile(page, received);
  await listed(page, 'Otra');

  await phone.close();
  await server.close(); // no internet at all: the server is really gone
  ({ phone, page } = await openApp());
  page.on('dialog', (d) => void d.accept());
  check(true, 'closed, and opened again with the server gone');
  await listed(page, 'Otra');
  let r = await titles(page);
  check(same(r, ['Otra', 'La célula', STARTER]), `a downloaded pack, a received pack and the starter pack are all still there: ${r}`);
  r = await read(page, 'cells');
  check(same(r, lesson), `the lesson opens with every letter right, in three alphabets: ${r[0]?.heading ?? r}`);

  // Fill the phone: leave 2 KB, then add a 10 KB pack. The browser itself refuses, as on a full phone.
  // Set this before the first save, because Chrome remembers the free space for a while after one.
  let makeRoom = await limit(phone, page, 2000);
  await openFile(page, testFile());
  r = await page.getByRole('alert').innerText({ timeout: 5000 }).catch(() => 'no message');
  check(r === FULL, `a full phone says why it cannot save: ${r}`);
  await page.getByRole('button', { name: '← Packs' }).click();
  await listed(page, 'Otra');
  r = [await titles(page), same(await read(page, 'cells'), lesson)];
  check(same(r, [['Otra', 'La célula', STARTER], true]), `the packs already there are untouched and still open: ${r[0]}`);
  await page.getByRole('button', { name: 'Delete Otra' }).click();
  await page.locator('li strong', { hasText: 'Otra' }).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  r = await titles(page);
  check(same(r, ['La célula', STARTER]), `a pack can still be deleted to make room: ${r}`);

  await makeRoom();
  await openFile(page, testFile());
  await listed(page, '10 KB transfer test').catch(() => {});
  r = await titles(page);
  check(same(r, ['10 KB transfer test', 'La célula', STARTER]), `saving works again once there is room: ${r}`);
  // Not earlier: opening the starter pack saves a note, and the full phone above must come before any save.
  r = await page.evaluate(async () => { const e = await import('/engine.js'); return [(await e.openPack('percentages')).lesson.length > 0, (await e.getPackFile('percentages')).fileName]; }).catch((e) => e.message);
  check(same(r, [true, 'percentages.studypack']), `the starter pack opens and can be passed on with no internet: ${r}`);

  // Study, close the app, and come back a day later. Still no internet.
  r = await play(page, 'all', [1, 0, 0]);
  check(same(r, ['Primera wrong, Primera: a', 'Segunda right', 'Primera right', '1 of 2 first time']), `a missed question explains itself and comes back until it is right: ${r}`);
  r = [await due(page), await play(page, 'due', [0])];
  check(same(r, [0, 'nothing to ask']), `it is not due again the same day: ${r}`);
  await phone.close();
  ({ phone, page } = await openApp(1));
  r = await due(page);
  check(r === 1, `a day later, after closing the app, it is due: ${r}`);
  makeRoom = await limit(phone, page, -500_000);
  r = [await play(page, 'due', [0]), await due(page)];
  check(same(r, [[`Primera right, ${FULL}`, '1 of 1 first time'], 1]), `on a full phone, an answer is still marked, says it was not saved, and stays due: ${r}`);
  await makeRoom();
  r = [await play(page, 'due', [0]), await due(page)];
  check(same(r, [['Primera right', '1 of 1 first time'], 0]), `only the missed question is asked, and then nothing is due: ${r}`);
} finally { await phone?.close(); await server.close().catch(() => {}); }
process.exit(process.exitCode ?? 0);
