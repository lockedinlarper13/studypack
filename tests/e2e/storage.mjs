// Checks saving packs in a real browser database (Node does not have one).
// Needs a Playwright Chromium, or set CHROME_PATH to use an installed Chrome.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { noTestPack } from './no-test-pack.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(exe);

// Runs `steps` in a fresh, empty browser and returns the titles left in storage.
async function titlesAfter(steps) {
  const page = await (await noTestPack(await browser.newContext())).newPage();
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

// Runs each step on a freshly opened page of one browser, so later steps see only what was saved.
// The app itself is not running. Returns what the last step returns.
async function reopening(...steps) {
  const page = await (await noTestPack(await browser.newContext())).newPage();
  let result;
  for (const step of steps) {
    await page.goto('http://localhost:5199/icon-192.png');
    result = await page.evaluate(async (source) => {
      const s = await import('/src/storage/db.ts');
      const { encodePack } = await import('/src/packs/pack.ts');
      const question = (_, i) => ({ prompt: `Q${i}`, choices: ['wrong', 'right'], answer: 1, explanation: `Why ${i}`, reviewed: true });
      const pack = (title, questions = 0) => encodePack({ formatVersion: 2, id: 'algebra-1', title, language: 'en', subject: 'Maths', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'x' }], questions: Array.from({ length: questions }, question), sources: [] });
      const miss = { correct: false, firstTry: true }, right = { correct: true, firstTry: true };
      return new Function('s', 'pack', 'miss', 'right', 'DAY', 'now', `return (${source})({ s, pack, miss, right, DAY, now })`)(s, pack, miss, right, 86_400_000, 1_800_000_000_000);
    }, step.toString());
  }
  return result;
}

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
  const page = await (await noTestPack(await browser.newContext())).newPage();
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
  // Missed questions
  r = await reopening(
    async ({ s, pack, miss, right, now }) => {
      const { id } = await s.savePack(pack('Mine'));
      await s.saveAnswer(id, { position: 4, ...miss }, now);
      await s.saveAnswer(id, { position: 1, ...miss }, now);
      await s.saveAnswer(id, { position: 2, ...right }, now);
    },
    async ({ s, DAY, now }) => [await s.duePositions('algebra-1', now + DAY - 1), await s.duePositions('algebra-1', now + DAY)]);
  check(same(r, [[], [1, 4]]), `missed questions are still there after reopening, and due a day later: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, right, DAY, now }) => {
    const { id } = await s.savePack(pack('Mine')), seen = [];
    let t = now;
    await s.saveAnswer(id, { position: 0, ...miss }, t);
    for (const days of [1, 3, 7]) {
      seen.push((await s.duePositions(id, t + days * DAY - 1)).length);
      t += days * DAY;
      seen.push((await s.duePositions(id, t)).length);
      await s.saveAnswer(id, { position: 0, ...right }, t);
    }
    return { seen, left: await s.db.progress.count() };
  });
  check(same(r, { seen: [0, 1, 0, 1, 0, 1], left: 0 }), `a question returns after 1, 3 and 7 days, then is forgotten: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    const { id } = await s.savePack(pack('Mine'));
    await s.saveAnswer(id, { position: 0, ...miss }, now);
    await s.saveAnswer(id, { position: 0, correct: true, firstTry: false }, now + 2 * DAY); // the round was left open for two days
    return s.duePositions(id, now + 2 * DAY);
  });
  check(same(r, [0]), `right on a later try does not count as remembering: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    const mine = await s.savePack(pack('Mine')), other = await s.savePack(pack('Other')); // these share an id
    for (const position of [0, 1]) await s.saveAnswer(mine.id, { position, ...miss }, now);
    await s.saveAnswer(other.id, { position: 0, ...miss }, now);
    const counts = async () => { const due = await s.dueCounts(now + DAY); return [due.get(mine.id) ?? 0, due.get(other.id) ?? 0]; };
    const before = await counts();
    await s.deletePack(mine.id);
    return { before, after: await counts(), packs: (await s.db.packs.toArray()).map((p) => p.title), rows: await s.db.progress.count() };
  });
  check(same(r, { before: [2, 1], after: [0, 1], packs: ['Other'], rows: 1 }), `deleting a pack deletes its missed questions and nobody else's: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, now }) => {
    const { id } = await s.savePack(pack('Mine'));
    await s.deletePack(id);
    const message = await s.saveAnswer(id, { position: 0, ...miss }, now).then(() => 'saved', (e) => e.message);
    return { message, rows: await s.db.progress.count() };
  });
  check(same(r, { message: 'That pack is no longer on this phone.', rows: 0 }), `an answer for a deleted pack leaves nothing behind for the next pack with that id: ${JSON.stringify(r)}`);

  // Playing a saved quiz. In every question, choice 1 is right.
  r = await reopening(async ({ s, pack, DAY, now }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('Mine', 3)), asked = [];
    let last;
    Date.now = () => now;
    for (let round = await startRound(id, 'all'), i = 0; round; round = last.next) {
      asked.push(round.question.prompt);
      last = await answer(round, i++ === 1 ? 0 : 1); // miss the second question once
    }
    const today = await startRound(id, 'due');
    Date.now = () => now + DAY;
    const tomorrow = await startRound(id, 'due');
    return { asked, score: last.rightFirstTry, keys: Object.keys(last).sort(), today, tomorrow: [tomorrow.question.prompt, tomorrow.total] };
  });
  check(same(r, { asked: ['Q0', 'Q1', 'Q2', 'Q1'], score: 2, keys: ['correct', 'explanation', 'next', 'rightChoice', 'rightFirstTry'], today: null, tomorrow: ['Q1', 1] }),
    `a round repeats a miss, and only that question is asked the next day: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('Mine', 1));
    await s.saveAnswer(id, { position: 0, ...miss }, now - DAY);
    Date.now = () => now;
    const round = await startRound(id, 'due');
    const [first, second] = await Promise.all([answer(round, 1), answer(round, 0)]); // both taps before the first is saved
    const third = await answer(round, 0);                                            // and one after
    const { stage, due } = await s.db.progress.get([id, 0]);
    return { correct: [first, second, third].map((a) => a.correct), stage, days: (due - now) / DAY };
  });
  check(same(r, { correct: [true, true, true], stage: 1, days: 3 }), `a double tap counts once, and the first tap wins: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, DAY, now }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('Mine', 1)), round = await startRound(id, 'all');
    const problem = (p) => p.then(() => 'no error', (e) => e.message);
    Date.now = () => now;
    const messages = [await problem(answer(round, 7))];
    await s.deletePack(id);
    messages.push(await problem(answer(round, 0)), await problem(startRound(id, 'all')));
    await s.savePack(pack('Mine', 1));
    return { messages, retry: (await answer(round, 0)).correct, due: await s.duePositions(id, now + DAY) };
  });
  check(same(r, { messages: ['That is not one of the choices.', 'That pack is no longer on this phone.', 'That pack is no longer on this phone.'], retry: false, due: [0] }),
    `an answer that failed can be tried again: ${JSON.stringify(r)}`);

  // A full phone, imitated: the browser refuses to write missed questions.
  r = await reopening(async ({ s, pack, DAY, now }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('Mine', 2)), round = await startRound(id, 'all');
    Date.now = () => now;
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (this.name === 'progress') throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); };
    const full = await answer(round, 0).catch((e) => ({ refused: e.message }));
    IDBObjectStore.prototype.put = real;
    const later = full.next && await answer(full.next, 0);
    return { full: [full.refused, full.correct, full.rightChoice, full.explanation, full.notSaved], later: later && [later.correct, later.notSaved ?? 'saved'], due: await s.duePositions(id, now + DAY) };
  });
  check(same(r, { full: [null, false, 1, 'Why 0', 'Could not save. The phone may be out of space.'], later: [false, 'saved'], due: [1] }),
    `on a full phone a wrong answer is still marked, and says it was not saved: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    const { startRound } = await import('/src/quiz/session.ts');
    const mine = await s.savePack(pack('Mine', 3));
    await s.saveAnswer(mine.id, { position: 2, ...miss }, now);
    await s.savePack(pack('Mine', 3)); // the same pack again must keep its missed questions
    const kept = await s.duePositions(mine.id, now + DAY);
    await s.db.packs.delete(mine.id);  // removed some other way than deletePack
    const other = await s.savePack(pack('Other', 1));
    Date.now = () => now + DAY;
    return { kept, sameId: other.id === mine.id, left: await s.duePositions(other.id, now + DAY), round: await startRound(other.id, 'due').catch((e) => e.message) };
  });
  check(same(r, { kept: [2], sameId: true, left: [], round: null }), `a new pack never inherits missed questions, and the same pack keeps its own: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, now, DAY }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { encodePack, decodePack } = await import('/src/packs/pack.ts');
    const { id } = await s.savePack(pack('Mine', 1)), round = await startRound(id, 'all');
    const p = decodePack(pack('Other', 1));
    p.questions[0] = { ...p.questions[0], choices: ['yes', 'no'], answer: 0, explanation: 'Why other' };
    await s.deletePack(id);
    const other = await s.savePack(encodePack(p));
    Date.now = () => now;
    return { sameId: other.id === id, result: await answer(round, 1).then((a) => a.explanation, (e) => e.message), due: await s.duePositions(id, now + DAY) };
  });
  check(same(r, { sameId: true, result: 'That pack is no longer on this phone.', due: [] }), `an old round is never marked against a different pack: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack }) => {
    const { startRound } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('No questions'));
    return [await startRound(id, 'all'), await startRound(id, 'due')];
  });
  check(same(r, [null, null]), 'a pack with no questions has nothing to ask');

  // Data meter
  r = await reopening(
    async ({ s, pack }) => {
      const [a, b] = [pack('Mine'), pack('A longer title')];
      await s.savePack(a, 'download'); await s.savePack(a, 'download');
      await s.savePack(a, 'camera'); await s.savePack(b, 'camera');
      const { id } = await s.savePack(b, 'file');
      await s.deletePack(id); await s.savePack(b, 'file');
      await s.savePack(pack('Did not say how'));
    },
    async ({ s, pack }) => {
      const [a, b] = [pack('Mine').length, pack('A longer title').length];
      return { got: await s.meterTotals(), want: { download: a, camera: a + b, file: b }, differ: a !== b };
    });
  check(r.differ && same(r.got, r.want), `the meter counts each pack once for each way it arrived: ${JSON.stringify(r.got)}`);

  r = await reopening(async ({ s }) => s.meterTotals());
  check(same(r, { download: 0, camera: 0, file: 0 }), `the meter starts at zero: ${JSON.stringify(r)}`);

  // A phone with packs saved by the version before progress and the meter.
  r = await reopening(
    ({ pack }) => new Promise((done, fail) => {
      const open = indexedDB.open('studypack', 20); // Dexie stores its version 2 as 20
      open.onupgradeneeded = () => {
        const packs = open.result.createObjectStore('packs', { keyPath: 'id' });
        packs.createIndex('savedAt', 'savedAt');
        packs.put({ id: 'algebra-1', title: 'Mine', subject: 'Maths', language: 'en', level: 'Any', edition: 1, questions: 0, bytes: pack('Mine'), savedAt: 1 });
      };
      open.onsuccess = () => { open.result.close(); done(); };
      open.onerror = () => fail(open.error);
    }),
    async ({ s, miss, DAY, now }) => {
      const rows = await s.db.packs.toArray();
      await s.saveAnswer('algebra-1', { position: 0, ...miss }, now);
      return { titles: rows.map((p) => p.title), opens: s.readPack(rows[0].bytes).title, savedAt: rows[0].savedAt, due: await s.duePositions('algebra-1', now + DAY) };
    });
  check(same(r, { titles: ['Mine'], opens: 'Mine', savedAt: 1, due: [0] }), `packs already on a phone survive the upgrade: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
