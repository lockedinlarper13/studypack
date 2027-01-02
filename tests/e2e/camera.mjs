// Simulated phone-to-phone test. Needs ffmpeg and a Playwright Chromium.
// Records the sender's codes, tilts, blurs and adds noise, then plays that to
// the receiver as its camera while offline. It does NOT replace two real phones.
// The 10 KB test pack crosses, and so do two real lessons.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { testFile } from './test-file.mjs';

const tmp = '.tmp'; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
const server = await preview({ preview: { port: 4173, strictPort: true } });
const url = 'http://localhost:4173/';
// Set CHROME_PATH to use an installed Chrome instead of Playwright's own.
const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const phone = { viewport: { width: 390, height: 844 } };
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
let a, b;

// The real lessons, exactly as the website gives them out.
const lesson = (id) => { const bytes = readFileSync(`dist/packs/${id}.studypack`); return { id, bytes, ...JSON.parse(gunzipSync(bytes)) }; };
const LESSONS = [lesson('electric-circuits'), lesson('electric-circuits-hi')];
// What a phone has really saved for a pack.
const savedBytes = async (page, id) => Buffer.from(await page.evaluate((id) => new Promise((done, fail) => {
  const open = indexedDB.open('studypack'); open.onerror = () => fail(open.error);
  open.onsuccess = () => { const row = open.result.transaction('packs').objectStore('packs').get(id); row.onsuccess = () => { open.result.close(); done([...(row.result?.bytes ?? [])]); }; };
}), id));

