// Checks src/engine.ts, the one file the screens use, in a real browser.
// Runs it twice: as the development version and as the release version.
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const AI = 'Written with AI. Not checked by a teacher yet.', STUDENT = 'Made by a student';
const DEV = 'http://localhost:5198/', RELEASE = 'http://localhost:5197/', OUT = 'node_modules/.engine-test';

// Vite takes its mode from NODE_ENV when that is set, so set it before each version.
process.env.NODE_ENV = 'production';
await build({ configFile: false, logLevel: 'error', build: { outDir: OUT, emptyOutDir: true, lib: { entry: { engine: 'src/engine.ts', pack: 'src/packs/pack.ts' }, formats: ['es'] } } });
process.env.NODE_ENV = 'development';
const server = await createServer({ server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const released = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5197, strictPort: true } });
const browser = await chromium.launch(exe);

// Runs `steps` in a new browser with the engine and a pack maker. A list of steps closes and
// reopens the page before each one, and returns what the last one returns.
// The pack that comes with the app is removed first, unless the check is about it.
async function run(steps, { release = false, blocked = false, starter = false } = {}) {
  const page = await (await browser.newContext()).newPage();
  if (blocked) await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError'); }; });
  let result;
  const first = starter || blocked ? [] : [(e) => e.deletePack('percentages')];
  for (const step of [...first, steps].flat()) {
    await page.goto(release ? `${RELEASE}icon-192.png` : `${DEV}icon-192.png`);
    result = await runStep(page, step, release);
  }
  return result;
}
function runStep(page, steps, release) {
  const [engine, pack] = release ? ['/engine.js', '/pack.js'] : ['/src/engine.ts', '/src/packs/pack.ts'];
  return page.evaluate(async ([source, engine, pack]) => {
    const e = await import(engine), { encodePack } = await import(pack);
    const q = (prompt, reviewed) => ({ prompt, choices: ['a', 'b'], answer: 0, explanation: 'x', reviewed });
    const make = (title, extra) => encodePack({ formatVersion: 2, id: 'algebra-1', title, language: 'es', subject: 'Maths', level: 'Any', edition: 3, lesson: [{ heading: 'H', body: 'B' }], questions: [q('Checked', true), q('Not checked', false)], sources: [], ...extra });
    const problem = (p) => Promise.resolve(p).then(() => 'no error', (x) => x.message);
    return new Function('e', 'make', 'problem', `return (${source})(e, make, problem)`)(e, make, problem);
  }, [steps.toString(), engine, pack]);
}

