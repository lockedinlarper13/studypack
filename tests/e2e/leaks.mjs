// Walks through the real app in two made-up languages: one with very long words, and one written right to left.
// None of their letters are English, and neither are those in the packs. So any English letter on a screen is a leak,
// and it does not matter whether the words came from a screen, a date, an error or the browser.
// First it goes straight to five places that are many steps away, and fails if it cannot get there (STRAIGHT, below).
// Then it presses every button it can find, until it has seen enough screens (MOST, below). That part needs no changes when
// a screen does. At the same time messages.mjs shows what the walk does not meet: errors, waiting, and the camera.
// Every screen has to fit in 320 px, at the usual text size and at twice that, in this computer's letters and in wide ones.
// And every phrase in src/text has to be on some screen, or on a short list with the reason. It cannot measure the
// browser's own question boxes (confirm).
import { chromium } from 'playwright';
import { calm, inspect, madeUpSite, marksIn, PHRASES, press, WAITING, zip } from './made-up.mjs';
import { letters } from './letters.mjs';
import { messages, NEVER } from './messages.mjs';
import { textSize } from './text-size.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const PORT = Number(process.env.PORT ?? 5183);
const MOST = Number(process.env.SCREENS ?? 70); // different screens to look at in each language
const SLOWER = Number(process.env.SLOWER ?? 1); // SLOWER=6 slows the browser down 6 times, like a slow computer
const NOW = new Date('2027-01-05T10:00:00'), TYPED = 'საკითხი'; // the day in the walk, and what it writes in every box

const server = await madeUpSite(PORT);
const browser = await chromium.launch(exe);