// Films the codes on phone 1, one picture for each code, and makes them look like a camera's view of them.
async function film(page, name) {
  const shots = await page.evaluate(() => new Promise((done) => {
    const c = document.querySelector('canvas'), seen = []; let last = '';
    const t = setInterval(() => {
      const d = c.toDataURL('image/png'); if (d !== last) { seen.push(d); last = d; }
      if (seen.length >= 60) { clearInterval(t); done(seen); }
    }, 30);
  }));
  shots.forEach((d, i) => writeFileSync(`${tmp}/${name}${String(i).padStart(3, '0')}.png`, Buffer.from(d.split(',')[1], 'base64')));
  // 8 pictures a second is the app's normal speed.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '8', '-i', `${tmp}/${name}%03d.png`, '-vf',
    'scale=560:560,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x808080,rotate=0.07:fillcolor=0x808080,gblur=sigma=0.8,noise=alls=12:allf=t,fps=24',
    '-c:v', 'mjpeg', '-q:v', '5', '-pix_fmt', 'yuvj420p', `${tmp}/${name}.mjpeg`]);
}
// A new phone 2 that sees that film as its camera, with no internet and no server. Gives what it says at the end.
async function receive(name) {
  const again = await preview({ preview: { port: 4173, strictPort: true } });
  b = await chromium.launch({ ...exe, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${process.cwd()}/${tmp}/${name}.mjpeg`] });
  const context = await b.newContext({ ...phone, permissions: ['camera'] }), page = await context.newPage();
  await page.goto(url); await page.getByText('Works offline').waitFor();
  await context.setOffline(true); await again.close(); await page.reload();
  await page.getByRole('button', { name: 'Receive a pack' }).click();
  await page.getByRole('button', { name: 'Open the camera' }).click();
  await page.waitForTimeout(1500); await page.screenshot({ path: `${tmp}/${name}-receiving.png` });
  await page.getByText('Arrived whole and saved.').waitFor({ timeout: 60_000 }).catch(() => {});
  const got = await page.getByText('Arrived whole and saved.').textContent({ timeout: 500 }).catch(() => null);
  await page.screenshot({ path: `${tmp}/${name}-received.png` });
  return { page, got, said: got ?? await page.locator('main').innerText() };
}
try {
  a = await chromium.launch(exe);
  const ctx = await a.newContext(phone), s = await ctx.newPage();
  const errors = []; s.on('pageerror', (e) => errors.push(e.message));
  await s.goto(url);
  await s.getByText('Works offline').waitFor();
  const test = s.locator('li', { hasText: 'Adding by making ten' });
  await test.waitFor();
  await s.getByRole('button', { name: 'Start a quiz' }).click();
  check(await s.locator('main').getByText('Working with percentages').waitFor({ timeout: 5000 }).then(() => true, () => false), '"Start a quiz" opens the starter pack, not the test pack');
  await s.getByRole('button', { name: '← Packs' }).click();
  check(/Working with percentages/.test(await s.locator('main li').first().innerText()) && await s.locator('main li').count() === 2, 'the test pack sits under the starter pack');
  await test.locator('.open').click(); await s.getByRole('button', { name: 'Start quiz' }).waitFor(); await s.getByRole('button', { name: '← Packs' }).click();
  s.once('dialog', (d) => d.accept()); await test.getByRole('button', { name: /^Delete/ }).click(); await s.getByRole('button', { name: 'Add the test pack' }).waitFor();
  await s.reload(); await s.getByRole('button', { name: 'Add the test pack' }).click(); await test.waitFor();
  check(await test.count() === 1, 'the test pack is on the list, opens with its quiz, stays deleted, and can be added again');
  // While there is internet, phone 1 downloads a real lesson from the library.
  await s.getByRole('button', { name: 'Pack library' }).click();
  await s.getByRole('button', { name: new RegExp(`^Download .*: ${LESSONS[0].title}$`) }).click();
  await s.locator('li', { hasText: LESSONS[0].title }).getByRole('button', { name: 'Share' }).waitFor();
  await ctx.setOffline(true);
  await server.close(); // no network at all: the server is really gone
  await s.reload();
  const receiveButton = s.getByRole('button', { name: 'Receive a pack' });
  check(await receiveButton.waitFor({ timeout: 5000 }).then(() => true, () => false), 'opens with the server gone');
  await receiveButton.click();
  await s.getByLabel('Or open a pack file').setInputFiles(testFile());
  const passOn = s.locator('li', { hasText: '10 KB transfer test' }).getByRole('button', { name: 'Share' });
  await passOn.waitFor(); // listed only once it is saved
  await s.reload();
  await passOn.waitFor();
  check(true, 'a pack opened from a file is saved and survives a reload');
  await s.screenshot({ path: `${tmp}/home.png` });
  await passOn.click();
  await s.screenshot({ path: `${tmp}/send-warning.png` });
  await s.getByRole('button', { name: 'Start showing the code' }).click();
  await s.waitForTimeout(300);
  await s.screenshot({ path: `${tmp}/sending.png` });
  await film(s, 'test');
  check(errors.length === 0, `no page errors ${errors.join('; ')}`);

  // Phone 1 shows each real lesson at the normal speed. The Hindi one reached it as a file.
  await s.getByRole('button', { name: '← Packs' }).click(); await receiveButton.click();
  await s.getByLabel('Or open a pack file').setInputFiles({ name: 'circuits.studypack', mimeType: 'application/gzip', buffer: LESSONS[1].bytes });
  for (const { id, title } of LESSONS) {
    await s.locator('li', { hasText: title }).getByRole('button', { name: 'Share' }).click();
    check(await s.getByLabel('Normal').isChecked(), `${title}: phone 1 shows it at the normal speed`);
    await s.getByRole('button', { name: 'Start showing the code' }).click(); await s.waitForTimeout(300);
    await film(s, id);
    await s.getByRole('button', { name: '← Packs' }).click();
  }

  const { page: r, got, said } = await receive('test');
  check(!!got, `pack crossed by simulated camera, offline: ${said}`);
  const small = await r.evaluate(() => { document.documentElement.style.width = '320px'; return true; });
  await r.setViewportSize({ width: 320, height: 640 });
  check(small && await r.evaluate(() => document.documentElement.scrollWidth <= 320), 'fits a 320 px screen');
  await b.close();

  for (const { id, title, bytes, lesson: sections, questions } of LESSONS) {
    const { page, got, said } = await receive(id);
    check(!!got, `${title}: a real lesson crossed by simulated camera, not a real phone, with no internet: ${said}`);
    const one = await savedBytes(s, id), two = await savedBytes(page, id);
    check(two.length > 0 && two.equals(one) && two.equals(bytes), `${title}: both phones have the very same ${two.length} bytes as the website`);
    await page.getByRole('button', { name: 'Open this pack' }).click();
    const read = await page.locator('article').innerText({ timeout: 5000 }).catch(() => 'nothing');
    check([title, ...sections.map((x) => x.heading)].every((x) => read.includes(x)), `${title}: phone 2 opens it, with all ${sections.length} parts of the lesson`);
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await page.locator('.choice').first().waitFor({ timeout: 5000 }).catch(() => {}); const asked = await page.locator('main').innerText();
    check(questions.some((q) => asked.includes(q.prompt)), `${title}: and its quiz asks a question from the lesson`);
    await b.close();
  }
} finally { await a?.close(); await b?.close(); }
process.exit(process.exitCode ?? 0);
