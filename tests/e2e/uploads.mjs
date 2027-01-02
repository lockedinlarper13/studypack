// Runs the upload program as Supabase would: the one built file, in Deno, over real connections. The database is a
// stand-in, so this does not test the SQL. It needs Deno on this computer, and downloads nothing.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { join } from 'node:path';
import { gzipSync } from 'fflate';
import { buildProgram } from '../../scripts/uploads/build.ts';
import { packFromDraft } from '../../src/packs/make.ts';
import { decodePack } from '../../src/packs/pack.ts';

if (spawnSync('deno', ['--version']).error) { console.log('NOT RUN: Deno is not on this computer, so the upload program was not tested.'); process.exit(0); }
const root = join(import.meta.dirname, '../..'), out = join(root, '.tmp/uploads-test'), PORT = 5201, DB = 5202, SITE = 'https://example.org', KEY = 'sb_secret_made_up_for_this_test', PACKS = `http://127.0.0.1:${DB}/packs/index.json`;
let failed = 0;
const check = (what, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || extra === '' ? '' : `: ${extra}`}`); if (!ok) failed++; };

const saved = [], asked = [];
let mode = 'normal';
const db = createServer(async (req, res) => {
  let body = ''; for await (const part of req) body += part;
  if (req.url === '/packs/index.json') return res.end('[{"id":"made-0123456789abcdef"}]');
  asked.push({ url: req.url, key: req.headers.apikey, bearer: req.headers.authorization });
  if (mode === 'broken') { res.writeHead(500); return res.end('{"message":"secret internal detail"}'); }
  if (mode === 'odd') return res.end('"something else"');
  const values = JSON.parse(body);
  if (req.url.endsWith('/receive_report')) return res.end('"saved"');
  const known = saved.includes(values.pack_base64);
  if (!known) saved.push(values.pack_base64);
  res.end(JSON.stringify(known ? 'known' : 'saved'));
}).listen(DB, '127.0.0.1');

await buildProgram(out);
const code = readFileSync(join(out, 'index.js'), 'utf8');
check('the program is one file that needs nothing else', !/^\s*import\b|\bimport\(|\brequire\(/m.test(code));
const deno = spawn('deno', ['run', '--no-remote', '--no-npm', '--no-prompt', '--no-config', '--no-lock', `--allow-net=127.0.0.1:${PORT},127.0.0.1:${DB}`, '--allow-env=SITE,PACK_LIST,SUPABASE_URL,SUPABASE_SECRET_KEYS', join(out, 'index.js')],
  { env: { PATH: process.env.PATH, HOME: process.env.HOME, SITE, PACK_LIST: PACKS, SUPABASE_URL: `http://127.0.0.1:${DB}`, SUPABASE_SECRET_KEYS: JSON.stringify({ default: KEY }), DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORT}` } });
let log = ''; deno.stdout.on('data', (d) => { log += d; }); deno.stderr.on('data', (d) => { log += d; });

