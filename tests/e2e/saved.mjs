// Tests the list of saved packs in a real browser: favorites, their order, nicknames and deleting. Run: node tests/e2e/saved.mjs
// Everything that works by dragging must also work with the keyboard and with a tap. A nickname never leaves the phone.
// Needs a Playwright Chromium, or set CHROME_PATH to use an installed Chrome.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { noTestPack } from './no-test-pack.mjs';
import { press } from './taps.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}, SITE = 'http://localhost:5188/';
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const server = await createServer({ server: { port: 5188, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(exe);

// A fresh phone with these packs on it, besides the starter pack.
async function phone(titles = [], options = {}) {
  const page = await (await noTestPack(await browser.newContext({ viewport: { width: 320, height: 900 }, ...options }))).newPage();
  page.setDefaultTimeout(5000);
  page.on('dialog', (d) => void d.accept());
  page.on('pageerror', (e) => check(false, `a page error: ${e.message}`));
  await page.goto(SITE);
  await page.locator('main li').first().waitFor();
  for (const title of titles) await receive(page, title);
  await page.reload();
  await page.locator('main li').nth(titles.length).waitFor();
  return page;
}
const id = (title) => title.toLowerCase().replaceAll(/[^a-z]+/g, '-');
const receive = (page, title, change = {}) => page.evaluate(async ([title, id, change]) => {
  const { savePack } = await import('/src/engine.ts'), { encodePack } = await import('/src/packs/pack.ts');
  await savePack(encodePack({
    formatVersion: 2, id, title, language: 'en', subject: 'Test', level: 'Any level', edition: 1,
    lesson: [{ heading: 'One', body: 'Words.' }], sources: ['Made for this test'],
    questions: [{ prompt: 'Which?', choices: ['Right', 'Wrong'], answer: 0, explanation: 'So.', reviewed: false }], ...change,
  }), 'camera');
}, [title, id(title), change]);
const b = (page, name) => page.getByRole('button', { name, exact: true });
const names = (page) => page.locator('main li .open').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label').replace('Open ', '')));
const favorites = async (page) => (await page.locator('li[data-favorite] .open').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label').replace('Open ', '')))).join();
const focus = (page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
const rename = async (page, title, name) => { await b(page, `Rename ${title}`).click(); await page.getByLabel('Nickname on this device').fill(name); await b(page, 'Save').click(); };

try {
  let page = await phone(['Ants', 'Bees', 'Cats']);
  await b(page, 'Favorite Ants').focus(); await page.keyboard.press('Enter');
  check(await focus(page) === 'Favorite Ants' && await b(page, 'Favorite Ants').getAttribute('aria-pressed') === 'true', `a pack made a favorite keeps the focus: ${await focus(page)}`);
  await b(page, 'Favorite Bees').click(); await b(page, 'Favorite Cats').click();
  check(await favorites(page) === 'Ants,Bees,Cats', `favorites are listed in the order they were chosen: ${await favorites(page)}`);

  await b(page, 'Move Cats one place earlier').focus(); await page.keyboard.press('ArrowUp');
  let r = [await favorites(page), await focus(page), await page.locator('.said').textContent()];
  check(same(r, ['Ants,Cats,Bees', 'Move Cats one place earlier', 'Moved to place 2 of 3.']), `the keyboard moves a favorite, keeps the focus, and says where it went: ${JSON.stringify(r)}`);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  check(await favorites(page) === 'Ants,Bees,Cats', 'the arrow keys stop at the end of the list');
  await b(page, 'Move Ants to the end').click();
  check(await favorites(page) === 'Bees,Cats,Ants', `a tap moves a favorite too: ${await favorites(page)}`);

  const drag = async (from, to) => {
    const at = async (name) => { const x = await page.locator('li', { has: b(page, `Open ${name}`) }).locator('.grip').boundingBox(); return [x.x + x.width / 2, x.y + x.height / 2]; };
    const [x, y] = await at(from), [x2, y2] = await at(to);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, (y + y2) / 2, { steps: 4 }); await page.mouse.move(x2, y2, { steps: 4 });
    await page.mouse.up();
  };
  await page.setViewportSize({ width: 320, height: 1600 });
  await drag('Ants', 'Bees');
  check(await favorites(page) === 'Ants,Bees,Cats', `dragging moves it once, not twice: ${await favorites(page)}`);
  await page.reload(); await page.locator('li[data-favorite]').first().waitFor();
  check(await favorites(page) === 'Ants,Bees,Cats', 'the order is still there after closing the app');

  // Nicknames
  await rename(page, 'Bees', 'Biology homework');
  check(await focus(page) === 'Rename Biology homework', `renaming gives the focus back: ${await focus(page)}`);
  const described = await b(page, 'Open Biology homework').evaluate((x) => x.getAttribute('aria-describedby').split(' ').map((i) => document.getElementById(i).textContent).join(' '));
  check(/^Bees .*Written with AI/.test(described), `a screen reader still hears the real title and who wrote it: ${described}`);
  await rename(page, 'Cats', '   '); await rename(page, 'Cats', '\u200b\u2060');
  check((await names(page)).includes('Cats'), 'a nickname with nothing to see is no nickname');

  await b(page, 'Share Biology homework').click();
  check(await page.getByText('Bees', { exact: true }).isVisible() && !await page.getByText('Biology homework').count(), 'the Share screen shows the title the friend will see');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Send as a file' }).click()]);
  const sent = await page.evaluate(async (bytes) => JSON.stringify((await import('/src/packs/pack.ts')).decodePack(new Uint8Array(bytes))), [...readFileSync(await file.path())]);
  check(sent.includes('"Bees"') && !/homework/i.test(sent + file.suggestedFilename()), `a nickname is never sent with the pack: ${file.suggestedFilename()}`);
  await page.getByRole('button', { name: 'Packs' }).click();

  const again = async (...pack) => { await receive(page, ...pack); await page.reload(); await page.locator('li[data-favorite]').first().waitFor(); };
  await again('Bees');
  check(await favorites(page) === 'Ants,Biology homework,Cats', `the same pack received again keeps its nickname and its place: ${await favorites(page)}`);
  await again('Bees', { edition: 2 });
  r = [await favorites(page), (await names(page)).filter((n) => n === 'Bees').length];
  check(same(r, ['Ants,Biology homework,Cats', 1]), `a newer edition is listed beside it, with its own title: ${JSON.stringify(r)}`);
  // Only the older of the two says so, and only if the newer one is from our own library. Anyone can write a higher edition on a pack.
  const old = page.locator('main li').filter({ has: page.getByText('Older version', { exact: true }) });
  const [before, print] = [await old.count(), await page.evaluate(async () => (await (await import('/src/engine.ts')).listPacks()).find((p) => p.title === 'Bees' && p.edition === 2).sha256)];
  await page.route('**/packs/index.json', async (r) => { const list = await (await r.fetch()).json(); await r.fulfill({ json: [...list, { ...list[0], id: 'bees', title: 'Bees', edition: 2, sha256: print }] }); });
  await page.reload(); await old.first().waitFor().catch(() => {});
  r = [before, await old.locator('.open').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))];
  check(same(r, [0, ['Open Biology homework']]), `only the older one says “Older version”, once our library has the newer one: ${JSON.stringify(r)}`);
  await b(page, 'Delete Biology homework').click(); await b(page, 'Open Biology homework').waitFor({ state: 'detached' });
  check(await focus(page) === 'MAIN' && await favorites(page) === 'Ants,Cats', `after deleting, the focus is not lost: ${await focus(page)}`);
  await again('Bees');
  check(await favorites(page) === 'Ants,Cats' && (await names(page)).filter((n) => n === 'Bees').length === 2, 'a deleted pack that comes back starts fresh');

  // Two windows
  const other = await page.context().newPage(); await other.goto(SITE); await b(other, 'Favorite Ants').waitFor();
  await rename(page, 'Ants', 'From window one'); await b(other, 'Favorite Cats').click();
  await page.reload(); await page.locator('li[data-favorite]').first().waitFor();
  check(await favorites(page) === 'From window one', `two windows do not undo each other: ${await favorites(page)}`);
  await page.context().close();

  // A pack this window does not know yet, made a favorite in the other one
  page = await phone(['Ants']);
  const later = await page.context().newPage(); await later.goto(SITE); await b(later, 'Favorite Ants').waitFor();
  await receive(later, 'Bees'); await later.reload(); await b(later, 'Favorite Bees').click();
  await b(page, 'Favorite Ants').click(); await page.reload(); await page.locator('li[data-favorite]').first().waitFor();
  check(await favorites(page) === 'Bees,Ants', `a favorite from another window is kept, even for a pack this window has not seen: ${await favorites(page)}`);
  await page.context().close();

  // A double tap
  page = await phone(['Ants', 'Bees', 'Cats', 'Dogs'], { hasTouch: true });
  await page.setViewportSize({ width: 320, height: 640 });
  const others = [];
  for (const name of ['Dogs', 'Cats', 'Bees', 'Ants']) for (const y of [80, 300]) {
    const star = b(page, `Favorite ${name}`); await star.evaluate((e, y) => scrollBy(0, e.getBoundingClientRect().top - y), y); const r = await star.boundingBox();
    for (const wait of [150, 500]) { await page.touchscreen.tap(r.x + 20, r.y + 20); await page.waitForTimeout(wait); }
    if (await favorites(page) !== name) others.push(`${name}: ${await favorites(page) || 'none'}`);
    await page.evaluate(() => localStorage.removeItem('studypack.device.preferences.v1')); await page.reload(); await b(page, 'Favorite Ants').waitFor();
  }
  check(!others.length, `a double tap on a star makes only that pack a favorite: ${others.join('; ')}`);
  await page.context().close();

  // An Arabic subject inside an English line
  page = await phone();
  await page.setViewportSize({ width: 900, height: 900 });
  await receive(page, 'Mixed', { subject: 'رياضيات', level: 'الصف التاسع' }); await page.reload(); await b(page, 'Open Mixed').waitFor();
  const pieces = await b(page, 'Open Mixed').evaluate((x) => {
    const walk = document.createTreeWalker(x, NodeFilter.SHOW_TEXT); let whole = ''; const nodes = [];
    while (walk.nextNode()) { nodes.push([walk.currentNode, whole.length]); whole += walk.currentNode.data; }
    const at = whole.indexOf('1 question'), point = (i) => { const [n, start] = nodes.findLast(([, s]) => s <= i); return [n, i - start]; };
    const one = (i) => { const range = document.createRange(), [n, o] = point(i); range.setStart(n, o); range.setEnd(n, o + 1); return range.getBoundingClientRect(); };
    return Math.round(one(at + 2).left - one(at).right);
  });
  check(pieces >= 0 && pieces < 12, `a number stays beside its word when the subject is Arabic: ${pieces} px apart`);
  await page.context().close();

  // A missed question
  page = await phone(['Ants']);
  await b(page, 'Start quiz: Ants').click(); await press(page, page.locator('.choice').nth(1)); await page.locator('.feedback').waitFor();
  await page.clock.setFixedTime(Date.now() + 25 * 3600 * 1000); await page.reload();
  check(await b(page, 'Try 1 question again: Ants').waitFor().then(() => true, () => false), 'a missed question can be tried again from the list');
  await page.context().close();

  // The starter pack follows the language until the student makes it theirs
  page = await phone();
  const starter = (await names(page))[0];
  await b(page, `Favorite ${starter}`).click(); await page.waitForTimeout(300);
  await page.evaluate(async () => (await import('/src/engine.ts')).setLanguage('es')); await page.reload();
  check(await page.locator('li[data-favorite]').waitFor().then(() => true, () => false), 'a favorite starter pack is still a favorite after the language changes');
  await page.context().close();

  // Nothing overlaps, in any language or direction
  for (const [name, locale, rtl] of [['English', 'en'], ['Spanish', 'es'], ['Hindi', 'hi'], ['right to left', 'en', true]]) {
    page = await phone(['Ants', 'Donaudampfschifffahrtsgesellschaft'], { locale });
    if (rtl) await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
    for (const n of [0, 1, 2]) await page.locator('.star[aria-pressed=false]').first().click();
    r = await page.evaluate(() => {
      const bad = [], box = (e) => e.getBoundingClientRect(), text = (e) => { const x = document.createRange(); x.selectNodeContents(e); return x.getBoundingClientRect(); };
      if (document.documentElement.scrollWidth > innerWidth) bad.push('too wide');
      for (const li of document.querySelectorAll('.home li')) {
        const title = text(li.querySelector('strong'));
        for (const x of li.querySelectorAll('button')) {
          const t = box(x), l = box(li);
          if (t.left < l.left - 1 || t.right > l.right + 1) bad.push(`${x.className || x.textContent} leaves the card`);
          if (x.closest('.pack-tools') && t.left < title.right - 1 && t.right > title.left + 1 && t.top < title.bottom - 1 && t.bottom > title.top + 1) bad.push(`${x.className} covers the title`);
          if (t.width < 44 || t.height < 44) bad.push(`${x.className || x.textContent} is only ${Math.round(t.width)} by ${Math.round(t.height)}`);
        }
      }
      return [...new Set(bad)];
    });
    check(!r.length, `at 320 px nothing overlaps or is too small to tap in ${name}: ${r.join('; ')}`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/saved-${name.replaceAll(' ', '-')}.png`, fullPage: true });
    await page.context().close();
  }
} finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
