// The whole journey with the built app: get packs, lose the internet, close the app,
// open it again and study. Then the same phone with its storage full.
// The quiz steps join this once the quiz is in main.
import { chromium } from 'playwright';
import { cpSync, rmSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { testFile } from './test-file.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5195/', FOLDER = 'node_modules/.journey-test', PUBLIC = `${FOLDER}/public`, OUT = `${FOLDER}/site`;
const FULL = 'Could not save. The phone may be out of space.';

const lesson = [
  { heading: '¿Qué es una célula?', body: 'La célula es pequeña.\nTiene un núcleo.' },
  { heading: 'ما هي الخلية؟', body: 'الخلية صغيرة.' },
  { heading: '细胞是什么？', body: '细胞很小。' },
];
const pack = (id, title) => ({ name: `${id}.json`, text: JSON.stringify({ formatVersion: 2, id, title, language: 'es', subject: 'Biología', level: 'Any', edition: 1, lesson, sources: [],
  questions: [{ prompt: '¿Sí?', choices: ['a', 'b'], answer: 0, explanation: 'x', reviewed: true }] }) });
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
async function openApp() {
  const phone = await chromium.launchPersistentContext(`${FOLDER}/phone`, { ...exe, viewport: { width: 390, height: 844 } });
  const page = await phone.newPage();
  await page.goto(SITE);
  await page.getByText('Works offline').waitFor();
  return { phone, page };
}
async function openFile(page, file) {
  await page.getByRole('button', { name: 'Receive a pack' }).click();
  await page.getByLabel('Or open a pack file').setInputFiles(file);
}
const titles = (page) => page.locator('li strong').allInnerTexts();
const read = (page, id) => page.evaluate(async (id) => (await (await import('/engine.js')).openPack(id)).lesson, id).catch((e) => e.message);

const listed = (page, title) => page.locator('li strong', { hasText: title }).waitFor();

let phone, page;
try {
  ({ phone, page } = await openApp());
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
  check(same(r, ['Otra', 'La célula']), `a downloaded pack and a received pack are both still there: ${r}`);
  r = await read(page, 'cells');
  check(same(r, lesson), `the lesson opens with every letter right, in three alphabets: ${r[0]?.heading ?? r}`);

  // Fill the phone: leave 2 KB, then add a 10 KB pack. The browser itself refuses, as on a full phone.
  // Set this before the first save, because Chrome remembers the free space for a while after one.
  const storage = await phone.newCDPSession(page);
  const { usage } = await storage.send('Storage.getUsageAndQuota', { origin: SITE });
  await storage.send('Storage.overrideQuotaForOrigin', { origin: SITE, quotaSize: usage + 2000 });
  await openFile(page, testFile());
  r = await page.getByRole('alert').innerText({ timeout: 5000 }).catch(() => 'no message');
  check(r === FULL, `a full phone says why it cannot save: ${r}`);
  await page.getByRole('button', { name: '← Packs' }).click();
  await listed(page, 'Otra');
  r = [await titles(page), same(await read(page, 'cells'), lesson)];
  check(same(r, [['Otra', 'La célula'], true]), `the packs already there are untouched and still open: ${r[0]}`);
  await page.getByRole('button', { name: 'Delete Otra' }).click();
  await page.locator('li strong', { hasText: 'Otra' }).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  r = await titles(page);
  check(same(r, ['La célula']), `a pack can still be deleted to make room: ${r}`);

  await storage.send('Storage.overrideQuotaForOrigin', { origin: SITE }); // back to normal
  await openFile(page, testFile());
  await listed(page, '10 KB transfer test').catch(() => {});
  r = await titles(page);
  check(same(r, ['10 KB transfer test', 'La célula']), `saving works again once there is room: ${r}`);
} finally { await phone?.close(); await server.close().catch(() => {}); }
process.exit(process.exitCode ?? 0);
