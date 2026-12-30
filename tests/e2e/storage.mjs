// Checks saving packs in a real browser database (Node does not have one).
// Needs a Playwright Chromium, or set CHROME_PATH to use an installed Chrome.
import { chromium } from 'playwright';
import { createServer } from 'vite';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(exe);

// Runs `steps` in a fresh, empty browser and returns the titles left in storage.
async function titlesAfter(steps) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('http://localhost:5199/');
  const titles = await page.evaluate(async (source) => {
    const { encodePack } = await import('/src/packs/pack.ts');
    const { savePack, db } = await import('/src/storage/db.ts');
    // Every pack here claims the same id, whatever its title.
    const pack = (title) => encodePack({ formatVersion: 2, id: 'algebra-1', title, language: 'en', subject: 'Maths', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'x' }], questions: [], sources: [] });
    await new Function('save', 'remove', `return (${source})(save, remove)`)(
      (title) => savePack(pack(title)), (row) => db.packs.delete(row.id));
    return (await db.packs.toArray()).map((r) => r.title).sort();
  }, steps.toString());
  return { page, titles };
}
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);

try {
  let r = await titlesAfter(async (save) => { await save('Mine'); await save('Other'); });
  check(same(r.titles, ['Mine', 'Other']), `a different pack with the same id does not replace mine: ${r.titles}`);

  await r.page.reload();
  r.page.on('dialog', (d) => void d.accept());
  await r.page.getByRole('button', { name: 'Delete Other' }).click({ timeout: 5000 }).catch(() => {});
  await r.page.getByText('Other').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  const left = await r.page.locator('li strong').allTextContents();
  check(same(left, ['Mine']), `the Delete button removes only the pack it names: ${left}`);

  r = await titlesAfter(async (save) => { await save('Mine'); await save('Mine'); });
  check(same(r.titles, ['Mine']), `the same pack twice is kept once: ${r.titles}`);

  r = await titlesAfter(async (save) => { await save('Mine'); await save('Other'); await save('Other'); });
  check(same(r.titles, ['Mine', 'Other']), `the other pack twice is kept once: ${r.titles}`);

  r = await titlesAfter(async (save, remove) => { const mine = await save('Mine'); await save('Other'); await remove(mine); await save('Other'); });
  check(same(r.titles, ['Other']), `the other pack is still kept once after mine is deleted: ${r.titles}`);

  r = await titlesAfter(async (save) => { await Promise.all([save('Mine'), save('Other'), save('Third')]); });
  check(same(r.titles, ['Mine', 'Other', 'Third']), `packs saved at the same moment are all kept: ${r.titles}`);

  // A phone that used the first test version: its database holds a pack in format 1.
  const page = await (await browser.newContext()).newPage();
  await page.goto('http://localhost:5199/icon-192.png'); // same site, but the app is not running
  await page.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open('studypack', 10); // Dexie stores its version 1 as 10
    open.onupgradeneeded = () => {
      const packs = open.result.createObjectStore('packs', { keyPath: 'id' });
      packs.createIndex('savedAt', 'savedAt');
      packs.put({ id: 'old', title: 'Old', subject: 'S', bytes: new Uint8Array([1]), savedAt: 1 });
    };
    open.onsuccess = () => { open.result.close(); done(); };
    open.onerror = () => fail(open.error);
  }));
  await page.goto('http://localhost:5199/');
  const after = await page.evaluate(async () => {
    const { db, savePack } = await import('/src/storage/db.ts');
    const { encodePack } = await import('/src/packs/pack.ts');
    const { makeTestPack } = await import('/src/packs/testPack.ts');
    const old = await db.packs.count();
    await savePack(encodePack(makeTestPack()));
    return { old, now: (await db.packs.toArray()).map((r) => r.title) };
  });
  check(after.old === 0 && same(after.now, ['10 KB transfer test']), `the upgrade clears format 1 packs and saving still works: ${JSON.stringify(after)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
