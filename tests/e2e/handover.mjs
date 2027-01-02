// Two phones, using the real screens: one shows the moving code, the other one's camera sees it.
// The picture goes straight from one page to the other, so this tests the screens and not the camera.
// camera.mjs tests a blurred, tilted picture. Neither one replaces two real phones.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { testFile } from './test-file.mjs';
import { noTestPack } from './no-test-pack.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const SITE = 'http://localhost:5189/', OUT = 'node_modules/.handover-test';
const AI = 'Written with AI. Not checked by a teacher yet.', AGAIN = 'This transfer started again';

const whales = { formatVersion: 2, id: 'whales', title: 'Whale facts', language: 'en', subject: 'Zoology', level: 'Any', edition: 1, sources: [],
  lesson: [{ heading: 'Start', body: 'Whales breathe air.' }],
  questions: [{ prompt: 'Do whales breathe air?', choices: ['No', 'Yes'], answer: 1, explanation: 'They do.', reviewed: false }] };
const file = (pack) => ({ name: `${pack.id}.studypack`, mimeType: 'application/gzip', buffer: Buffer.from(gzipSync(JSON.stringify(pack))) });

process.env.NODE_ENV = 'production';
await build({ logLevel: 'error', build: { outDir: OUT, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5189, strictPort: true } });
const browser = await chromium.launch(exe), errors = [];
async function phone(withCamera) {
  const page = await (await noTestPack(await browser.newContext({ viewport: { width: 390, height: 844 } }))).newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => errors.push(e.message));
  if (withCamera) await page.addInitScript(() => {
    const seen = document.createElement('canvas'), ctx = seen.getContext('2d');
    seen.width = seen.height = 900;
    ctx.fillStyle = '#888'; ctx.fillRect(0, 0, 900, 900);
    setInterval(() => { ctx.fillStyle = Math.random() > 0.5 ? '#888' : '#878787'; ctx.fillRect(0, 0, 2, 2); }, 40); // a camera never stands still
    window.look = async (url) => { const picture = new Image(); picture.src = url; await picture.decode(); ctx.drawImage(picture, 0, 0, 900, 900); };
    navigator.mediaDevices.getUserMedia = async () => seen.captureStream(30);
  });
  await page.goto(SITE);
  await page.getByRole('button', { name: 'Receive a pack' }).waitFor();
  return page;
}
const tap = (page, name) => page.getByRole('button', { name }).first().click();
const main = (page) => page.locator('main').innerText().then((t) => t.replace(/\s+/g, ' '));
const pieces = async (page) => Number(/(\d+) of \d+ pieces?/.exec(await main(page))?.[1] ?? 0);
const until = async (work, ms = 25_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) if (await work()) return true; return false; };

let relay;
try {
  const sender = await phone(false), receiver = await phone(true);
  let busy = false, last = '';
  relay = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const url = await sender.evaluate(() => { const c = document.querySelector('canvas'); return c && !c.hidden && c.width > 300 ? c.toDataURL() : ''; });
      if (url && url !== last) { last = url; await receiver.evaluate((u) => window.look(u), url); }
    } catch { /* a page is moving to another screen */ }
    busy = false;
  }, 15);
  for (const f of [testFile(), file(whales)]) {
    await tap(sender, 'Receive a pack');
    await sender.getByLabel('Or open a pack file').setInputFiles(f);
    await sender.locator('li strong').first().waitFor();
  }
  const share = async (title) => { await sender.locator('li', { hasText: title }).getByRole('button', { name: /^Share/ }).click(); };
  const show = () => tap(sender, /^Start/), leave = () => tap(sender, '← Packs');
  const open = () => tap(receiver, 'Open the camera'), arrived = () => until(async () => (await main(receiver)).includes('Arrived whole and saved.'));

  await tap(receiver, 'Receive a pack');
  await open();
  await share('10 KB transfer test');
  await sender.getByLabel(/slow/i).check();
  await show();
  check(await until(async () => await pieces(receiver) >= 5), `the first pieces arrive: ${await pieces(receiver)}`);
  await sender.getByLabel('Normal').check();
  const said = until(async () => (await main(receiver)).includes(AGAIN));
  check(await arrived(), `the sender changes the speed in the middle, and the pack still arrives: ${await main(receiver)}`);
  check(await said, 'the other phone says that it started again');
  const row = /\d{4}-\d\d-\d\d,SENDER\S*/.exec(await main(receiver))?.[0].split(',') ?? [], columns = readFileSync('docs/transfer-tests.csv', 'utf8').split('\n')[0].split(',');
  const under = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
  check(row.length === columns.length && under.speed === 'SPEED' && under.success === 'yes' && Number(under.seconds) > 0, `the test pack shows the row for our own phone tests, one part for each column of the results file: ${row}`);
  await leave();

  await tap(receiver, /another/i);
  await share('10 KB transfer test');
  await show();
  await until(async () => await pieces(receiver) >= 6);
  await leave();
  await receiver.waitForTimeout(300);
  const before = await pieces(receiver);
  await share('10 KB transfer test');
  await show();
  let lowest = before;
  const done = await until(async () => { const t = await main(receiver); if (t.includes('Arrived whole')) return true; lowest = Math.min(lowest, await pieces(receiver) || lowest); return false; });
  check(done && before >= 6 && lowest === before, `the sender leaves and comes back, and it goes on from piece ${before}: ${done ? 'arrived' : await main(receiver)}, never below ${lowest}`);
  await leave();

  await tap(receiver, /another/i);
  await share('Whale facts');
  await show();
  await arrived();
  const shown = await main(receiver);
  check(shown.includes('Whale facts') && shown.includes(AI), `a pack that just arrived says who wrote it: ${shown}`);
  check(!/csv|docs\/|SENDER/i.test(shown), 'a student does not see the row for our phone tests');
  await tap(receiver, "Open this pack").catch(() => {});
  check(await receiver.getByText('Whales breathe air.').waitFor({ timeout: 4000 }).then(() => true, () => false), 'one tap opens the pack that just arrived');
  check(!errors.length, `no page errors ${errors.join('; ')}`);
} finally { clearInterval(relay); await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
