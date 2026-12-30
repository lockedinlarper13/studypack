// Checks src/engine.ts, the one file the screens use, in a real browser.
// Runs it twice: as the development version and as the release version.
import { chromium } from 'playwright';
import { build, createServer, preview } from 'vite';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const DEV = 'http://localhost:5198/', RELEASE = 'http://localhost:5197/', OUT = 'node_modules/.engine-test';

// Vite takes its mode from NODE_ENV when that is set, so set it before each version.
process.env.NODE_ENV = 'production';
await build({ configFile: false, logLevel: 'error', build: { outDir: OUT, emptyOutDir: true, lib: { entry: { engine: 'src/engine.ts', pack: 'src/packs/pack.ts' }, formats: ['es'] } } });
process.env.NODE_ENV = 'development';
const server = await createServer({ server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const released = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5197, strictPort: true } });
const browser = await chromium.launch(exe);

// Runs `steps` in an empty browser with the engine and a pack maker.
async function run(steps, { release = false, blocked = false } = {}) {
  const page = await (await browser.newContext()).newPage();
  if (blocked) await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError'); }; });
  await page.goto(release ? `${RELEASE}icon-192.png` : `${DEV}icon-192.png`);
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
  const { savedAt, size, ...rest } = r.row;
  check(same(rest, { id: 'algebra-1', title: 'Mine', subject: 'Maths', language: 'es', level: 'Any', edition: 3, questions: 2, due: 0, sameIdAsAnother: false })
    && size > 100 && Math.abs(Date.now() - savedAt) < 60_000 && r.saved.id === 'algebra-1', `a summary has everything a list needs: ${JSON.stringify(r.row)}`);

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

  r = await run(async (e) => typeof await e.storageIsSafe());
  check(r === 'boolean', 'says whether the phone may clear packs');

  r = await run(async (e, make, problem) => [await problem(e.getLibrary()), await problem(e.downloadPack({})), await problem(e.startRound('x', 'all')), await problem(e.answer({}, 0)), await problem(e.getMeter())]);
  check(r.every((m) => m.endsWith('is not built yet.')), `calls that are not built say so: ${JSON.stringify(r)}`);

  const count = async (e, make) => { const { id } = await e.savePack(make('Mine')); return [(await e.listPacks())[0].questions, (await e.openPack(id)).questions.map((q) => q.prompt)]; };
  r = [await run(count), await run(count, { release: true })];
  check(same(r, [[2, ['Checked', 'Not checked']], [1, ['Checked']]]), `the release leaves out unchecked questions: ${JSON.stringify(r)}`);

  r = await run(async (e, make, problem) => problem(e.addSamplePack()), { release: true });
  check(r === 'The sample pack is only for development.', 'the release has no sample pack');
} finally { await browser.close(); await server.close(); await released.close(); }
process.exit(process.exitCode ?? 0);