try {
  const url = `http://127.0.0.1:${PORT}/`;
  for (let i = 0; i < 100 && !log.includes('Listening'); i++) await new Promise((r) => setTimeout(r, 100));
  if (!log.includes('Listening')) throw new Error(`Deno did not start. ${log}`);
  const send = async (body, type = 'application/octet-stream', method = 'POST') => {
    const reply = await fetch(url, { method, headers: { 'content-type': type }, body, duplex: 'half', signal: AbortSignal.timeout(20_000) });
    const text = await reply.text();
    return { status: reply.status, text, message: text && JSON.parse(text).message, headers: reply.headers };
  };
  const draft = { title: 'क्‍ष cells', subject: 'Biology', language: 'hi', lesson: [{ heading: 'Cells', body: 'Alive.' }], questions: [] };
  const honest = await packFromDraft(draft, 'en');

  const first = await send(honest);
  check('an honest pack is saved', first.status === 201, first.text);
  check('exactly as the app made it', Buffer.from(saved[0] ?? '', 'base64').equals(Buffer.from(honest)));
  check('the secret key goes to the database, in the right place', asked[0]?.key === KEY && asked[0].bearer === undefined);
  check('the same pack sent 20 times at once is refused every time', (await Promise.all(Array.from({ length: 20 }, () => send(honest)))).every((r) => r.status === 409) && saved.length === 1);
  check('only our website may use it from a page', first.headers.get('access-control-allow-origin') === SITE);
  check('a browser that asks first is answered', (await fetch(url, { method: 'OPTIONS' })).status === 204);

  const before = asked.length;
  const bomb = gzipSync(new Uint8Array(45_000_000)), start = performance.now(), blown = await send(bomb);
  check(`a ${Math.round(bomb.length / 1024)} KB file that unpacks to 45 MB is refused quickly`, blown.status === 400 && performance.now() - start < 1000, `${blown.status} after ${Math.round(performance.now() - start)} ms`);
  let sent = 0;
  const endless = new ReadableStream({ async pull(c) { if (sent > 50_000_000) return c.close(); sent += 65_536; c.enqueue(new Uint8Array(65_536)); await new Promise((r) => setTimeout(r)); } });
  const cut = await send(endless).catch(() => ({ status: 'cut off' }));
  check('an endless file is stopped early', [413, 'cut off'].includes(cut.status) && sent < 10_000_000, `${cut.status} after ${sent} bytes`);
  const lie = await new Promise((done) => {
    const socket = connect(PORT, '127.0.0.1', () => socket.write(`POST / HTTP/1.1\r\nHost: x\r\nContent-Type: application/octet-stream\r\nContent-Length: 10\r\nConnection: close\r\n\r\n${'x'.repeat(500)}`));
    let got = ''; socket.on('data', (d) => { got += d; }); socket.on('close', () => done(got)); socket.on('error', () => done(got));
  });
  check('a false size is not trusted', !/ 201 /.test(lie), lie.slice(0, 80));
  const forged = await send(gzipSync(Buffer.from(JSON.stringify({ ...decodePack(honest), id: 'percentages' }))));
  check('a copied id is refused', forged.status === 400 && forged.message.startsWith('This app did not make'), forged.text);
  for (const [what, body] of [['nothing', new Uint8Array()], ['random bytes', crypto.getRandomValues(new Uint8Array(5000))], ['half a file', honest.slice(0, 40)]]) check(`${what} is refused`, (await send(body)).status === 400);
  check('none of these reached the database', asked.length === before, asked.length - before);

  // The heaviest files that fit in 50 KB and 1 MB. Supabase stops a program after 2 seconds of work.
  let slowest = 0;
  for (const text of [`[${'[],'.repeat(330_000)}[]]`, '['.repeat(900_000), JSON.stringify({ ...decodePack(honest), lesson: Array(60_000).fill({ heading: '', body: '' }) }), JSON.stringify({ ...decodePack(honest), title: '\u200c'.repeat(300_000) }), `{${Array.from({ length: 24_000 }, (_, i) => `"k${i}":1`).join()}}`]) {
    const body = gzipSync(Buffer.from(text), { level: 9 });
    if (body.length > 51_200) { check('the heavy test file fits', false, body.length); continue; }
    const from = performance.now(), reply = await send(body);
    slowest = Math.max(slowest, performance.now() - from);
    if (reply.status !== 400) check('a heavy file is refused', false, reply.status);
  }
  check(`the heaviest files take at most ${Math.round(slowest)} ms, under half of what Supabase allows`, slowest < 1000);

  // The heaviest pack we found, cut to 7 sections, because 8 would be over the limit on lines. With 20 it was 1.6 seconds
  // of work before the compression level changed.
  const busy = await packFromDraft({ ...draft, title: 'Heavy', lesson: Array.from({ length: 7 }, () => ({ heading: 'H', body: '👩\u200D🔬'.repeat(3990) })) }, 'en');
  const from = performance.now(), heavy = await send(busy), took = performance.now() - from;
  check(`the heaviest pack that is accepted takes ${Math.round(took)} ms`, heavy.status === 201 && took < 1000, `${heavy.status} after ${Math.round(took)} ms`);

  check('a report is taken', (await send(JSON.stringify({ id: 'made-0123456789abcdef', reason: 'copied' }), 'application/json')).status === 201);
  check('a report about a pack we do not have never reaches the database', (await send(JSON.stringify({ id: 'made-0000000000000000', reason: 'copied' }), 'application/json')).status === 404 && asked.filter((a) => a.url.endsWith('/receive_report')).length === 1);
  check('a report in someone’s own words is refused', (await send(JSON.stringify({ id: 'made-0123456789abcdef', reason: 'Ana wrote it' }), 'application/json')).status === 400);
  for (const m of ['broken', 'odd']) {
    mode = m;
    const reply = await send(await packFromDraft({ ...draft, title: m }, 'en'));
    check(`a database that is ${m} means uploads are closed, with no details`, reply.status === 503 && reply.message === 'Uploads are closed right now. Your pack is still on your phone.', reply.text);
  }
  check('the log never shows the key, the pack or the database’s words', !/sb_secret|cells|internal detail/.test(log), log);
} catch (e) { check('the test ran to the end', false, e.message); } finally {
  deno.kill(); db.close(); db.closeAllConnections(); rmSync(out, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