// First, make sure it finds what it should, and nothing else.
{
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  const on = async (lang, dir, body) => { await page.setContent(`<!doctype html><html lang="${lang}" dir="${dir}"><head><title>Study Pack</title></head><body>${body}</body></html>`); return (await inspect(page, undefined, [], [''])).found; };
  const clean = await on('ar', 'rtl', '<h1>ابت ٣</h1><p lang="ka">ზებრა</p><p>ابت: \u2068http://localhost:5190/\u2069</p><button aria-label="ابت ზებრა">ابت</button><button lang="es">Español</button><p hidden>Hidden</p>');
  check(!clean.length, `the check is happy with a clean page: ${JSON.stringify(clean)}`);
  const named = await on('es', 'ltr', '<button lang="es">Español</button><p>ñõţ îñ georgiano.</p><p>ñõţ in georgiano</p><button>Italiano</button>');
  check(named.length === 2 && named[0].includes(' in ') && named[1].includes('Italiano'), `the name of a language is not a leak, but the words around it are: ${JSON.stringify(named)}`);
  const dirty = await on('ar', 'rtl', '<h1>My packs</h1><p>ابت 3</p><p>ზებრა</p><button aria-label="Delete">ابت</button><p lang="ka">ზებრა Next</p><select><option>All</option></select><input type="submit" value="Go"><input type="file"><style>i::after { content: "New" }</style><i>ابت</i><b lang="fr">Next</b><svg><title>Tiger</title></svg>');
  const leaked = dirty.filter((f) => !f.includes(' the text size')); // the browser's own file button gets very wide
  check(leaked.length === 11, `and finds each kind of leak: ${JSON.stringify(leaked)}`);
  // One of each thing that does not fit, at the usual size and then only at twice the text size.
  const why = async (body) => [...new Set((await on('es', 'ltr', `<style>button, input, select { font: inherit }</style>${body}`)).map((f) => f.split(': ')[0].replace(/ "[^"]*"| into \d+ lines/, '')))].sort().join(', '), w = 'ñõţ';
  // The sizes below count in the letters of this computer: how wide `w` is, and how high a line is. So they are right in any font.
  await on('es', 'ltr', `<span>${w}</span>`);
  const [wide, high] = await page.evaluate(() => { const { width, height } = document.querySelector('span').getBoundingClientRect(); return [width, height]; });
  const misfits = {
    'too wide for the screen': (n) => `<p style="width:${n * 200}px; min-width:${n * 10}rem">${w}</p>`,
    'cut off': (n) => `<p style="overflow:hidden; white-space:nowrap; width:${wide * (n === 2 ? 3 : 8)}px">${w.repeat(5)}</p>`,
    'sticks out of its box': (n) => `<button style="height:${n === 2 ? 20 : 76}px; line-height:1.25">${w}<br>${w}<br>${w}</button>`,
    'on top of': (n) => `<p style="height:${high * (n === 2 ? 0.25 : 0.7)}px; margin:0">${w}</p><p style="margin:0">${w}</p>`,
    'squeezed': (n) => `<p style="width:${wide * (n === 2 ? 0.6 : 1.5)}px; overflow-wrap:anywhere">${w.repeat(3)}</p>`,
    'a word in pieces': (n) => `<header style="width:${wide * (n === 2 ? 1.5 : 3)}px; overflow-wrap:anywhere">${w.repeat(2)}</header>`,
    'covers a third of the screen': (n) => `<div style="position:sticky; top:0; height:${n === 2 ? 300 : 0}px; min-height:9rem">${w}</div>`,
    'cut off in a box': (n) => `<input style="width:${wide * (n === 2 ? 4 : 6) + (n === 2 ? 0 : 40)}px" placeholder="${w.repeat(6)}"><select><option>${w}</option></select>`,
  };
  for (const [name, body] of Object.entries(misfits)) {
    const [now, later] = [await why(body(2)), await why(body(1))];
    check(now.split(', ').includes(name) && later.split(', ').every((l) => l.startsWith(`${name} at `)) && later.endsWith('twice the text size'), `it sees words that are "${name}", also if only at twice the text size (${now} | ${later})`);
  }
  const asSet = await why(`<style>@media (max-width: 11em) { p { width: 500px } }</style><p>${w}</p>`);
  check(asSet === 'too wide for the screen at twice the text size', `a style for large text (a media query in em) counts too, as when a student sets it (${asSet})`);
  // The wide letters must really be wide, or that half of the check finds nothing. On GitHub, in DejaVu Sans grown by 8%, these are 16.1 and 14.7 times as wide as they are high.
  await letters(page, 'wide');
  const widths = await page.evaluate(() => { const pen = document.createElement('canvas').getContext('2d'); pen.font = '700 100px wide'; return ['ĺăñğũăğéĺăñğ šţũďéñţšţũď', 'طضذصفغ ابتثجح سشصضط'].map((words) => Math.round(pen.measureText(words).width) / 100); });
  check(widths[0] >= 16 && widths[1] >= 14.6, `the wide letters are wider than those on GitHub: ${widths}`);
  await page.close();
}

// ---- Walking through the app ----

// Places so far away that the walk could miss them without anybody noticing. How to know each one, and how to get there.
// The second answer is the right one in every question here. The first try is wrong, so that question comes back.
const go = (at) => ['go', at], WRITE = ['write'], reply = (n, ...then) => [go(`.choice >> nth=${n}`), ...then, go('.feedback + .main')], OPEN = go('button.open');
const [SURE, NOT_SURE] = [0, 1].map((n) => go(`.sure button >> nth=${n}`));
const STRAIGHT = {
  'a marked answer in the quiz': { is: '.feedback[role=status]', steps: [OPEN, go('article ~ .main'), ...reply(0), ...reply(1), ...reply(1), ...reply(1)] },
  'the last screen of the game': { is: '.result .total', steps: [OPEN, go('article ~ .pair button >> nth=1'), go('.start .main'), ...reply(0, NOT_SURE), ...reply(1, SURE), ...reply(1, SURE), ...reply(1, SURE)] },
  'a chosen class, with its packs': { is: 'section:has(> .chosen + label option:checked:not([value=""])) li', steps: [go('.home nav button'), go('nav button.wide'), ['pick', 0, 'list-0'], ['pick', 1, 'one']] },
  'an answer from memory, to mark yourself': { is: '.marks button', steps: [OPEN, go('article ~ .pair button'), WRITE, go('.write .main'), go('.marks button >> nth=2'), go('.write .pair button >> nth=1'), ...reply(0), go('.write .pair button >> nth=1'), ...reply(1)] },
  'the data meter': { is: 'dl:not(.compare) dt', steps: [go('.home nav button:has(path[stroke-width="3.5"])')] },
  'the list of unfinished packs': { is: 'section:not(.home) > ul .delete', steps: [go('.on-device button'), go('main .main'), go('.finish .main'), WRITE, go('.finish .main'), go('main button')] },
};
const FAR = 15; // steps from the first screen before the walk goes back to a nearer one

const twin = zip('zebra', 'სხვა ზებრა'); // a different pack with the same id, and an older edition
const file = (name, bytes) => ({ name, mimeType: 'application/gzip', buffer: Buffer.from(bytes) });
const waiting = new Set(); // the places on the WAITING list that were seen, in either language
async function explore(locale, name) {
  const context = await browser.newContext({ locale, viewport: { width: 320, height: 640 }, serviceWorkers: 'block' }), page = await context.newPage(), began = Date.now();
  page.setDefaultTimeout(8000); // GitHub's computers are slow, and a false alarm there would stop us from publishing
  await page.addInitScript(() => { try { localStorage.removeItem('language'); } catch { /* not on a page yet */ } }); // a choice must not last into the next path
  if (SLOWER > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
  await page.clock.install({ time: NOW }); // so that the walk does not have to wait until new buttons can be pressed
  const leaks = new Map(), screens = new Map(), reached = new Set(), seen = new Set(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let way = []; // the steps from the first screen to this one
  const note = (found, waits = [], where = way.map((s) => s.join(' ')).join(' → ') || 'the first screen') => { for (const f of found) if (!leaks.has(f)) leaks.set(f, where); for (const place of waits) waiting.add(place); };
  page.on('dialog', async (d) => {
    const own = d.message();
    for (const phrase of marksIn(own)) seen.add(phrase);
    if (/[A-Za-z]/.test(own)) note([`English in a question box: ${own.slice(0, 90)}`]);
    await d.dismiss();
  });
  // Only what a student could press now: not what is switched off, and nothing behind an open window. And no other
  // language, because that would only show the real words of the app.
  const can = (...what) => page.locator(`:is(body:not(:has(dialog[open])), dialog[open]) :is(${what}):not(:disabled, [aria-disabled=true]):visible`);
  const buttons = can(`button:not(.languages :not([lang=${locale.slice(0, 2)}]))`, 'a', 'summary', 'input[type=radio]', 'input[type=checkbox]');
  const boxes = can('input:not([type])', 'input[type=text]', 'textarea'), lists = can('select');
  const start = async () => { way = []; await page.goto(`http://localhost:${PORT}/`); await page.locator('main h1, main h2').first().waitFor(); await page.waitForTimeout(10); await calm(page); };
  const act = async (step) => {
    const [kind, at, value] = step;
    way = [...way, step];
    if (kind === 'go') await press(page, at);
    else if (kind === 'pick') await lists.nth(at).selectOption(value);
    else if (kind === 'file' || kind === 'bad file') await page.locator('input[type=file]').first().setInputFiles(kind === 'file' ? file('a.studypack', twin) : file('b.studypack', [1, 2, 3]));
    if (kind.startsWith('write')) for (const box of await boxes.all()) await box.fill(TYPED).catch(() => {});
    if (kind.endsWith('press')) await buttons.nth(at).click({ timeout: 1500, noWaitAfter: true });
    await page.waitForTimeout(10);
    await calm(page);
  };
  // Looks at the screen. It counts as a new one if the app's own words on it are new, whatever the numbers and the pack.
  const see = async () => {
    const { found, shown, waits } = await inspect(page, TYPED, Object.keys(WAITING));
    note(found, waits); for (const phrase of marksIn(shown)) seen.add(phrase);
    for (const [place, { is }] of Object.entries(STRAIGHT)) if (await page.locator(is).count()) reached.add(place);
    const key = await page.evaluate(() => [...new Set(document.body.innerText.replace(/[\ufe00-\ufe07]/g, '').replace(/[\d٠-٩]+/g, '#').replace(/[\u10a0-\u10ff]+( [\u10a0-\u10ff]+)*/g, '~').split('\n'))].sort().join('\n') + Math.min(3, document.querySelectorAll('[aria-pressed=true], :checked').length));
    let screen = screens.get(key);
    if (!screen) {
      const steps = [], writing = await boxes.count();
      for (let i = 0, n = await buttons.count(); i < n; i++) steps.push(['press', i], ...(writing ? [['write and press', i]] : []));
      for (let i = 0, n = await lists.count(); i < n; i++) for (const index of [1, 2]) if (index < await lists.nth(i).locator('option').count()) steps.push(['pick', i, { index }]);
      if (await page.locator('input[type=file]').count()) steps.push(['file'], ['bad file']);
      screens.set(key, screen = { way, steps, tried: 0 });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${locale}-${String(screens.size).padStart(2, '0')}.png`, fullPage: true });
    } else if (way.length < screen.way.length) screen.way = way;
    return screen;
  };

  await start();
  const said = messages({ browser, site: `http://localhost:${PORT}/`, open: server.open, locale, now: NOW, slower: SLOWER, note }); // at the same time, on phones of their own
  said.catch(() => {}); // if the walk stops first, its own error is the one to read
  const root = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, getComputedStyle(document.querySelector('main')).direction]);
  check(root[1] === (name === 'right to left' ? 'rtl' : 'ltr') && root[2] === root[1], `${name}: the page says its language and direction: ${root}`);
  const grows = await textSize(page, 200); await textSize(page, 100);
  check(grows, `${name}: the words get bigger when a student sets bigger text in their browser`);
  await see();

  for (const [place, { steps }] of Object.entries(STRAIGHT)) {
    let stopped = '';
    try { await start(); for (const step of steps) { await act(step); await see(); } } catch (e) { stopped = `. It stopped at step ${way.length}, "${way.at(-1)?.join(' ')}": ${e.message.split('\n')[0]}`; }
    check(reached.has(place) && !stopped, `${name}: it reached ${place}${stopped}`);
  }

  // From here on it wanders: a step not tried yet on this screen, or on the nearest one that has any left.
  await start();
  let here = await see(), left = 1;
  const before = screens.size;
  while (screens.size < MOST) {
    try {
      if (!here?.steps.length || way.length >= FAR) {
        const nearest = [...screens.values()].filter((s) => s.steps.length).sort((a, b) => a.way.length + a.tried / 4 - b.way.length - b.tried / 4)[0]; // four tries count as one step further
        if (!nearest) { left = 0; break; }
        const step = nearest.steps.shift(); nearest.tried++;
        await start(); for (const s of nearest.way) await act(s);
        await act(step);
      } else { here.tried++; await act(here.steps.shift()); }
      here = await see();
    } catch { here = undefined; } // a button that went away, or one under another
  }
  console.log(`      ${name}: looked at ${screens.size} different screens in ${Math.round((Date.now() - began) / 1000)} s, and ${left ? 'stopped there' : 'tried every button on them'}`);
  check(screens.size > before || before >= MOST, `${name}: pressing every button led to new screens (${screens.size - before})`);
  const early = [...seen].filter((p) => /^(upload|report)\./.test(p));
  check(!early.length, `${name}: with uploads closed, as here, the walk met no word about them ${early.join(', ')}`);
  const { seen: more, missed, errors: inScenes } = await said;
  check(!missed.length, `${name}: each message showed where the app shows it${missed.map((m) => `\n        ${m}`).join('')}`);
  const unseen = PHRASES.filter((p) => !seen.has(p) && !more.has(p)), wrong = [...unseen.filter((p) => !NEVER[p]).map((p) => `${p} was on no screen. Give it a scene in messages.mjs, or take it out of the app.`), ...Object.keys(NEVER).filter((p) => !unseen.includes(p)).map((p) => `${p} was on a screen, so take it off the NEVER list in messages.mjs.`)];
  check(!wrong.length, `${name}: ${PHRASES.length - unseen.length} of the app's ${PHRASES.length} phrases were on a screen, and the rest have a reason${wrong.map((w) => `\n        ${w}`).join('')}`);
  for (const p of unseen) if (NEVER[p]) console.log(`      not on a screen: ${p}, ${NEVER[p]}`);
  errors.push(...inScenes);
  check(!errors.length, `${name}: no errors in the page ${[...new Set(errors)].join(' | ').slice(0, 300)}`);
  check(!leaks.size, `${name}: nothing leaks and everything fits (${leaks.size} problems)`);
  for (const [what, where] of leaks) console.log(`        ${what}   [${where}]`);
  await context.close();
}

try {
  await Promise.all([explore('es-ES', 'very long words'), explore('ar-EG', 'right to left')]); // both at once, each with its own storage
  const fixed = Object.keys(WAITING).filter((place) => !waiting.has(place));
  check(!fixed.length, `what does not fit yet at twice the text size is on the list, with a reason (WAITING in made-up.mjs)${fixed.map((place) => `\n        ${place} fits now, or was not reached. If it fits, take it off the list.`).join('')}`);
  for (const place of waiting) console.log(`      waiting: ${WAITING[place]}`);
}
finally { await browser.close(); await server.close(); }
process.exit(process.exitCode ?? 0);