try {
  let r = await run(async (e, make) => { const saved = await e.savePack(make('Mine')); return { row: (await e.listPacks())[0], saved }; });
  const { savedAt, size, sha256, ...rest } = r.row;
  check(same(rest, { id: 'algebra-1', title: 'Mine', subject: 'Maths', language: 'es', level: 'Any', edition: 3, label: AI, questions: 2, due: 0, sameIdAsAnother: false, olderVersion: false })
    && size > 100 && /^[0-9a-f]{64}$/.test(sha256) && Math.abs(Date.now() - savedAt) < 60_000 && r.saved.id === 'algebra-1', `a summary has everything a list needs: ${JSON.stringify(r.row)}`);

  r = await run(async (e, make) => {
    const wait = () => new Promise((d) => setTimeout(d, 5));
    await e.savePack(make('First')); await wait();
    const second = await e.savePack(make('Second')); await wait();
    await e.savePack(make('Third', { id: 'biology' }));
    const before = (await e.listPacks()).map((p) => [p.title, p.sameIdAsAnother]);
    await e.deletePack(second.id);
    return { before, after: (await e.listPacks()).map((p) => [p.title, p.sameIdAsAnother]) };
  });
  check(same(r.before, [['Third', false], ['Second', true], ['First', true]]), `newest first, and packs sharing an id are marked: ${JSON.stringify(r.before)}`);
  check(same(r.after, [['Third', false], ['First', false]]), `the mark goes once one is deleted: ${JSON.stringify(r.after)}`);

  r = await run(async (e, make) => {
    await e.savePack(make('First'));
    const second = await e.savePack(make('Second')), file = await e.getPackFile(second.id);
    await e.deletePack(second.id);
    const again = await e.savePack(file.bytes, 'file');
    return { fileName: file.fileName, title: (await e.openPack(again.id)).title };
  });
  check(same(r, { fileName: 'algebra-1.studypack', title: 'Second' }), `a pack file has a clean name and opens again: ${JSON.stringify(r)}`);

  r = await run(async (e, make) => {
    const { id } = await e.savePack(make('Mine'), 'camera');
    const o = await e.makeFrames((await e.getPackFile(id)).bytes, 400), rx = new e.Receiver();
    for (const f of [o.header, ...o.chunks]) rx.add(f);
    return { complete: rx.complete, playing: typeof e.playlist(o).next().value, title: (await e.savePack(await rx.file(), 'camera')).title };
  });
  check(same(r, { complete: true, playing: 'string', title: 'Mine' }), 'sharing works through the engine alone');

  r = await run(async (e) => {
    const { id } = await e.addSamplePack(), p = await e.openPack(id);
    return [p.title, p.lesson.length, p.questions.length];
  });
  check(same(r, ['Adding by making ten', 3, 5]), `the sample pack opens in development: ${JSON.stringify(r)}`);

  r = await run(async (e, make, problem) => [await problem(e.openPack('gone')), await problem(e.getPackFile('gone')), await problem(e.savePack(new Uint8Array([1, 2, 3]))), await problem(e.deletePack('gone'))]);
  check(same(r, ['That pack is no longer on this phone.', 'That pack is no longer on this phone.', 'That is not a valid study pack.', 'no error']), `problems are plain sentences: ${JSON.stringify(r)}`);

  r = await run(async (e, make, problem) => [await problem(e.listPacks()), await problem(e.openPack('x')), await problem(e.deletePack('x')), await problem(e.savePack(make('Mine')))], { blocked: true });
  check(r.every((m) => m === 'This browser is blocking storage. Turn off private browsing, then try again.'), `blocked storage gives one clear message: ${JSON.stringify(r)}`);

  // A phone with no space left at all cannot even open the storage. Chrome said exactly this on a full disk.
  const fullPhone = async (e, make, problem, name) => {
    const real = IDBFactory.prototype.open, code = (p) => Promise.resolve(p).then(() => 'no error', (x) => x.code);
    IDBFactory.prototype.open = function () { const r = new EventTarget(); r.error = new DOMException('from the browser', name); r.addEventListener('error', (ev) => r.onerror?.(ev)); setTimeout(() => r.dispatchEvent(new Event('error', { cancelable: true })), 5); return r; };
    const full = [await code(e.listPacks()), await code(e.savePack(make('Mine')))];
    IDBFactory.prototype.open = real; // now there is space again, and the app was not closed
    return { full, later: [await code(e.savePack(make('Mine'))), (await e.listPacks()).some((p) => p.title === 'Mine')] };
  };
  r = await run(`(e, make, problem) => (${fullPhone})(e, make, problem, 'QuotaExceededError')`, { starter: true });
  check(same(r, { full: ['error.noRoom', 'error.full'], later: ['no error', true] }), `a completely full phone says it is full, and works again once there is space: ${JSON.stringify(r)}`);
  r = await run(`(e, make, problem) => (${fullPhone})(e, make, problem, 'UnknownError')`, { starter: true });
  check(same(r, { full: ['error.notOpened', 'error.full'], later: ['no error', true] }), `a storage that fails for another reason does not blame private browsing: ${JSON.stringify(r)}`);

  // A pack saved long ago, which today's stricter rules refuse. It must not hide the others, and it can be deleted.
  r = await run(async (e, make) => {
    const { db } = await import('/src/storage/db.ts');
    await e.savePack(make('Good', { id: 'good' }));
    await db.packs.put({ id: 'old', title: 'Old  pack', subject: 'Maths', language: 'en', level: 'Any', edition: 1, questions: 0, bytes: new Uint8Array([1]), savedAt: 1 });
    const list = (await e.listPacks()).map((p) => [p.title, p.label]);
    await e.deletePack('old');
    return { list, after: (await e.listPacks()).length };
  });
  check(same(r, { list: [['Good', AI], ['Old  pack', 'That is not a valid study pack.']], after: 1 }), `one pack that no longer opens does not hide the others: ${JSON.stringify(r)}`);

  r = await run(async (e) => typeof await e.storageIsSafe());
  check(r === 'boolean', 'says whether the phone may clear packs');

  // The quiz. In every question, choice 0 is right.
  r = await run([
    async (e, make) => {
      const { id } = await e.savePack(make('Mine')), first = await e.startRound(id, 'all');
      const a = await e.answer(first, 1), b = await e.answer(a.next, 0);
      return void await e.answer(b.next, 0);
    },
    async (e) => {
      const today = [(await e.listPacks())[0].due, await e.startRound('algebra-1', 'due')];
      const now = Date.now(); Date.now = () => now + 86_400_000;
      const round = await e.startRound('algebra-1', 'due');
      return { today, tomorrow: [(await e.listPacks())[0].due, round.question.prompt, round.total] };
    }]);
  check(same(r, { today: [0, null], tomorrow: [1, 'Checked', 1] }), `a miss survives closing the app and is due a day later: ${JSON.stringify(r)}`);

  r = await run(async (e, make) => {
    const { id } = await e.savePack(make('Mine')), round = await e.startRound(id, 'all');
    const taps = await Promise.all([e.answer(round, 0), e.answer(round, 1)]);
    const now = Date.now(); Date.now = () => now + 86_400_000;
    return { correct: taps.map((t) => t.correct), score: taps[1].rightFirstTry, due: (await e.listPacks())[0].due };
  });
  check(same(r, { correct: [true, true], score: 1, due: 0 }), `a double tap counts once: ${JSON.stringify(r)}`);

  r = await run(async (e, make) => {
    const mine = await e.savePack(make('Mine')), other = await e.savePack(make('Other'));
    for (const { id } of [mine, other]) await e.answer(await e.startRound(id, 'all'), 1);
    const now = Date.now(); Date.now = () => now + 86_400_000;
    const due = async () => Object.fromEntries((await e.listPacks()).map((p) => [p.title, p.due]).sort());
    const before = await due();
    await e.deletePack(mine.id); await e.savePack(make('Mine'));
    return { before, after: await due() };
  });
  check(same(r, { before: { Mine: 1, Other: 1 }, after: { Mine: 0, Other: 1 } }), `a deleted pack starts fresh if it comes back, and others keep theirs: ${JSON.stringify(r)}`);

  // The data meter
  r = await run([
    async (e, make) => {
      const start = await e.getMeter(), a = make('Mine');
      if (JSON.stringify(start) !== '{"downloaded":0,"byCamera":0,"asFile":0}') throw new Error('did not start at zero');
      await e.savePack(a, 'camera'); await e.savePack(a, 'camera'); await e.savePack(make('A longer title'), 'file');
      await e.savePack(make('Did not say how')); await e.addSamplePack();
    },
    async (e, make) => ({ got: await e.getMeter(), want: { downloaded: 0, byCamera: make('Mine').length, asFile: make('A longer title').length } })]);
  check(same(r.got, r.want), `the meter counts camera and file arrivals once each: ${JSON.stringify(r.got)}`);

  r = await run(async (e, make, problem) => [await problem(e.startRound('x', 'all')), await problem(e.getMeter())], { blocked: true });
  check(r.every((m) => m === 'This browser is blocking storage. Turn off private browsing, then try again.'), `blocked storage says so for the quiz and meter: ${JSON.stringify(r)}`);

  // Whatever the release shows in a pack, the quiz asks exactly that, in the same order.
  const shownAndAsked = async (e, make) => {
    const { id } = await e.savePack(make('Mine')), asked = [];
    for (let round = await e.startRound(id, 'all'); round; round = (await e.answer(round, 0)).next) asked.push(round.question.prompt);
    return { shown: (await e.openPack(id)).questions.map((x) => x.prompt), asked };
  };
  for (const release of [false, true]) {
    r = await run(shownAndAsked, { release });
    check(r.asked.length > 0 && same(r.asked, r.shown), `the ${release ? 'release' : 'development'} quiz asks the questions the pack shows: ${JSON.stringify(r.asked)}`);
  }

  const count = async (e, make) => { const { id } = await e.savePack(make('Mine')); return [(await e.listPacks())[0].questions, (await e.openPack(id)).questions.map((q) => q.prompt)]; };
  r = [await run(count), await run(count, { release: true })];
  check(r.every((x) => same(x, [2, ['Checked', 'Not checked']])), `the release keeps unchecked questions, like development: ${JSON.stringify(r)}`);

  // Who wrote a pack, and who it is for
  r = await run(async (e, make) => {
    const done = { questions: [{ prompt: 'x', choices: ['a', 'b'], answer: 0, explanation: 'x', reviewed: true }] };
    await e.savePack(make('Not checked', { id: 'a', curriculum: 'National curriculum', class: 'Year 9' }));
    await e.savePack(make('All checked', { id: 'b', ...done }));
    await e.savePack(make('No questions', { id: 'c', questions: [] }));
    await e.savePack(make('Student', { id: 'd', ...done, madeBy: 'student' }));
    const list = (await e.listPacks()).sort((x, y) => x.id.localeCompare(y.id));
    const opened = []; for (const p of list) opened.push(e.packLabel(await e.openPack(p.id)));
    return { labels: list.map((p) => p.label), opened, forWhom: [list[0].curriculum, list[0].class, list[1].curriculum ?? null] };
  }, { release: true });
  check(same(r, { labels: [AI, null, AI, STUDENT], opened: [AI, null, AI, STUDENT], forWhom: ['National curriculum', 'Year 9', null] }), `lists and opened packs say who wrote them and who they are for: ${JSON.stringify(r)}`);

  // A phone that saved a pack with the version before labels, whose release counted only checked questions.
  r = await run([
    (e, make) => new Promise((done, fail) => {
      const open = indexedDB.open('studypack', 30); // Dexie stores its version 3 as 30
      open.onupgradeneeded = () => {
        const packs = open.result.createObjectStore('packs', { keyPath: 'id' });
        packs.createIndex('savedAt', 'savedAt');
        packs.put({ id: 'algebra-1', title: 'Mine', subject: 'Maths', language: 'es', level: 'Any', edition: 3, questions: 1, bytes: make('Mine'), savedAt: 1 });
        open.result.createObjectStore('progress', { keyPath: ['packId', 'position'] }).createIndex('packId', 'packId');
        open.transaction.objectStore('progress').put({ packId: 'algebra-1', position: 0, stage: 0, due: 1 });
        open.result.createObjectStore('meter', { keyPath: ['way', 'hash'] });
      };
      open.onsuccess = () => { open.result.close(); done(); };
      open.onerror = () => fail(open.error);
    }),
    async (e) => { const [p, ...others] = await e.listPacks(); return { p: [p.title, p.label, p.questions, p.due], others: others.length, opens: (await e.openPack(p.id)).questions.length, asks: (await e.startRound(p.id, 'due')).total }; },
  ], { release: true, starter: true });
  check(same(r, { p: ['Mine', AI, 2, 1], others: 0, opens: 2, asks: 1 }), `a pack saved before labels still lists, opens and remembers what was missed: ${JSON.stringify(r)}`);

  // The pack that comes with the app
  const all = async (e) => (await e.listPacks()).map((p) => [p.id, p.label, p.questions]);
  r = await run([all, all], { release: true, starter: true });
  check(same(r, [['percentages', AI, 9]]), `a new phone has the starter pack once, with its label: ${JSON.stringify(r)}`);

  r = await run(async (e) => ({ lesson: (await e.openPack('percentages')).lesson.length, round: (await e.startRound('percentages', 'all')).total, share: (await e.getPackFile('percentages')).fileName, meter: await e.getMeter() }), { release: true, starter: true });
  check(same(r, { lesson: 6, round: 9, share: 'percentages.studypack', meter: { downloaded: 0, byCamera: 0, asFile: 0 } }), `it can be read, studied and passed on, and the meter does not count it: ${JSON.stringify(r)}`);

  r = await run([(e) => e.deletePack('percentages'), all, all], { release: true, starter: true });
  check(same(r, []), `once deleted, it stays deleted: ${JSON.stringify(r)}`);

  r = await run(async (e) => { const { bytes } = await e.getPackFile('percentages'); await e.savePack(bytes, 'camera'); return (await e.listPacks()).map((p) => p.id); }, { release: true, starter: true });
  check(same(r, ['percentages']), `getting it from a friend too keeps one copy: ${JSON.stringify(r)}`);

  const both = await browser.newContext(), tabs = [await both.newPage(), await both.newPage()];
  for (const t of tabs) await t.goto(`${RELEASE}icon-192.png`);
  await Promise.all(tabs.map((t) => runStep(t, all, true))); // the second window may be a moment too early to see it
  r = await Promise.all(tabs.map((t) => runStep(t, all, true)));
  check(r.every((x) => same(x, [['percentages', AI, 9]])), `opening the app twice at once gives one copy: ${JSON.stringify(r)}`);

  // Imitated: a full phone, which refuses at the end of a save and not at the write. journey.mjs uses the browser's own limit.
  r = await run(async (e, make) => {
    const real = { put: IDBObjectStore.prototype.put, add: IDBObjectStore.prototype.add };
    for (const how of ['put', 'add']) IDBObjectStore.prototype[how] = function (...a) { const r = real[how].apply(this, a); if (this.name === 'packs') this.transaction.abort(); return r; };
    const full = (await e.listPacks()).length;
    Object.assign(IDBObjectStore.prototype, real);
    await e.savePack(make('Mine'));
    return { full, later: (await e.listPacks()).map((p) => p.title) };
  }, { release: true, starter: true });
  check(same(r, { full: 0, later: ['Mine'] }), `a phone too full for the starter pack still opens the app: ${JSON.stringify(r)}`);

  // A pack a student makes
  const form = (change) => ({ title: 'My cells notes', subject: 'Biology', class: 'Year 9', lesson: [{ heading: 'الخلية 🌱', body: 'One.\n\n<script>alert(1)</script>' }], questions: [{ prompt: 'Alive?', choices: ['No', 'Yes'], answer: 1 }], ...change });
  r = await run([
    `async (e) => { const form = ${form}; const first = await e.makePack(form()), again = await e.makePack(form()); return first.id === again.id; }`,
    async (e) => {
      const list = await e.listPacks(), [p] = list, pack = await e.openPack(p.id), round = await e.startRound(p.id, 'all'), a = await e.answer(round, 1);
      return { packs: list.length, about: [p.title, p.label, p.class, p.questions], lesson: pack.lesson, reviewed: pack.questions[0].reviewed, right: [a.correct, a.explanation], meter: await e.getMeter() };
    },
  ], { release: true });
  check(same(r, { packs: 1, about: ['My cells notes', STUDENT, 'Year 9', 1], lesson: form().lesson, reviewed: false, right: [true, ''], meter: { downloaded: 0, byCamera: 0, asFile: 0 } }), `a student's pack is saved once, says who made it, and can be studied: ${JSON.stringify(r)}`);

  r = await run(`async (e, make, problem) => { const form = ${form}; return [await problem(e.makePack(form({ title: ' ' }))), (await e.listPacks()).length]; }`, { release: true });
  check(same(r, ['Give the pack a title.', 0]), `an unfinished pack says what to fix and saves nothing: ${JSON.stringify(r)}`);

  r = await run([`async (e) => { const form = ${form}; const { id } = await e.makePack(form()); const f = await e.getPackFile(id); await e.deletePack(id); await e.savePack(f.bytes, 'file'); }`,
    async (e) => (await e.listPacks()).map((p) => [p.title, p.label])], { release: true });
  check(same(r, [['My cells notes', STUDENT]]), `after it is passed on, the other phone still says a student made it: ${JSON.stringify(r)}`);

  // Drafts of packs a student is making
  r = await run([
    `async (e) => { const form = ${form}; const id = e.newDraftId(); await e.saveDraft(id, form({ title: '' })); await e.saveDraft(id, form({ title: 'Half done', questions: [] })); await e.saveDraft(e.newDraftId(), form({ title: 'Other' })); }`,
    async (e, make, problem) => {
      const list = await e.listDrafts(), { id } = list.find((d) => d.title === 'Half done'), back = await e.openDraft(id);
      await e.deleteDraft(list.find((d) => d.title === 'Other').id);
      return { titles: list.map((d) => d.title).sort(), savedNow: Math.abs(Date.now() - list[0].savedAt) < 60_000, lesson: back.lesson, left: (await e.listDrafts()).length, gone: await problem(e.openDraft('draft-x')), packs: (await e.listPacks()).length };
    },
  ], { release: true });
  check(same(r, { titles: ['Half done', 'Other'], savedNow: true, lesson: form().lesson, left: 1, gone: 'That draft is no longer on this phone.', packs: 0 }), `an unfinished pack can be left and opened again later: ${JSON.stringify(r)}`);

  r = await run([
    `async (e) => { const form = ${form}; await e.saveDraft('draft-1', form({ title: 'Old' })); }`,
    `async (e, make, problem) => {
      const form = ${form}; const says = await problem(e.makePack(form({ title: 'New', subject: '' }), 'draft-1'));
      const kept = (await e.openDraft('draft-1')).title;
      const made = await Promise.all([e.makePack(form({ title: 'New' }), 'draft-1'), e.makePack(form({ title: 'New' }), 'draft-1')]);
      return { says, kept, oneId: made[0].id === made[1].id, noNameInId: /^made-[0-9a-f]{16}$/.test(made[0].id), packs: (await e.listPacks()).map((p) => [p.title, p.label]), drafts: (await e.listDrafts()).length, meter: await e.getMeter() };
    }`,
  ], { release: true });
  check(same(r, { says: 'Say which subject it is.', kept: 'New', oneId: true, noNameInId: true, packs: [['New', STUDENT]], drafts: 0, meter: { downloaded: 0, byCamera: 0, asFile: 0 } }), `making a pack from a draft keeps the draft until it works, then removes it: ${JSON.stringify(r)}`);

  // Imitated: a full phone, while a draft is saved and while a pack is made from it.
  r = await run(`async (e, make, problem) => {
    const form = ${form}; await e.saveDraft('draft-1', form({ title: 'Safe' }));
    const real = IDBObjectStore.prototype.put, full = (table) => { IDBObjectStore.prototype.put = function (...a) { if (this.name === table) throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a); }; };
    full('drafts'); const draft = await problem(e.saveDraft('draft-1', form({ title: 'Lost' })));
    full('packs'); const pack = await problem(e.makePack(form({ title: 'Safe' }), 'draft-1'));
    IDBObjectStore.prototype.put = real;
    return { draft, pack, left: (await e.listDrafts()).map((d) => d.title), packs: (await e.listPacks()).length };
  }`, { release: true });
  check(same(r, { draft: 'Could not save. The phone may be out of space.', pack: 'Could not save. The phone may be out of space.', left: ['Safe'], packs: 0 }), `on a full phone the draft is not lost, and it says why: ${JSON.stringify(r)}`);

  // Active recall and the game, with the pack that comes with the app
  r = await run([
    async (e) => {
      const pack = await e.openPack('percentages'), byPrompt = (r) => pack.questions.find((q) => q.prompt === r.question.prompt);
      let round = await e.startRecall('percentages', 'all'), marks = [], first = round;
      while (round) { const q = byPrompt(round); const a = await e.answerRecall(round, marks.length === 1 ? '' : q.choices[q.answer]); marks.push(a.verdict); round = a.next; }
      window.name = JSON.stringify({ hidden: !('choices' in first.question), asked: first.total + first.leftOut === pack.questions.length, wrong: marks.filter((m) => m === 'wrong').length, extra: marks.length - first.total });
      let game = await e.startGame('percentages'), last;
      while (game) { last = await e.playGame(game, byPrompt(game).answer, true); game = last.next; }
      return last;
    },
    async (e) => { const g = await e.startGame('percentages'); return { ...JSON.parse(window.name), best: g.best, most: g.most, choices: g.question.choices.length }; },
  ], { release: true, starter: true });
  check(r.hidden && r.asked && r.wrong === 1 && r.extra === 1 && r.choices === 3 && r.best > 10 && r.best === r.most, `active recall and the game work in the release, and the best score is kept: ${JSON.stringify(r)}`);

  r = await run(async (e) => { const { id } = await e.addSamplePack(), p = await e.openPack(id); return [p.title, p.questions.length, (await e.listPacks())[0].questions]; }, { release: true });
  check(same(r, ['Adding by making ten', 5, 5]), `the test pack works in the release too, with its questions: ${JSON.stringify(r)}`);
} finally { await browser.close(); await server.close(); await released.close(); }
process.exit(process.exitCode ?? 0);
