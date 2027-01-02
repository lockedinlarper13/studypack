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

// Runs `steps` in a fresh browser, without the pack that comes with the app, and returns the titles left in storage.
async function titlesAfter(steps) {
  const page = await (await noTestPack(await browser.newContext())).newPage();
  await page.goto('http://localhost:5199/');
  const titles = await page.evaluate(async (source) => {
    const { encodePack } = await import('/src/packs/pack.ts');
    const { savePack, db } = await import('/src/storage/db.ts');
    await db.packs.clear();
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
      const at = (day, hour = 4) => new Date(2027, 0, 15 + day, hour).getTime(); // a new day starts at 4 in the morning
      return new Function('s', 'pack', 'miss', 'right', 'DAY', 'now', 'at', `return (${source})({ s, pack, miss, right, DAY, now, at })`)(s, pack, miss, right, 86_400_000, at(0, 20), at);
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
    async ({ s, at }) => [await s.duePositions('algebra-1', at(1) - 1), await s.duePositions('algebra-1', at(1))]);
  check(same(r, [[], [1, 4]]), `missed questions are still there after reopening, and due the next morning: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, right, now, at }) => {
    const { id } = await s.savePack(pack('Mine')), seen = [];
    let day = 0;
    await s.saveAnswer(id, { position: 0, ...miss }, now);
    for (const days of [1, 3, 7]) {
      seen.push((await s.duePositions(id, at(day + days) - 1)).length);
      day += days;
      seen.push((await s.duePositions(id, at(day))).length);
      await s.saveAnswer(id, { position: 0, ...right }, at(day, 7 + day)); // at a different hour each time
    }
    return { seen, left: await s.db.progress.count() };
  });
  check(same(r, { seen: [0, 1, 0, 1, 0, 1], left: 0 }), `a question returns after 1, 3 and 7 days, then is forgotten: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    const { id } = await s.savePack(pack('Mine')), later = { position: 0, correct: true, firstTry: false };
    await s.saveAnswer(id, { position: 0, ...miss }, now); await s.saveAnswer(id, later, now + 60_000);
    const sameDay = await s.duePositions(id, now + 2 * DAY);
    await s.saveAnswer(id, later, now + 2 * DAY); // the round was left open for two days
    return { sameDay, leftOpen: await s.duePositions(id, now + 2 * DAY), comesBack: await s.duePositions(id, now + 6 * DAY) };
  });
  check(same(r, { sameDay: [0], leftOpen: [], comesBack: [0] }), `right on a later try only counts as remembering on another day: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now }) => {
    await s.db.packs.clear(); // without the pack that comes with the app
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
  check(same(r, { asked: ['Q0', 'Q1', 'Q2', 'Q1'], score: 2, keys: ['correct', 'explanation', 'next', 'rightChoice', 'rightFirstTry', 'tomorrow'], today: null, tomorrow: ['Q1', 1] }),
    `a round repeats a miss, and only that question is asked the next day: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s, pack, miss, DAY, now, at }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const { id } = await s.savePack(pack('Mine', 1));
    await s.saveAnswer(id, { position: 0, ...miss }, now - DAY);
    Date.now = () => now;
    const round = await startRound(id, 'due');
    const [first, second] = await Promise.all([answer(round, 1), answer(round, 0)]); // both taps before the first is saved
    const third = await answer(round, 0);                                            // and one after
    const { stage, due } = await s.db.progress.get([id, 0]);
    return { correct: [first, second, third].map((a) => a.correct), stage, inThreeDays: due === at(3) };
  });
  check(same(r, { correct: [true, true, true], stage: 1, inThreeDays: true }), `a double tap counts once, and the first tap wins: ${JSON.stringify(r)}`);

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

  // Someone who looks at the answer in active recall and leaves has not shown that they remember it.
  r = await reopening(async ({ s, miss, DAY, now }) => {
    const p = await import('/src/quiz/session.ts'), { encodePack } = await import('/src/packs/pack.ts');
    const q = (n) => ({ prompt: `Q${n}`, choices: ['green leaves', 'warm water', 'dry sand'], answer: 1, explanation: 'x', reviewed: true });
    const { id } = await s.savePack(encodePack({ formatVersion: 2, id: 'words', title: 'Words', language: 'en', subject: 'S', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'x' }], questions: [q(0), q(1), q(2), q(3)], sources: [] }));
    for (const position of [0, 1, 2, 3]) await s.saveAnswer(id, { position, ...miss }, now - DAY);
    Date.now = () => now;
    const stage = async () => (await s.db.progress.where('packId').equals(id).sortBy('position')).map((m) => m.stage), at = (round, position) => ({ ...round, queue: [position] });
    const recall = await p.startRecall(id, 'due'), quiz = await p.startRound(id, 'due');
    const shown = (await p.answerRecall(at(recall, 0), 'no idea at all')).verdict; // sees the right answer, and leaves
    await p.recallChoices(at(recall, 1));                                          // sees the choices, and leaves
    await p.answer(at(quiz, 0), 1);
    const typed = (await p.answerRecall(at(recall, 1), 'warm water')).verdict;
    const honest = at(recall, 2); await p.answerRecall(honest, 'hot water'); await p.markRecall(honest, 'yes'); // stays, and says so
    await p.answerRecall(at(recall, 3), 'no idea'); Date.now = () => now + 7 * 3_600_000; await p.answer(at(quiz, 3), 1); // hours later
    return { shown, typed, stages: await stage(), dueNow: (await s.duePositions(id, now)).length };
  });
  check(same(r, { shown: 'unsure', typed: 'right', stages: [0, 0, 1, 1], dueNow: 0 }), `looking at the answer and leaving does not count as remembering: ${JSON.stringify(r)}`);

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

  // The data meter. Every row is one way a pack can arrive: what happens, then what the meter must say.
  // a and b are the sizes of two packs, which are not the same.
  for (const [name, steps, want] of [
    ['a download is data used', ['a download'], ['a', 0, 0]],
    ['a pack from another phone is data saved, by camera or as a file', ['a camera', 'b file'], [0, 'a', 'b']],
    ['every download uses data, even of a pack that is already here', ['a download', 'a download'], ['2a', 0, 0]],
    ['and so does one after the pack was deleted', ['a download', 'delete', 'a download'], ['2a', 0, 0]],
    ['a pack that was downloaded here saves nothing when it comes again by camera or as a file', ['a download', 'a camera', 'a file'], ['a', 0, 0]],
    ['nor does one that came without internet before', ['a camera', 'a camera', 'a file'], [0, 'a', 0]],
    ['nor one that was made here or came with the app', ['a', 'a camera'], [0, 0, 0]],
    ['deleting a pack to receive it again does not count it twice, whichever way it comes', ['a camera', 'delete', 'a camera', 'delete', 'a file'], [0, 'a', 0]],
    ['a deleted download that comes back from another phone did save a second download', ['a download', 'delete', 'a camera'], ['a', 'a', 0]],
    ['a download after that is still data used', ['a camera', 'delete', 'a download'], ['a', 'a', 0]],
    ['saving without saying how is not counted', ['a'], [0, 0, 0]],
  ]) {
    r = await reopening(
      `async ({ s, pack }) => { await s.db.packs.clear(); const files = { a: pack('Mine'), b: pack('A longer title') };
        for (const step of ${JSON.stringify(steps)}) { const [what, way] = step.split(' '); await (what === 'delete' ? s.deletePack('algebra-1') : s.savePack(files[what], way)); } }`,
      `async ({ s, pack }) => { const a = pack('Mine').length, b = pack('A longer title').length, size = { a, b, '2a': 2 * a }, got = await s.meterTotals();
        return [a !== b, [got.download, got.camera, got.file], ${JSON.stringify(want)}.map((x) => size[x] ?? x)]; }`);
    check(r[0] && same(r[1], r[2]), `the meter: ${name}: ${JSON.stringify(r[1])}`);
  }

  // The same pack in another file. Each version of the zip library packs its own way, so the bytes differ, but not one word does.
  const PACKED = `
    const { decodePack } = await import('/src/packs/pack.ts'), { gzipSync, strToU8 } = await import('/@id/fflate');
    const zip = (p, level) => gzipSync(strToU8(JSON.stringify(p)), { level, mtime: 0 });
    const again = (bytes, level) => zip(decodePack(bytes), level);
    const left = async () => (await s.db.packs.toArray()).map((p) => p.id.split('~').length === 1 ? p.title : 'beside: ' + p.title).sort();
    await s.db.packs.clear();`;
  const repacked = (steps) => reopening(`async ({ s, pack, miss, DAY, now }) => {${PACKED} return (${steps})(); }`);

  for (const [from, to] of [[9, 7], [7, 9]]) {
    r = await repacked(`async () => {
      const file = pack('Mine', 3), old = again(file, ${from}), fresh = again(file, ${to}), { id } = await s.savePack(old, 'download');
      await s.saveAnswer(id, { position: 2, ...miss }, now); await s.saveAnswer(id, { position: 0, correct: true, firstTry: true, game: { points: 30, counts: true } }, now);
      const next = await s.savePack(fresh, 'camera');
      return [String(old) !== String(fresh), next.id === id, await left(), await s.duePositions(id, now + DAY), (await s.bestScore(id, now)).points];
    }`);
    check(same(r, [true, true, ['Mine'], [2], 30]), `a lesson zipped at level ${from}, then again at level ${to}, is one lesson, and keeps its missed questions and best score: ${JSON.stringify(r)}`);
  }

  r = await repacked(`async () => {
    const other = pack('Other', 2), { id: mine } = await s.savePack(pack('Mine', 2)), { id } = await s.savePack(again(other, 9));
    await s.saveAnswer(mine, { position: 0, ...miss }, now); await s.saveAnswer(id, { position: 1, ...miss }, now);
    const next = await s.savePack(again(other, 7));
    return [next.id === id, await left(), await s.duePositions(mine, now + DAY), await s.duePositions(id, now + DAY)];
  }`);
  check(same(r, [true, ['Mine', 'beside: Other'], [0], [1]]), `the lesson saved beside mine is also one lesson when it comes again in another file: ${JSON.stringify(r)}`);

  r = await repacked(`async () => {
    const other = again(pack('Other', 2), 9), { id: mine, ...row } = await s.savePack(pack('Mine', 2));
    const id = 'algebra-1~' + 'a1'.repeat(32); // a name given by an earlier version, from the bytes of the file
    await s.db.packs.put({ ...row, id, title: 'Other', bytes: other }); await s.saveAnswer(id, { position: 1, ...miss }, now);
    const next = await s.savePack(again(other, 7));
    return [next.id === id, await left(), await s.duePositions(id, now + DAY)];
  }`);
  check(same(r, [true, ['Mine', 'beside: Other'], [1]]), `and when an earlier version of the app saved it: ${JSON.stringify(r)}`);

  r = await repacked(`async () => {
    const p = decodePack(pack('Mine', 2)), changed = structuredClone(p); changed.questions[1].explanation += '.';
    const turned = Object.fromEntries(Object.entries(p).reverse()); // the same words, with the parts in another order
    const ids = []; for (const x of [p, changed, turned, changed]) ids.push((await s.savePack(zip(x, 9))).id);
    return [ids[0] === ids[2], ids[1] === ids[3], ids[0] !== ids[1], await left()];
  }`);
  check(same(r, [true, true, true, ['Mine', 'beside: Mine']]), `one different letter makes it another pack, saved beside mine: ${JSON.stringify(r)}`);

  r = await repacked(`async () => {
    const small = again(pack('Mine', 3), 9), big = again(small, 0), size = async () => (await s.findPack('algebra-1')).bytes.length;
    await s.savePack(small, 'camera'); await s.savePack(big, 'file'); const kept = await size();
    await s.savePack(big, 'download'); // from our own library, which says exactly which file it is
    return [big.length > small.length, kept === small.length, await size() === big.length, await left()];
  }`);
  check(same(r, [true, true, true, ['Mine']]), `a bulky copy from another phone does not replace the small file, but a download does: ${JSON.stringify(r)}`);

  r = await repacked(`async () => {
    const file = pack('Mine', 3); for (const level of [9, 7, 0]) await s.savePack(again(file, level), 'camera');
    await s.deletePack('algebra-1'); await s.savePack(again(file, 0), 'camera');
    return [(await s.meterTotals()).camera - again(file, 9).length, await s.db.meter.count()];
  }`);
  check(same(r, [0, 1]), `the meter counts it once, however it was zipped: ${JSON.stringify(r)}`);

  r = await repacked(`async () => {
    const { id, ...row } = await s.savePack(pack('Mine')); await s.db.packs.put({ ...row, id, bytes: new Uint8Array([1, 2, 3]) });
    await s.savePack(pack('Other'));
    const huge = gzipSync(new Uint8Array(20_000_000)), said = await s.savePack(huge).then(() => 'saved', (e) => e.message);
    return [await left(), said];
  }`);
  check(same(r, [['Mine', 'beside: Other'], 'That is not a valid study pack.']), `a saved pack that no longer opens does not stop another, and a huge one is still refused: ${JSON.stringify(r)}`);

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
      const { decodePack } = await import('/src/packs/pack.ts');
      const rows = await s.db.packs.toArray();
      await s.saveAnswer('algebra-1', { position: 0, ...miss }, now);
      return { titles: rows.map((p) => p.title), opens: decodePack(rows[0].bytes).title, savedAt: rows[0].savedAt, due: await s.duePositions('algebra-1', now + DAY) };
    });
  check(same(r, { titles: ['Mine'], opens: 'Mine', savedAt: 1, due: [0] }), `packs already on a phone survive the upgrade: ${JSON.stringify(r)}`);

  // The pack is deleted after an answer is marked, but before it is saved. The delete is queued just ahead of
  // the save, so this does not depend on timing.
  r = await reopening(async ({ s, pack }) => {
    const { startRound, answer } = await import('/src/quiz/session.ts');
    const real = IDBDatabase.prototype.transaction;
    let id, armed = false, deleted = false;
    // Dexie keeps this function when it opens the database, so change it before the first call.
    IDBDatabase.prototype.transaction = function (...a) {
      if (armed && !deleted && a[1] === 'readwrite') { deleted = true; real.call(this, ['packs'], 'readwrite').objectStore('packs').delete(id); }
      return real.apply(this, a);
    };
    ({ id } = await s.savePack(pack('Mine', 2)));
    const round = await startRound(id, 'all');
    armed = true;
    const says = await answer(round, 0).then((a) => ['marked', a.notSaved], (e) => e.message);
    return { deleted, says, left: await s.db.progress.count() };
  });
  check(same(r, { deleted: true, says: 'That pack is no longer on this phone.', left: 0 }), `an answer for a pack deleted meanwhile is not counted: ${JSON.stringify(r)}`);

  // Drafts of packs a student is making
  r = await reopening(
    async ({ s }) => {
      await s.db.packs.clear(); // without the pack that comes with the app
      const d = await import('/src/storage/drafts.ts');
      const half = { title: 'Half done', subject: '', lesson: [{ heading: '', body: 'خلية 🌱' }], questions: [{ prompt: 'Q?', choices: ['a', ''], answer: undefined }] };
      Date.now = () => 1000; await d.saveDraft('draft-1', { ...half, title: '' });
      Date.now = () => 2000; await d.saveDraft('draft-2', { ...half, title: 'Other' });
      Date.now = () => 3000; await Promise.all([d.saveDraft('draft-1', half), d.saveDraft('draft-1', half)]);
    },
    async ({ s }) => {
      const d = await import('/src/storage/drafts.ts');
      const list = await d.listDrafts(), back = await d.openDraft('draft-1');
      await d.deleteDraft('draft-2');
      return { list, body: back.lesson[0].body, choices: back.questions[0].choices, left: (await d.listDrafts()).length, gone: await d.openDraft('draft-2').catch((e) => e.message), packs: await s.db.packs.count() };
    });
  check(same(r, { list: [{ id: 'draft-1', title: 'Half done', savedAt: 3000 }, { id: 'draft-2', title: 'Other', savedAt: 2000 }], body: 'خلية 🌱', choices: ['a', ''], left: 1, gone: 'That draft is no longer on this phone.', packs: 0 }),
    `an unfinished draft is still there after reopening: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s }) => {
    await s.db.packs.clear();
    const d = await import('/src/storage/drafts.ts'), { decodePack } = await import('/src/packs/pack.ts');
    const done = { title: 'Mine', subject: 'Maths', lesson: [{ heading: 'H', body: 'B' }], questions: [{ prompt: 'Q?', choices: ['a', 'b'], answer: 1 }] };
    const problem = await d.makePack({ ...done, questions: [{ prompt: 'Q?', choices: ['a', 'b'] }] }, 'es', 'draft-1').catch((e) => e.message);
    const kept = (await d.listDrafts()).length;
    await d.saveDraft('draft-2', done);
    const [a, b] = await Promise.all([d.makePack(done, 'es', 'draft-1'), d.makePack(done, 'es', 'draft-1')]); // a double tap
    const p = decodePack((await s.findPack(a.id)).bytes);
    return { problem, kept, same: a.id === b.id, packs: await s.db.packs.count(), title: p.title, language: p.language, madeBy: p.madeBy, drafts: (await d.listDrafts()).map((x) => x.id), meter: await s.meterTotals() };
  });
  check(same(r, { problem: 'Mark the right answer for question 1.', kept: 1, same: true, packs: 1, title: 'Mine', language: 'es', madeBy: 'student', drafts: ['draft-2'], meter: { download: 0, camera: 0, file: 0 } }),
    `making a pack keeps the draft until it works, and a double tap makes one pack: ${JSON.stringify(r)}`);

  r = await reopening(async () => {
    const d = await import('/src/storage/drafts.ts'), ids = Array.from({ length: 50 }, d.newDraftId);
    return [new Set(ids).size, ids.every((id) => /^draft-[0-9a-f]{16}$/.test(id))];
  });
  check(same(r, [50, true]), 'every new draft gets its own id');

  r = await reopening(async () => {
    const d = await import('/src/storage/drafts.ts'), form = { title: 'T', subject: '', lesson: [], questions: [] };
    let asked = 0; StorageManager.prototype.persist = async () => { asked++; return false; };
    await d.saveDraft('draft-1', form); const first = asked;
    for (let i = 0; i < 20; i++) await d.saveDraft('draft-1', { ...form, title: 'T' + i });
    return { first, later: asked };
  });
  check(same(r, { first: 1, later: 1 }), `saving a draft asks the browser to keep it, once and not on every letter: ${JSON.stringify(r)}`);

  // The browser may ask the student each time, so once for each time the app is opened, and only when there is something to keep.
  const asking = (does) => reopening(new Function('x', `return (async ({ s, miss, now }) => {
    let asked = 0; StorageManager.prototype.persist = async () => { asked++; return false; };
    await s.db.packs.toArray(); const before = asked;
    ${does}
    return [before, asked];
  })(x)`));
  r = [await asking("await s.findPack('percentages'); await s.findPack('percentages');"),
    await asking("for (let i = 0; i < 5; i++) await s.saveAnswer('percentages', { position: i, ...miss }, now);"),
    await asking("await s.savePack((await s.db.packs.get('percentages')).bytes); await s.saveAnswer('percentages', { position: 0, ...miss }, now);"),
    await asking("await s.saveAnswer('no-such-pack', { position: 0, ...miss }, now).catch(() => {});")];
  check(same(r, [[0, 1], [0, 1], [0, 1], [0, 0]]), `opening the first pack, answering or saving asks the browser to keep it, once: ${JSON.stringify(r)}`);

  // Something is typed after the pack is saved, but before its draft is removed. It is queued just ahead of the
  // removal, so this does not depend on timing.
  r = await reopening(async ({ s }) => {
    await s.db.packs.clear();
    const d = await import('/src/storage/drafts.ts'), done = { title: 'Mine', subject: 'Maths', lesson: [{ heading: 'H', body: 'B' }], questions: [] };
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (this.name === 'packs') this.transaction.db.transaction(['drafts'], 'readwrite').objectStore('drafts').put({ id: 'draft-1', savedAt: 1, draft: { ...done, title: 'Mine, and more' } });
      return real.apply(this, a);
    };
    await d.makePack(done, 'en', 'draft-1');
    IDBObjectStore.prototype.put = real;
    return { packs: (await s.db.packs.toArray()).map((p) => p.title), drafts: (await d.listDrafts()).map((x) => x.title) };
  });
  check(same(r, { packs: ['Mine'], drafts: ['Mine, and more'] }), `words typed while the pack is being made are not deleted with its draft: ${JSON.stringify(r)}`);

  r = await reopening(async ({ s }) => {
    await s.db.packs.clear();
    const d = await import('/src/storage/drafts.ts'), done = { title: 'Mine', subject: 'Maths', lesson: [{ heading: 'H', body: 'B' }], questions: [] };
    const real = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (...a) { if (this.name === 'drafts') throw new DOMException('no', 'UnknownError'); return real.apply(this, a); };
    const says = await d.makePack(done, 'en', 'draft-1').then((p) => p.title, (e) => e.message);
    IDBObjectStore.prototype.delete = real;
    const again = await d.makePack(done, 'en', 'draft-1');
    return { says, packs: await s.db.packs.count(), again: again.title, drafts: (await d.listDrafts()).length };
  });
  check(same(r, { says: 'Mine', packs: 1, again: 'Mine', drafts: 0 }), `a draft that cannot be removed is not an error, because the pack is saved: ${JSON.stringify(r)}`);

  // A phone that used the version before drafts.
  r = await reopening(
    ({ pack }) => new Promise((done, fail) => {
      const open = indexedDB.open('studypack', 30); // Dexie stores its version 3 as 30
      open.onupgradeneeded = () => {
        const packs = open.result.createObjectStore('packs', { keyPath: 'id' });
        packs.createIndex('savedAt', 'savedAt');
        packs.put({ id: 'algebra-1', title: 'Mine', subject: 'Maths', language: 'en', level: 'Any', edition: 1, questions: 0, bytes: pack('Mine'), savedAt: 1 });
        const progress = open.result.createObjectStore('progress', { keyPath: ['packId', 'position'] });
        progress.createIndex('packId', 'packId');
        progress.put({ packId: 'algebra-1', position: 2, stage: 1, due: 5 });
        open.result.createObjectStore('meter', { keyPath: ['way', 'hash'] }).put({ way: 'camera', hash: 'x', size: 99 });
      };
      open.onsuccess = () => { open.result.close(); done(); };
      open.onerror = () => fail(open.error);
    }),
    async ({ s }) => {
      const d = await import('/src/storage/drafts.ts'), { decodePack } = await import('/src/packs/pack.ts');
      await d.saveDraft('draft-1', { title: 'New', subject: '', lesson: [], questions: [] });
      return { opens: decodePack((await s.findPack('algebra-1')).bytes).title, due: await s.duePositions('algebra-1', 6), camera: (await s.meterTotals()).camera, drafts: (await d.listDrafts()).length };
    });
  check(same(r, { opens: 'Mine', due: [2], camera: 99, drafts: 1 }), `packs, missed questions and the meter survive the upgrade that adds drafts: ${JSON.stringify(r)}`);

  // Active recall and the game. This pack has four questions. One of them needs its choices.
  const setUp = `
    const { encodePack } = await import('/src/packs/pack.ts');
    const { startRound, savedRound, answer, startRecall, answerRecall, markRecall, recallChoices, startGame, playGame } = await import('/src/quiz/session.ts');
    const q = (prompt, right) => ({ prompt, choices: ['0 kg', right, '1 kg'], answer: 1, explanation: 'Why ' + prompt, reviewed: false });
    const make = (title, extra) => encodePack({ formatVersion: 2, id: 'recall', title, language: 'en', subject: 'Maths', level: 'Any', edition: 1, lesson: [{ heading: 'H', body: 'x' }], questions: [q('How many kg?', '27 kg'), q('Which of these is heavy?', '5 kg'), q('Why?', 'Because it has more matter in it'), q('And now?', '30 kg')], sources: [], ...extra });
    const problem = (p) => p.then(() => 'no error', (e) => e.message);
    const full = async (table, work) => { const real = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { if (this.name === table) throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); }; try { return await work(); } finally { IDBObjectStore.prototype.put = real; } };`;
  const practice = (...steps) => reopening(...steps.map((step) => `async ({ s, miss, DAY, now }) => { ${setUp} return (${step})({ s, miss, DAY, now }); }`));

  r = await practice(`async ({ s }) => {
    const { id } = await s.savePack(make('Mine')), one = await startRecall(id, 'all'), two = (await answerRecall(one, '27')).next;
    await answerRecall(two, 'more atoms');
    await answerRecall((await markRecall(two, 'partly')).next, '31 kg');
  }`, `async ({ DAY }) => { const real = Date.now; Date.now = () => real() + DAY; return { quiz: (await startRound('recall', 'due')).total, recall: (await startRecall('recall', 'due')).total }; }`);
  check(same(r, { quiz: 2, recall: 2 }), `what was missed in active recall is ready a day later, in both modes: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s, DAY }) => {
    const { id } = await s.savePack(make('Mine')), later = () => s.duePositions(id, Date.now() + DAY);
    const one = await startRecall(id, 'all'), shown = JSON.stringify({ ...one, print: '' });
    const right = await answerRecall(one, ' 27 KG ');
    const unsure = await answerRecall(right.next, 'more atoms'), before = await later();
    const said = await markRecall(right.next, 'partly'), after = await later();
    const wrong = await answerRecall(said.next, '31 kg');
    return { leftOut: one.leftOut, total: one.total, hidden: !/27|choices/.test(shown), right: [right.verdict, right.rightAnswer, right.explanation], unsure, before, said: [said.verdict, said.next.question.prompt], after, wrong: [wrong.verdict, wrong.rightAnswer], end: await later() };
  }`);
  check(same(r, { leftOut: 1, total: 3, hidden: true, right: ['right', '27 kg', 'Why How many kg?'], unsure: { verdict: 'unsure', rightAnswer: 'Because it has more matter in it', explanation: 'Why Why?', missed: ['matter'] }, before: [], said: ['partly', 'And now?'], after: [2], wrong: ['wrong', '30 kg'], end: [2, 3] }),
    `typed answers are marked, and an unsure one saves nothing until the student says: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s, DAY }) => {
    const { id } = await s.savePack(make('Mine')), one = await startRecall(id, 'all');
    const taps = await Promise.all([answerRecall(one, '27'), answerRecall(one, '3')]), stray = await markRecall(one, 'no');
    const two = taps[0].next, choices = await recallChoices(two), tapped = await answerRecall(two, choices[1]);
    const three = tapped.next; await answerRecall(three, 'thirty'); const said = await Promise.all([markRecall(three, 'yes'), markRecall(three, 'no')]);
    return { taps: taps.map((t) => t.verdict), stray: stray.verdict, choices, tapped: tapped.verdict, said: said.map((x) => x.verdict), score: said[0].rightFirstTry, next: said[0].next?.question.prompt, due: await s.duePositions(id, Date.now() + DAY) };
  }`);
  check(same(r, { taps: ['right', 'right'], stray: 'right', choices: ['0 kg', 'Because it has more matter in it', '1 kg'], tapped: 'partly', said: ['right', 'right'], score: 2, next: 'Why?', due: [2] }), `a double tap counts once, and the choices can be shown and tapped: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s, DAY }) => {
    const { id } = await s.savePack(make('Mine')), one = await startRecall(id, 'all');
    const kept = await full('progress', () => answerRecall(one, '3 kg'));
    const two = kept.next; await s.deletePack(id);
    const gone = [await problem(answerRecall(two, 'x')), await problem(markRecall(two, 'yes')), await problem(recallChoices(two)), await problem(startRecall(id, 'all'))];
    await s.savePack(make('Swapped', { questions: [q('A', '1 g'), q('B', '2 g'), q('C', '3 g'), q('D', '4 g')] }));
    gone.push(await problem(answerRecall(two, 'x')), await problem(markRecall(two, 'no')));
    return { kept: [kept.verdict, kept.rightAnswer, kept.notSaved], gone: [...new Set(gone)], left: await s.db.progress.count() };
  }`);
  check(same(r, { kept: ['wrong', '27 kg', 'Could not save. The phone may be out of space.'], gone: ['That pack is no longer on this phone.'], left: 0 }), `active recall on a full phone, and with its pack deleted or swapped: ${JSON.stringify(r)}`);

  // Needing the choices is not the same as remembering. It comes back once in this round, and tomorrow.
  r = await practice(`async ({ s, DAY }) => {
    const { id } = await s.savePack(make('Mine')), one = await startRecall(id, 'all'), due = () => s.duePositions(id, Date.now() + DAY);
    const helped = await answerRecall(one, (await recallChoices(one))[1]), two = helped.next, first = await due();
    await recallChoices(two); await answerRecall(two, 'more atoms'); const said = await markRecall(two, 'yes'), three = said.next;
    const plain = await answerRecall(three, '30 kg'), again = plain.next; await recallChoices(again); const second = await answerRecall(again, '27 kg');
    return { helped: [helped.verdict, helped.rightFirstTry], first, said: said.verdict, plain: [plain.verdict, plain.rightFirstTry], back: again.question.prompt, second: [second.verdict, second.next.question.prompt], due: await due() };
  }`);
  check(same(r, { helped: ['partly', 0], first: [0], said: 'partly', plain: ['right', 1], back: 'How many kg?', second: ['right', 'Why?'], due: [0, 2] }), `an answer that needed the choices comes back once, and never traps the student: ${JSON.stringify(r)}`);

  // A pack is deleted while a round is open, and one that differs only in its right answer takes its place.
  r = await practice(`async ({ s }) => {
    const { id } = await s.savePack(make('Mine')), quiz = await startRound(id, 'all'), recall = await startRecall(id, 'all'), game = await startGame(id);
    const again = await startRound(id, 'all'); await s.savePack(make('Mine')); // the very same pack once more is fine
    const fine = (await answer(again, 1)).correct;
    await s.deletePack(id); await s.savePack(make('Mine', { questions: [q('How many kg?', '27 kg'), q('Which of these is heavy?', '5 kg'), q('Why?', 'Because it has more matter in it'), q('And now?', '30 kg')].map((x) => ({ ...x, answer: 2 })) }));
    return { fine, says: [await problem(answer(quiz, 1)), await problem(answerRecall(recall, '27 kg')), await problem(playGame(game, 1, true))], left: await s.db.progress.count() };
  }`);
  check(same(r, { fine: true, says: Array(3).fill('That pack is no longer on this phone.'), left: 0 }), `an open round is never marked with another pack's answers, even if only the right answer differs: ${JSON.stringify(r)}`);

  // Something fails that has nothing to do with private browsing
  r = await reopening(async ({ s, miss }) => {
    const d = await import('/src/storage/drafts.ts'), e = await import('/src/engine.ts'), says = (p) => p.then(() => 'no error', (x) => x.code);
    await d.saveDraft('draft-1', { title: 'T', subject: '', lesson: [], questions: [] });
    const del = IDBObjectStore.prototype.delete, get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.delete = function () { throw new DOMException('no', 'UnknownError'); };
    const removing = [await says(e.deletePack('percentages')), await says(e.deleteDraft('draft-1'))];
    IDBObjectStore.prototype.delete = del;
    IDBObjectStore.prototype.get = function () { throw new DOMException('no', 'UnknownError'); };
    const opening = [await says(e.openPack('percentages')), await says(e.openDraft('draft-1'))];
    IDBObjectStore.prototype.get = get;
    return { removing, opening, packs: await s.db.packs.count(), drafts: (await d.listDrafts()).length };
  });
  check(same(r, { removing: ['error.notDeleted', 'error.notDeleted'], opening: ['error.notOpened', 'error.notOpened'], packs: 1, drafts: 1 }), `a failed delete or open says what happened, and does not blame private browsing: ${JSON.stringify(r)}`);

  // The game
  // Choice 1 is right. K: right and sure. L: right, but not sure. M: wrong and sure
  const PLAY = `const TURN = { K: [1, true], L: [1, false], M: [0, true] }, play = async (id, turns) => { let g = await startGame(id), last; const best = g.best; for (const c of turns) { last = await playGame(g, ...TURN[c]); g = last.next; } return { best, points: last.points, newBest: last.newBest, over: !g }; };`;
  r = await practice(
    `async ({ s, DAY }) => { ${PLAY} const { id } = await s.savePack(make('Mine')); await play(id, 'KLM'); }`,
    `async ({ s, DAY }) => { ${PLAY} const real = Date.now, day = (n) => { Date.now = () => real() + n * DAY; }; day(1); const lower = await play('recall', 'KMMM'); day(2); const higher = await play('recall', 'KKKK'), next = (await startGame('recall')).best; return { lower, higher, next }; }`);
  check(same(r, { lower: { best: 5, points: 3, newBest: false, over: false }, higher: { best: 5, points: 12, newBest: true, over: true }, next: 12 }), `the best score is kept after closing the app: ${JSON.stringify(r)}`);

  // Phones close pages when memory is low. The student carries on where they were, and no answer counts twice.
  // R: right. W: wrong. Every question's right choice is number 1.
  const QUIZ = `const go = async (round, turns) => { let last; for (const c of turns) { last = await answer(round, c === 'R' ? 1 : 0); round = last.next; } return { round, last }; },
    look = (r) => r && [r.question.prompt, r.done, r.total, r.rightFirstTry], rows = async () => (await s.db.progress.toArray()).map((m) => [m.position, m.stage]);`;
  r = await practice(`async ({ s }) => { ${QUIZ} const { id } = await s.savePack(make('Mine')), { last } = await go(await startRound(id, 'all'), 'RWRRR'); return { end: [last.next, last.rightFirstTry], rows: await rows() }; }`);
  check(same(r, { end: [null, 3], rows: [[1, 0]] }), `without closing the app, one of four is missed: ${JSON.stringify(r)}`);
  const closing = await practice(
    `async ({ s }) => { ${QUIZ} const { id } = await s.savePack(make('Mine')); await go(await startRound(id, 'all'), 'RW'); }`,
    `async ({ s }) => { ${QUIZ} const left = await savedRound('recall', 'all'), { last } = await go(left, 'RRR'); return { left: look(left).slice(1), end: [last.next, last.rightFirstTry], rows: await rows(), after: await savedRound('recall', 'all') }; }`);
  check(same(closing, { left: [1, 4, 1], end: [null, 3], rows: [[1, 0]], after: null }), `after closing the app in the middle, the quiz carries on and ends with the same score: ${JSON.stringify(closing)}`);

  r = await practice(`async ({ s, DAY }) => { ${QUIZ}
    const { id } = await s.savePack(make('Mine')), first = await startRound(id, 'all'), [a, b] = await Promise.all([answer(first, 1), answer(first, 0)]);
    const doubleTap = look(await savedRound(id, 'all')).slice(1);
    const fresh = await startRound(id, 'all'), kept = look(await savedRound(id, 'all')).slice(1); // starting again loses nothing until the first answer
    await answer(fresh, 0); const again = look(await savedRound(id, 'all')).slice(1);
    const at = (await savedRound(id, 'all')), stopped = await full('places', () => answer(at, 1)), same1 = look(await savedRound(id, 'all')).slice(1), rowsFull = await rows();
    await s.db.packs.update(id, { bytes: make('Changed') }); const changed = await savedRound(id, 'all');
    await s.db.packs.update(id, { bytes: make('Mine') }); const back = !!await savedRound(id, 'all');
    await s.deletePack(id); const gone = await problem(savedRound(id, 'all')), leftBehind = await s.db.places.count();
    return { doubleTap, kept, again, notSaved: !!stopped.notSaved, same1, rowsFull, changed, back, gone, leftBehind };
  }`);
  check(same(r, { doubleTap: [1, 4, 1], kept: [1, 4, 1], again: [0, 4, 0], notSaved: true, same1: [0, 4, 0], rowsFull: [[0, 0]], changed: null, back: true, gone: 'That pack is no longer on this phone.', leftBehind: 0 }),
    `a double tap, starting again, a full phone, a changed pack and a deleted pack: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s, DAY }) => { ${QUIZ} const real = Date.now, day = (n) => { Date.now = () => real() + n * DAY; };
    const { id } = await s.savePack(make('Mine')); await go(await startRound(id, 'all'), 'WWW'); day(1.1);
    const due = await startRound(id, 'due'); await go(due, 'RW'); const sameDay = look(await savedRound(id, 'due')).slice(1), other = look(await savedRound(id, 'all')).slice(1);
    day(2.2); const nextDay = await savedRound(id, 'due'), fresh = (await startRound(id, 'due')).total;
    return { sameDay, other, nextDay, fresh };
  }`);
  check(same(r, { sameDay: [1, 3, 1], other: [0, 4, 0], nextDay: null, fresh: 2 }), `the round of missed questions has its own place, and starts again when they are ready again: ${JSON.stringify(r)}`);

  // A quiz carried on the next day. A question missed yesterday is ready again, so a right answer now is today's try: it
  // was remembered. `tomorrow` is what the end of the quiz says, and `due` is what the list of packs offers.
  r = await practice(`async ({ s, DAY }) => { ${QUIZ} const real = Date.now, day = (n) => { Date.now = () => real() + n * DAY; }, out = {};
    const end = async (id, last) => ({ score: last.rightFirstTry, tomorrow: last.tomorrow, rows: await rows(), due: await s.duePositions(id, Date.now()), over: !last.next });
    const carryOn = async (first, then) => { Date.now = real; const { id } = await s.savePack(make('Mine')); await go(await startRound(id, 'all'), first); day(1.1); const { last } = await go(await savedRound(id, 'all'), then), r = await end(id, last); await s.deletePack(id); return r; };
    out.remembered = await carryOn('WR', 'RRR'); out.missedAgain = await carryOn('WR', 'RRWR'); out.notAskedToday = await carryOn('WRRWR', 'R');
    Date.now = real; const { id } = await s.savePack(make('Mine')); await go(await startRound(id, 'all'), 'WRRRR'); day(1.1);
    const again = await startRound(id, 'all'), miss = await full('places', () => answer(again, 0)); out.fullPhone = { said: !!miss.notSaved, ...await end(id, (await go(miss.next, 'RRRR')).last) };
    return out;
  }`);
  check(same(r, { remembered: { score: 3, tomorrow: 0, rows: [[0, 1]], due: [], over: true }, missedAgain: { score: 3, tomorrow: 1, rows: [[0, 0]], due: [], over: true }, notAskedToday: { score: 2, tomorrow: 0, rows: [[0, 0], [3, 1]], due: [0], over: true },
    fullPhone: { said: true, score: 3, tomorrow: 0, rows: [[0, 0]], due: [0], over: true } }), `a quiz carried on the next day counts what was remembered, and its end says the same as the list: ${JSON.stringify(r)}`);

  // Another version of the zip library packs the same words into other bytes, and a download takes over. It is the same pack.
  r = await practice(`async ({ s }) => { ${QUIZ}
    const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
    const mine = make('Mine'), other = await through(await through(mine, new DecompressionStream('gzip')), new CompressionStream('gzip'));
    const { id } = await s.savePack(mine, 'camera'), { round } = await go(await startRound(id, 'all'), 'RW');
    const swapped = await s.savePack(other, 'download'), bytes = [...swapped.bytes].join() === [...other].join() && [...mine].join() !== [...other].join();
    const left = look(await savedRound(id, 'all')); return { bytes, sameId: swapped.id === id, left: left && left.slice(1), open: await answer(round, 1).then((a) => a.correct, (e) => e.message) };
  }`);
  check(same(r, { bytes: true, sameId: true, left: [1, 4, 1], open: true }), `the same pack in other bytes keeps the place in a quiz, and a quiz that is open goes on: ${JSON.stringify(r)}`);

  // The place in a quiz, the best score and the missed questions belong to one pack, and go with it.
  r = await practice(`async ({ s }) => { ${QUIZ}
    const all3 = async (id) => [await s.db.places.where('packId').equals(id).count(), await s.db.best.where('packId').equals(id).count(), await s.db.progress.where('packId').equals(id).count()];
    const leave = async (id) => { await s.db.places.put({ packId: id, which: 'all' }); await s.db.best.put({ packId: id, points: 9, played: '' }); await s.db.progress.put({ packId: id, position: 0, stage: 1, due: 5 }); };
    const study = async (id) => { await go(await startRound(id, 'all'), 'RW'); await playGame(await startGame(id), 1, true); };
    await leave('recall'); const { id } = await s.savePack(make('Mine'), 'camera'), arrives = await all3(id);
    await study(id); const studied = await all3(id);
    await s.savePack(make('Mine'), 'camera'); await s.savePack(make('Mine'), 'download'); const sameAgain = await all3(id);
    const beside = (await s.savePack(make('Changed'), 'file')).id; await s.deletePack(beside); await leave(beside);
    const again = (await s.savePack(make('Changed'), 'download')).id, changed = [again === beside && again !== id, ...await all3(again)], mine = await all3(id);
    await study(again); await s.deletePack(id); return { arrives, studied, sameAgain, changed, mine, deleted: await all3(id), other: await all3(again) };
  }`);
  check(same(r, { arrives: [0, 0, 0], studied: [1, 1, 1], sameAgain: [1, 1, 1], changed: [true, 0, 0, 0], mine: [1, 1, 1], deleted: [0, 0, 0], other: [1, 1, 1] }),
    `a pack that arrives, changes or is deleted leaves no quiz place, best score or missed question to another one: ${JSON.stringify(r)}`);

  // Only the first game of the day can set a best score. After it, the student has just seen every answer.
  const days = `${PLAY} const at = (d, h, m = 0) => { const time = new Date(2027, 0, d, h, m).getTime(); Date.now = () => time; }, best = async (id) => { const g = await startGame(id); return [g.best, g.counts]; };`;
  r = await practice(`async ({ s }) => { ${days}
    at(15, 10); const { id } = await s.savePack(make('Mine')), other = await s.savePack(make('Other')), fresh = await best(id);
    await play(id, 'MMMM'); const again = await play(id, 'KKKK'), after = await best(id), otherPack = [(await best(other.id))[1], (await play(other.id, 'KKKK')).newBest];
    at(16, 0, 5); const nextDay = [(await best(id))[1], (await play(id, 'KKLK')).newBest, ...await best(id)];
    return { fresh, again, after, otherPack, nextDay };
  }`);
  check(same(r, { fresh: [0, true], again: { best: 0, points: 12, newBest: false, over: true }, after: [0, false], otherPack: [true, true], nextDay: [true, true, 11, false] }),
    `losing every question and playing again with full marks does not change the best score, until the next day: ${JSON.stringify(r)}`);
  r = await practice(`async ({ s }) => { ${days}
    at(15, 10); const { id } = await s.savePack(make('Mine'));
    await startGame(id); const onlyLooked = (await best(id))[1]; // opened, but answered nothing, so no answer was seen
    let g = (await playGame(await startGame(id), 0, true)).next; const leftHalfway = await play(id, 'KKKK');
    at(16, 23, 58); g = await startGame(id); g = (await playGame(g, 1, true)).next; at(17, 0, 2); // midnight, during a game
    const midnight = [(await playGame(g, 1, true)).newBest, await best(id)], afterMidnight = (await play(id, 'KKKK')).newBest;
    at(12, 9); const movedBack = [await best(id), (await play(id, 'KKKK')).newBest, (await best(id))[1]]; // someone put the phone's date right
    return { onlyLooked, leftHalfway: leftHalfway.newBest, midnight, afterMidnight, movedBack };
  }`);
  check(same(r, { onlyLooked: true, leftHalfway: false, midnight: [true, [6, false]], afterMidnight: false, movedBack: [[6, true], true, false] }),
    `leaving halfway, midnight during a game, and a date that is moved back: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s, DAY }) => {
    const { id } = await s.savePack(make('Mine')), due = {}; let g = await startGame(id);
    for (const [name, choice, sure] of [['known', 1, true], ['lucky', 1, false], ['honest', 0, false], ['surprised', 0, true]]) {
      const position = g.queue[0]; g = (await playGame(g, choice, sure)).next; due[name] = (await s.duePositions(id, Date.now() + DAY)).includes(position);
    }
    return due;
  }`);
  check(same(r, { known: false, lucky: true, honest: true, surprised: true }), `after the game, everything but "right and sure" comes back the next day: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s }) => {
    ${PLAY} const { id } = await s.savePack(make('Mine')), g = await startGame(id);
    const taps = await Promise.all([playGame(g, 1, true), playGame(g, 0, true)]);
    const other = await s.savePack(make('Other')); await play(other.id, 'KL');
    const each = [(await startGame(id)).best, (await startGame(other.id)).best];
    await s.savePack(make('Mine')); const again = (await startGame(id)).best;
    const open = await startGame(id); await s.deletePack(id); const gone = await problem(playGame(open, 1, true)), left = await s.db.best.count();
    await s.savePack(make('New')); const fresh = (await startGame(id)).best;
    return { taps: taps.map((t) => t.points), each, again, gone, left, fresh };
  }`);
  check(same(r, { taps: [3, 3], each: [3, 5], again: 3, gone: 'That pack is no longer on this phone.', left: 1, fresh: 0 }), `each pack has its own best score, which goes when the pack does: ${JSON.stringify(r)}`);

  r = await practice(`async ({ s }) => {
    const { id } = await s.savePack(make('Mine')), g = await startGame(id), a = await full('best', () => playGame(g, 1, true)), b = await playGame(a.next, 1, false);
    const none = await s.savePack(make('Empty', { id: 'empty', questions: [] })), two = await s.savePack(make('Two', { id: 'two', questions: [{ ...q('8 = 8', 'True'), choices: ['False', 'True'] }] }));
    return { a: [a.points, a.newBest, a.notSaved], b: [b.points, b.notSaved ?? 'saved'], best: (await startGame(id)).best, none: [await startGame(none.id), await startRecall(none.id, 'all'), await startRecall(two.id, 'all')] };
  }`);
  check(same(r, { a: [3, true, 'Could not save. The phone may be out of space.'], b: [5, 'saved'], best: 5, none: [null, null, null] }), `the game carries on when the phone is full, and nothing to ask is null: ${JSON.stringify(r)}`);

  // A phone that used the version with drafts, before the game.
  r = await practice(`() => new Promise((done, fail) => {
      const open = indexedDB.open('studypack', 40); // Dexie stores its version 4 as 40
      open.onupgradeneeded = () => {
        const d = open.result, packs = d.createObjectStore('packs', { keyPath: 'id' }), progress = d.createObjectStore('progress', { keyPath: ['packId', 'position'] }), drafts = d.createObjectStore('drafts', { keyPath: 'id' });
        packs.createIndex('savedAt', 'savedAt'); progress.createIndex('packId', 'packId'); drafts.createIndex('savedAt', 'savedAt');
        packs.put({ id: 'recall', title: 'Mine', subject: 'Maths', language: 'en', level: 'Any', edition: 1, label: null, questions: 4, bytes: make('Mine'), savedAt: 1 });
        progress.put({ packId: 'recall', position: 3, stage: 1, due: 5 }); drafts.put({ id: 'draft-1', savedAt: 1, draft: { title: 'Half', subject: '', lesson: [], questions: [] } });
        d.createObjectStore('meter', { keyPath: ['way', 'hash'] }).put({ way: 'camera', hash: 'x', size: 99 });
      };
      open.onsuccess = () => { open.result.close(); done(); }; open.onerror = () => fail(open.error);
    })`, `async ({ s }) => { const d = await import('/src/storage/drafts.ts'), g = await startGame('recall'); return { best: g.best, due: await s.duePositions('recall', 6), drafts: (await d.listDrafts()).map((x) => x.title), camera: (await s.meterTotals()).camera, packs: await s.db.packs.count() }; }`);
  check(same(r, { best: 0, due: [3], drafts: ['Half'], camera: 99, packs: 1 }), `packs, drafts, missed questions and the meter survive the upgrade that adds the game: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
