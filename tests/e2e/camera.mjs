// Simulated phone-to-phone test. Needs ffmpeg and a Playwright Chromium.
// Records the sender's codes, tilts, blurs and adds noise, then plays that to
// the receiver as its camera while offline. It does NOT replace two real phones.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
try {
  a = await chromium.launch(exe);
  const ctx = await a.newContext(phone), s = await ctx.newPage();
  const errors = []; s.on('pageerror', (e) => errors.push(e.message));
  await s.goto(url);
  await s.getByText('Works offline').waitFor();
  const test = s.locator('li', { hasText: 'Adding by making ten' });
  await test.waitFor();
  await test.locator('.open').click(); await s.getByRole('button', { name: 'Try quiz preview' }).waitFor(); await s.getByRole('button', { name: '← Packs' }).click();
  s.once('dialog', (d) => d.accept()); await test.getByRole('button', { name: /^Delete/ }).click(); await s.getByRole('button', { name: 'Add the test pack' }).waitFor();
  await s.reload(); await s.getByRole('button', { name: 'Add the test pack' }).click(); await test.waitFor();
  check(await test.count() === 1, 'the test pack is on the list, opens with its quiz, stays deleted, and can be added again');
  await ctx.setOffline(true);
  await server.close(); // no network at all: the server is really gone
  await s.reload();
  const receive = s.getByRole('button', { name: 'Receive a pack' });
  check(await receive.waitFor({ timeout: 5000 }).then(() => true, () => false), 'opens with the server gone');
  await receive.click();
  await s.getByLabel('Or open a pack file').setInputFiles(testFile());
  const passOn = s.locator('li', { hasText: '10 KB transfer test' }).getByRole('button', { name: 'Pass on' });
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
  const shots = await s.evaluate(() => new Promise((done) => {
    const c = document.querySelector('canvas'), seen = []; let last = '';
    const t = setInterval(() => {
      const d = c.toDataURL('image/png'); if (d !== last) { seen.push(d); last = d; }
      if (seen.length >= 60) { clearInterval(t); done(seen); }
    }, 30);
  }));
  shots.forEach((d, i) => writeFileSync(`${tmp}/f${String(i).padStart(3, '0')}.png`, Buffer.from(d.split(',')[1], 'base64')));
  check(errors.length === 0, `no page errors ${errors.join('; ')}`);

  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '8', '-i', `${tmp}/f%03d.png`, '-vf',
    'scale=560:560,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x808080,rotate=0.07:fillcolor=0x808080,gblur=sigma=0.8,noise=alls=12:allf=t,fps=24',
    '-c:v', 'mjpeg', '-q:v', '5', '-pix_fmt', 'yuvj420p', `${tmp}/cam.mjpeg`]);

  const again = await preview({ preview: { port: 4173, strictPort: true } });
  b = await chromium.launch({ ...exe, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${process.cwd()}/${tmp}/cam.mjpeg`] });
  const ctx2 = await b.newContext({ ...phone, permissions: ['camera'] }), r = await ctx2.newPage();
  await r.goto(url); await r.getByText('Works offline').waitFor();
  await ctx2.setOffline(true); await again.close(); await r.reload();
  await r.getByRole('button', { name: 'Receive a pack' }).click();
  await r.getByRole('button', { name: 'Open the camera' }).click();
  await r.waitForTimeout(1500); await r.screenshot({ path: `${tmp}/receiving.png` });
  await r.getByText('Checked and saved.').waitFor({ timeout: 60_000 }).catch(() => {});
  const got = await r.getByText('Checked and saved.').textContent({ timeout: 500 }).catch(() => null);
  await r.screenshot({ path: `${tmp}/received.png` });
  check(!!got, `pack crossed by simulated camera, offline: ${got ?? await r.locator('main').innerText()}`);
  const small = await r.evaluate(() => { document.documentElement.style.width = '320px'; return true; });
  await r.setViewportSize({ width: 320, height: 640 });
  check(small && await r.evaluate(() => document.documentElement.scrollWidth <= 320), 'fits a 320 px screen');
} finally { await a?.close(); await b?.close(); }
process.exit(process.exitCode ?? 0);
