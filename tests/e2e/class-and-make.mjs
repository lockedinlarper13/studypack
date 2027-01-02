// Uses "Find my class" and "Make a pack" the way a student does, on a small phone screen in a real browser.
// It builds the two screens on a page of their own, with a few packs and courses written for this test.
import { chromium } from 'playwright';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build, preview } from 'vite';
import { buildCatalogue } from '../../scripts/build-catalogue.ts';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { encodePack } from '../../src/packs/pack.ts';
import hi from '../../src/text/hi.ts';
import { trouble } from './trouble.mjs';

const exe = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const check = (ok, name) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) process.exitCode = 1; };
const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);
const SITE = 'http://localhost:5205/', ROOT = `${process.cwd()}/.tmp/class-test`, OUT = `${ROOT}/site`;

rmSync(ROOT, { recursive: true, force: true });
for (const part of ['src', 'public']) cpSync(part, `${ROOT}/${part}`, { recursive: true });
const percentages = JSON.parse(readFileSync('content/percentages.json', 'utf8')), files = [];
const add = (name, pack) => {
  mkdirSync(`${ROOT}/content/${name.includes('/') ? name.split('/')[0] : ''}`, { recursive: true });
  writeFileSync(`${ROOT}/content/${name}`, JSON.stringify(pack)); files.push({ name, text: JSON.stringify(pack) });
};
add('percentages.json', percentages);
add('moon.json', { ...percentages, id: 'moon', title: 'The Moon' });
add('hi/percentages.json', { ...percentages, id: 'percentages-hi', translationOf: 'percentages', language: 'hi', title: 'प्रतिशत' });
add('es/percentages.json', { ...percentages, id: 'percentages-es', translationOf: 'percentages', language: 'es', title: 'Porcentajes' });
cpSync('content/sample-sums.json', `${ROOT}/content/sample-sums.json`); // the engine names it, for development
const made = buildPacks(files, { release: true });
const curriculum = (name, change) => ({ name, text: JSON.stringify({ language: 'en', source: 'https://example.org/', checked: '2026-12-30', ...change }) });
writeLibrary(made, `${ROOT}/public/packs`, buildCatalogue([
  curriculum('england.json', { place: 'England', name: 'National curriculum', courses: [
    { id: 'maths', name: 'Year 8 maths', packs: ['percentages', 'moon'], full: ['percentages'] }, { id: 'science', name: 'Year 8 science', packs: ['moon'] }] }),
  // The longest real name in content/courses, and enough packs to fill more than one screen.
  curriculum('south-africa.json', { place: 'South Africa', name: 'Curriculum and Assessment Policy Statement (CAPS)', courses: [
    { id: 'one', name: 'Grade 11 Physical Sciences', packs: ['percentages', 'moon'] }, { id: 'two', name: 'Grade 10 Physical Sciences', packs: ['percentages', 'moon'] }] }),
  curriculum('spain.json', { place: 'España', name: 'ESO', language: 'es', notice: 'Not connected with the ministry.', courses: [{ id: 'uno', name: 'Primero', packs: ['percentages'] }] }),
], made.index));
writeFileSync(`${ROOT}/index.html`, '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Test</title></head><body><div id="root"></div><script type="module" src="/src/host.tsx"></script></body></html>');
writeFileSync(`${ROOT}/src/host.tsx`, `
import { createRoot } from 'react-dom/client';
import * as engine from './engine';
import { FindClass } from './screens/FindClass';
import { MakePack } from './screens/MakePack';
import { Library } from './screens/Previews';
import { startWords } from './text';
import './style.css';
const said: unknown[] = [], tell = (what: string) => (...values: unknown[]) => { said.push([what, ...values]); };
Object.assign(window, { engine, said });
void startWords().then(() => createRoot(document.getElementById('root')!).render(<main tabIndex={-1}>{location.hash === '#make'
  ? <MakePack onMade={tell('made')} /> : location.hash === '#library' ? <Library onSaved={tell('saved')} onFailed={tell('failed')} onOpen={tell('open')} /> : <FindClass onSaved={tell('saved')} onFailed={tell('failed')} onOpen={tell('open')} onLibrary={tell('library')} />}</main>));`);
process.env.NODE_ENV = 'production';
await build({ root: ROOT, configFile: 'vite.config.ts', logLevel: 'error', build: { outDir: OUT, emptyOutDir: true } });
const server = await preview({ configFile: false, logLevel: 'error', build: { outDir: OUT }, preview: { port: 5205, strictPort: true } });
const browser = await chromium.launch(exe), errors = [];

// A new phone, with one of the two screens open.
async function phone(screen, { locale = 'en-US', route } = {}) {
  const context = await browser.newContext({ locale, viewport: { width: 320, height: 640 }, serviceWorkers: 'block' });
  context.setDefaultTimeout(4000);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  if (route) await page.route(...route);
  await page.goto(`${SITE}#${screen}`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const main = page.locator('main');
  return { context, page, text: () => main.innerText(), said: () => page.evaluate('said'), tap: (name, options) => page.getByRole('button', { name, ...options }).first().click() };
}
// One broken step must not hide what the later ones would find.
const step = async (name, work) => {
  try { const problem = await work(); check(!problem, problem ? `${name}: ${problem}` : name); }
  catch (e) { check(false, `${name}: ${e.message.split('\n').slice(0, 4).join(' ').replace(/\s+/g, ' ')}`); }
};

try {
  // Finding a class
  const FOLLOW = 'Choose your country and curriculum';
  let p = await phone('class');
  await step('it asks what you follow, and shows no packs yet', async () => {
    const options = await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).locator('option').allInnerTexts();
    return same(options, ['Choose one', 'England: National curriculum', 'España: ESO', 'South Africa: Curriculum and Assessment Policy Statement (CAPS)']) && !/Moon|percentages/.test(await p.text()) ? '' : JSON.stringify([options, await p.text()]);
  });
  await step('after choosing, each class has its packs, and says how much of the topic each one covers', async () => {
    await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).selectOption('england');
    const seen = await p.page.locator('main section').evaluateAll((all) => all.filter((s) => !s.querySelector('section')).map((s) => [s.querySelector('h2').innerText, ...[...s.querySelectorAll('li')].map((l) => [l.querySelector('strong').innerText, /Covers part of this topic/.test(l.innerText), /Covers this topic/.test(l.innerText)])]));
    return same(seen, [['Year 8 maths', ['Working with percentages', false, true], ['The Moon', true, false]], ['Year 8 science', ['The Moon', true, false]]]) ? '' : JSON.stringify(seen);
  });
  await step('it never says that a pack covers a course, and says that nobody official approved it', async () => {
    const text = await p.text();
    return !/covers[^.]*(course|class|curriculum)/i.test(text) && text.includes('Nobody at the exam board or ministry has approved these packs.') ? '' : text;
  });
  await step('choosing one class leaves the others out', async () => {
    await p.page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('science');
    const heads = await p.page.locator('main h2').allInnerTexts(); await p.page.getByRole('combobox', { name: 'Class', exact: true }).selectOption('');
    return same([heads, (await p.page.locator('main h2').allInnerTexts()).length], [['Year 8 science'], 2]) ? '' : JSON.stringify(heads);
  });
  // The last class. Each check has a phone of its own.
  const list = (page, name) => page.getByRole('combobox', { name, exact: true }), picked = (page, name) => list(page, name).evaluate((e) => e.selectedOptions[0].innerText);
  const again = async (page) => { await page.reload(); await list(page, FOLLOW).waitFor(); };
  const heads = (page) => page.locator('main h2').allInnerTexts();
  await step('the last country and class are chosen again after the app is opened again, and the screen says the same', async () => {
    const { page, context, text } = await phone('class'); await list(page, FOLLOW).selectOption('england'); await list(page, 'Class').selectOption('science');
    const before = await text(); await again(page);
    const seen = [await picked(page, FOLLOW), await picked(page, 'Class'), await heads(page), await text() === before]; await context.close();
    return same(seen, ['England: National curriculum', 'Year 8 science', ['Year 8 science'], true]) ? '' : JSON.stringify(seen);
  });
  await step('another country starts with every class, and "Choose one" is remembered too', async () => {
    const { page, context } = await phone('class'); await list(page, FOLLOW).selectOption('england'); await list(page, 'Class').selectOption('science');
    await list(page, FOLLOW).selectOption('south-africa'); await again(page); const other = [await picked(page, FOLLOW), await heads(page)];
    await list(page, FOLLOW).selectOption(''); await again(page); const none = [await picked(page, FOLLOW), await heads(page), await page.evaluate(() => localStorage.getItem('class'))]; await context.close();
    return same([other, none], [['South Africa: Curriculum and Assessment Policy Statement (CAPS)', ['Grade 11 Physical Sciences', 'Grade 10 Physical Sciences']], ['Choose one', [], null]]) ? '' : JSON.stringify([other, none]);
  });
  await step('a country or a class that is not in the list any more is not an error', async () => {
    const { page, context, text } = await phone('class'), seen = [];
    for (const saved of ['gone/science', 'england/gone', 'not an id']) {
      await page.evaluate((v) => localStorage.setItem('class', v), saved); await again(page);
      seen.push([await picked(page, FOLLOW), (await heads(page)).length, await page.getByRole('alert').count()]);
      if (saved === 'england/gone') seen.push(await picked(page, 'Class'));
      if (saved === 'gone/science' && /approved/.test(await text())) seen.push('it speaks about a course that is not there');
    }
    await context.close();
    return same(seen, [['Choose one', 0, 0], ['England: National curriculum', 2, 0], 'All', ['Choose one', 0, 0]]) ? '' : JSON.stringify(seen);
  });
  await step('when the browser blocks storage, choosing a class works as it always did', async () => {
    const { page, context } = await phone('class');
    await page.addInitScript(() => { for (const what of ['getItem', 'setItem', 'removeItem']) Storage.prototype[what] = () => { throw new Error('blocked'); }; });
    await again(page); await list(page, FOLLOW).selectOption('england'); await list(page, 'Class').selectOption('science'); const seen = await heads(page);
    await again(page); seen.push(await picked(page, FOLLOW)); await context.close();
    return same(seen, ['Year 8 science', 'Choose one']) ? '' : JSON.stringify(seen);
  });
  await step('a pack that is already on the phone opens, and is not downloaded again', async () => {
    await p.tap('Open Working with percentages');
    const said = await p.said();
    return said[0]?.[0] === 'open' && said[0][1].split('~')[0] === 'percentages' && (await p.text()).includes('On this phone') ? '' : JSON.stringify(said);
  });
  await step('the size is there before the download, and then the pack is saved', async () => {
    const size = `${(made.index.find((e) => e.id === 'moon').size / 1024).toFixed(1)} KB`, button = p.page.getByRole('button', { name: `Download ${size}: The Moon` }).first();
    if (await button.innerText() !== `Download ${size}`) return await button.innerText();
    await button.click(); await p.page.waitForFunction('said.length === 2');
    const [said, mine] = await p.page.evaluate(async () => [said[1], (await engine.listPacks()).map((x) => x.title).sort()]);
    return same([said, mine], [['saved', true, 'moon'], ['The Moon', 'Working with percentages']]) ? '' : JSON.stringify([said, mine]);
  });
  await step('there is a way to every other pack', async () => { await p.tap('See every pack'); return (await p.said()).at(-1)[0] === 'library' ? '' : 'nothing happened'; });
  await step('it fits a small phone, and every part can be tapped and has a name', () => trouble(p.page));
  await step('words its owner asks for are shown with it, and only with it', async () => {
    const before = (await p.text()).includes('Not connected'); await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).selectOption('spain');
    return !before && (await p.text()).includes('Not connected with the ministry.') && await p.page.locator('h2').getAttribute('lang') === 'es' ? '' : await p.text();
  });
  await p.context.close();

  p = await phone('class', { locale: 'es-ES' });
  await step('in Spanish, the Spanish pack covers the topic too, in Spanish words', async () => {
    await p.page.locator('select').first().selectOption('england');
    const first = await p.page.locator('main li').first().innerText(), text = await p.text();
    return first.includes('Porcentajes') && first.includes('Cubre este tema') && text.includes('Cubre una parte de este tema') && text.includes('Todavía no está en tu idioma') && !/Covers|Download|Class\b/.test(text) ? '' : text;
  });
  await p.context.close();

  p = await phone('class', { route: ['**/packs/curricula.json', (r) => r.abort()] });
  await step('if the list cannot be opened it says why', async () => {
    const alert = await p.page.getByRole('alert').innerText();
    return alert === 'The pack list is not on this phone yet. Connect to the internet, then try again.' && !(await p.text()).includes('Opening') ? '' : await p.text();
  });
  await p.context.close();
  p = await phone('class', { route: ['**/packs/curricula.json', (r) => r.fulfill({ json: [] })] });
  await step('with no classes yet, it points to the library', async () => ((await p.text()).includes('No classes are listed yet') && await p.page.getByRole('button', { name: 'See every pack' }).count() === 1 && await p.page.locator('select').count() === 0 ? '' : await p.text()));
  await p.context.close();
  p = await phone('class', { route: ['**/packs/moon.studypack', (r) => r.abort()] });
  await step('a download that fails says why, and can be tried again', async () => {
    await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).selectOption('england'); await p.tap(/^Download .*The Moon/);
    const alert = await p.page.getByRole('alert').innerText();
    return alert === 'You need internet to download this pack.' && await p.page.getByRole('button', { name: /^Download .*The Moon/ }).first().isEnabled() && !(await p.said()).length ? '' : alert;
  });
  await p.context.close();

  p = await phone('class');
  await step('the whole name of a long curriculum can be read at 320 px', async () => {
    const LONG = 'South Africa: Curriculum and Assessment Policy Statement (CAPS)';
    if (await p.page.locator('main p').getByText(LONG, { exact: true }).count()) return 'it is there before it is chosen';
    await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).selectOption('south-africa');
    const name = p.page.locator('main p').getByText(LONG, { exact: true });
    const seen = await name.evaluate((e) => { const all = document.createRange(); all.selectNodeContents(e); const words = all.getBoundingClientRect(); return { cut: e.scrollWidth > e.clientWidth || getComputedStyle(e).textOverflow === 'ellipsis', left: words.left >= 0, right: words.right <= innerWidth, lines: Math.round(words.height / parseFloat(getComputedStyle(e).lineHeight)) }; });
    return !seen.cut && seen.left && seen.right && seen.lines > 1 && await p.page.locator('main p [lang="en"]').getByText('Curriculum and Assessment', { exact: false }).count() === 1 ? await trouble(p.page) : JSON.stringify(seen);
  });
  await step('with the internet off, the reason is beside the pack that was tapped, where the student is looking', async () => {
    await p.context.setOffline(true);
    const button = p.page.getByRole('button', { name: /^Download .*The Moon/ }).last(); // the same pack is in two classes. This is the lower one
    await button.scrollIntoViewIfNeeded(); await button.click();
    const alert = p.page.getByRole('alert'); await alert.waitFor();
    const seen = await alert.evaluate((e) => { const { top, bottom } = e.getBoundingClientRect(), cards = [...document.querySelectorAll('main li')]; return { says: e.innerText, card: cards.indexOf(e.closest('li')), of: cards.length, inView: top >= 0 && bottom <= innerHeight, scrolled: scrollY > 100 }; });
    return same(seen, { says: 'You need internet to download this pack.', card: 3, of: 4, inView: true, scrolled: true }) && await p.page.getByRole('alert').count() === 1 ? await trouble(p.page) : JSON.stringify(seen);
  });
  await step('with a keyboard, the student is still on that button, and can press it again', async () => {
    const button = p.page.getByRole('button', { name: /^Download .*The Moon/ }).last(), on = () => button.evaluate((e) => document.activeElement === e);
    await button.focus(); await p.page.keyboard.press('Enter'); await p.page.waitForTimeout(300);
    const first = [await on(), await p.page.getByRole('alert').count()]; await p.page.keyboard.press('Enter'); await p.page.waitForTimeout(300);
    return same([first, await on(), (await p.said()).length], [[true, 1], true, 0]) ? '' : JSON.stringify([first, await on()]);
  });
  await step('while one pack downloads, a second tap and the other downloads do nothing', async () => {
    await p.context.setOffline(false); let asked = 0, go; const wait = new Promise((r) => { go = r; });
    await p.page.route('**/packs/moon.studypack', async (r) => { asked++; await wait; await r.abort(); });
    const button = p.page.getByRole('button', { name: /^Download .*The Moon/ }).last(); await button.click();
    const busy = p.page.getByRole('button', { name: 'Downloading', exact: false }); await busy.last().waitFor();
    for (const b of await busy.all()) await b.click({ force: true });
    await p.page.keyboard.press('Enter'); const seen = [asked, await busy.count(), await busy.first().getAttribute('aria-disabled')];
    go(); await p.page.getByRole('alert').waitFor(); await p.page.unroute('**/packs/moon.studypack');
    return same(seen, [1, 2, 'true']) ? '' : JSON.stringify(seen);
  });
  await step('back online, trying again takes the reason away and saves the pack', async () => {
    await p.context.setOffline(false); await p.page.getByRole('button', { name: /^Download .*The Moon/ }).last().click();
    await p.page.waitForFunction('said.length === 1');
    return await p.page.getByRole('alert').count() === 0 ? '' : 'the reason is still there';
  });
  await p.context.close();

  p = await phone('class', { locale: 'hi-IN' });
  await step('in Hindi, who wrote each pack is said in Hindi, for a Hindi pack and for an English one', async () => {
    await p.page.locator('select').first().selectOption('england');
    const cards = await p.page.locator('main section section').first().locator('li').allInnerTexts(), text = await p.text();
    return cards[0].includes('प्रतिशत') && cards[0].includes(hi['label.aiTranslated']) && cards[1].includes('The Moon') && cards[1].includes(hi['label.ai']) && !/Written|Checked|teacher|Download|Covers|question/i.test(text) ? '' : text;
  });
  await p.context.close();
  // A stranger's pack with our id, edition, questions and size. One letter in it is different.
  const { size } = made.index.find((e) => e.id === 'moon'), [first, ...rest] = percentages.lesson, words = first.body;
  const forge = (i) => encodePack({ ...percentages, id: 'moon', title: 'The Moon', lesson: [{ ...first, body: `${words.slice(0, i)}e${words.slice(i + 1)}` }, ...rest] });
  const fake = [...words].flatMap((letter, i) => (letter === 'e' ? [] : [forge(i)])).find((bytes) => bytes.length === size);
  for (const [screen, where] of [['class', 'in Find my class'], ['library', 'in the library']]) await step(`a pack that only claims to be ours is not taken for it, and ours can still be downloaded, ${where}`, async () => {
    p = await phone(screen);
    if (!fake) return 'the test could not make a fake of the same size';
    const card = p.page.locator('main li').filter({ hasText: 'The Moon' }).first();
    const reopen = async () => { await p.page.reload(); if (screen === 'class') await p.page.getByRole('combobox', { name: FOLLOW, exact: true }).selectOption('england'); return card.innerText(); };
    await p.page.evaluate((b) => engine.savePack(new Uint8Array(b), 'file'), [...fake]);
    if ((await reopen()).includes('On this phone')) return 'it says that ours is on this phone';
    await card.getByRole('button').click(); await p.page.waitForFunction('said.length === 1');
    if (!(await reopen()).includes('On this phone')) return 'after the download, it still says that ours is not here';
    await card.getByRole('button').click();
    const [opened, all] = await p.page.evaluate(async () => { const e = said.at(-1); return [(await engine.openPack(e[1])).lesson[0].body, (await engine.listPacks()).filter((x) => x.title === 'The Moon').length]; });
    await p.context.close();
    return same([opened, all], [words, 2]) ? '' : JSON.stringify([opened, all]);
  });

  // Making a pack
  p = await phone('make');
  const { page } = p, group = (name) => page.getByRole('group', { name, exact: true });
  // By the name a screen reader says.
  const box = (name, inside = page) => inside.getByRole('textbox', { name, exact: true }).or(inside.getByRole('combobox', { name, exact: true }));
  const asked = []; let answer = true;
  page.on('dialog', (d) => { asked.push(d.message()); void (answer ? d.accept() : d.dismiss()); });
  const drafts = () => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 100)); return (await engine.listDrafts()).map((d) => d.title); });
  const reopen = async () => { await page.reload(); await page.getByRole('heading', { level: 1 }).waitFor(); };
  await step('it starts with one button, and warns about names', async () => {
    await p.tap('Start a new pack'); await box('Title').waitFor();
    return (await p.text()).includes('Don’t put names or phone numbers in a pack') ? '' : await p.text();
  });
  await step('the empty form fits a small phone, and every part can be tapped and has a name', async () => { await page.locator('summary').click(); return trouble(page); });
  await step('a problem is shown at the part to fix, one at a time', async () => {
    const seen = [], make = async () => {
      await p.tap('Make the pack'); await page.getByRole('alert').waitFor();
      const [place, message] = await page.getByRole('alert').evaluate((e) => [e.parentElement.querySelector('legend')?.innerText ?? e.parentElement.querySelector('label')?.innerText.trim(), e.innerText]);
      seen.push([place, message, await page.getByRole('alert').evaluate((e) => { const { top, bottom } = e.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight && e.parentElement.contains(document.activeElement); })]);
    };
    await make(); await box('Title').fill('Cells');
    await make(); await box('Subject').fill('Biology');
    await make(); await box('Heading', group('Section 1')).fill('What a cell is');
    await make(); await box('Text', group('Section 1')).fill('The smallest living part of a plant.\n\nIt has parts too.');
    await box('Question', group('Question 1')).fill('Is a cell alive?');
    await make(); await box('Choice 1').first().fill('No'); await box('Choice 3').first().fill('Yes');
    await make();
    return same(seen, [
      ['Title', 'Give the pack a title.', true], ['Subject', 'Say which subject it is.', true], ['Section 1', 'Write at least one lesson section.', true], ['Section 1', 'Section 1 has a heading but no text.', true],
      ['Question 1', 'Question 1 needs at least 2 choices.', true], ['Question 1', 'Mark the right answer for question 1.', true]]) ? '' : JSON.stringify(seen);
  });
  await step('what was typed is kept when the app closes, under its title', async () => {
    await reopen();
    if (!same(await drafts(), ['Cells'])) return JSON.stringify(await drafts());
    await p.tap('Continue: Cells');
    return await box('Title').inputValue() === 'Cells' && await box('Choice 3').inputValue() === 'Yes' && (await box('Text', group('Section 1')).inputValue()).includes('\n\n') ? '' : 'something is missing';
  });
  await step('parts can be added and taken away, and only one with words in it asks first', async () => {
    await p.tap('Add a section'); await p.tap('Add a question');
    if (await group('Section 2').count() !== 1 || await group('Question 2').count() !== 1) return 'not added';
    await group('Section 2').getByRole('button', { name: 'Remove section 2' }).click(); // empty, so it just goes
    await box('Question', group('Question 2')).fill('Second?');
    const before = asked.length; answer = false;
    await group('Question 1').getByRole('button', { name: 'Remove question 1' }).click(); // they say no
    const kept = await box('Question', group('Question 1')).inputValue(); answer = true;
    await group('Question 2').getByRole('button', { name: 'Remove question 2' }).click();
    const counts = [before, asked.length, await page.getByRole('group', { name: /^Section/ }).count(), await page.getByRole('group', { name: /^Question/ }).count(), await group('Section 1').getByRole('button', { name: /Remove/ }).count()];
    return kept === 'Is a cell alive?' && same(counts, [0, 2, 1, 1, 0]) ? '' : JSON.stringify([kept, counts]);
  });
  await step('the right answer is marked with the keyboard, and says so in words', async () => {
    await page.getByRole('radio', { name: 'Choice 1 is right' }).focus();
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    return await page.getByRole('radio', { name: 'Choice 3 is right' }).isChecked() && await page.getByText('Right answer', { exact: true }).count() === 1 ? '' : 'not marked';
  });
  await step('the finished pack holds exactly what was typed, once, and its draft is gone', async () => {
    await box('Why is it right? (optional)').fill('It is the smallest living part.');
    await page.getByRole('button', { name: 'Make the pack' }).dblclick(); await page.waitForFunction('said.length > 0');
    const [said, pack, titles] = await page.evaluate(async () => { const id = said[0][1]; return [said, await engine.openPack(id), (await engine.listPacks()).filter((x) => x.title === 'Cells').map((x) => x.label)]; });
    const right = same([pack.title, pack.subject, pack.lesson, pack.questions.map((q) => [q.prompt, q.choices, q.answer, q.explanation, q.reviewed]), pack.madeBy, pack.language],
      ['Cells', 'Biology', [{ heading: 'What a cell is', body: 'The smallest living part of a plant.\n\nIt has parts too.' }], [['Is a cell alive?', ['No', 'Yes'], 1, 'It is the smallest living part.', false]], 'student', 'en']);
    return right && said.length === 1 && same(titles, ['Made by a student']) && same(await drafts(), []) ? '' : JSON.stringify([said, pack, titles, await drafts()]);
  });
  await step('two drafts never mix, and deleting one asks first', async () => {
    await reopen(); asked.length = 0;
    for (const title of ['First', 'Second']) { await p.tap('Start a new pack'); await box('Title').fill(title); await p.tap('Back to my drafts'); }
    await p.tap('Continue: First'); const first = await box('Title').inputValue(); await p.tap('Back to my drafts');
    await p.tap('Continue: Second'); const second = await box('Title').inputValue(); await p.tap('Back to my drafts');
    answer = false; await p.tap('Delete First'); const kept = (await drafts()).length; answer = true; await p.tap('Delete First');
    await page.getByRole('button', { name: 'Continue: First' }).waitFor({ state: 'detached' });
    return same([first, second, kept, await drafts(), asked.length], ['First', 'Second', 2, ['Second'], 2]) ? '' : JSON.stringify([first, second, kept, await drafts(), asked]);
  });
  await step('a pack can be in another language than the app, and its boxes know it', async () => {
    await p.tap('Continue: Second'); await box('Language of the pack').selectOption('ar'); await box('Title').fill('الخلية');
    const [lang, dir] = await box('Title').evaluate((e) => [e.lang, getComputedStyle(e).direction]), names = await box('Language of the pack').locator('option').allInnerTexts();
    return lang === 'ar' && dir === 'rtl' && names.includes('العربية') && names.includes('Kiswahili') && new Set(names).size === names.length ? '' : JSON.stringify([lang, dir, names]);
  });
  await step('a full phone says so, and keeps the words on the screen', async () => {
    await page.evaluate(() => { const put = IDBObjectStore.prototype.put; window.mend = () => { IDBObjectStore.prototype.put = put; }; IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await box('Subject').fill('أحياء');
    const alert = await page.getByRole('alert').innerText(); await page.evaluate('mend()'); await box('Subject').fill('علوم');
    await page.getByRole('alert').waitFor({ state: 'detached' });
    return alert === 'Could not save. The phone may be out of space.' && await box('Subject').inputValue() === 'علوم' ? '' : alert;
  });
  await step('a form full of long words still fits a small phone', async () => {
    await box('Title').fill('x'.repeat(200)); await box('Text', group('Section 1')).fill('y'.repeat(900)); await p.tap('Back to my drafts');
    const list = await trouble(page); await p.tap(/^Continue/); return list || trouble(page);
  });
  await p.context.close();

  p = await phone('make', { locale: 'fr-CA' });
  await step('a pack starts in the phone’s language, even one the app is not in, and says so', async () => {
    await p.tap('Start a new pack');
    const chosen = await p.page.getByRole('combobox', { name: 'Language of the pack' }).evaluate((e) => [e.value, e.selectedOptions[0].innerText]);
    return same(chosen, ['fr', 'Français']) ? '' : JSON.stringify(chosen);
  });
  await p.context.close();

  let arrive; const late = new Promise((done) => { arrive = done; });
  p = await phone('class', { locale: 'hi-IN', route: [/\/hi-[\w-]+\.js$/, async (r) => { await late; await r.continue(); }] });
  await step('on a slow first visit, when the Hindi words arrive after the list, the list changes to Hindi too', async () => {
    await p.page.getByRole('combobox').first().selectOption({ index: 1 }); await p.page.locator('main li').first().waitFor(); const before = await p.text();
    arrive(); await p.page.getByRole('heading', { name: hi['class.title'], exact: true }).waitFor(); await p.page.waitForTimeout(500); const after = await p.text();
    return !before.includes('Written') ? 'it was in Hindi at once, so this proves nothing' : after.includes('Written') ? 'a label is still in English' : after.includes(hi['label.aiTranslated']) ? '' : after;
  });
  await p.context.close();

  p = await phone('make', { locale: 'hi-IN' });
  await step('in Hindi there is no English left', async () => {
    await p.page.getByRole('button').first().click(); await p.page.locator('summary').click();
    const text = (await p.text()).replace(/English|Italiano|Español|[A-Za-zÀ-ž]+(?=\n|$)/g, ''); // names of languages stay as they are
    return !/[A-Za-z]{3,}/.test(text) ? '' : text.match(/.*[A-Za-z]{3,}.*/g).join(' | ');
  });
  await step('the title of a draft is read in the language of its pack, and “No title yet” in the language of the app', async () => {
    await p.page.evaluate(async () => {
      const { saveDraft } = window.engine, empty = { subject: '', lesson: [], questions: [] };
      await saveDraft('draft-a', { ...empty, title: 'Los ríos', language: 'es' }); await saveDraft('draft-b', { ...empty, title: '', language: 'es' }); await saveDraft('draft-c', { ...empty, title: 'أنهار', language: 'ar' });
    });
    await p.page.reload(); await p.page.locator('main li').nth(2).waitFor();
    const read = await p.page.locator('main li strong').evaluateAll((all) => all.slice(0, 3).map((e) => [e.innerText, e.closest('[lang]').lang, getComputedStyle(e).direction]));
    return same(read, [['أنهار', 'ar', 'rtl'], [hi['make.noTitle'], 'hi', 'ltr'], ['Los ríos', 'es', 'ltr']]) ? '' : JSON.stringify(read);
  });
  await p.context.close();
  check(!errors.length, `nothing broke on the way ${errors.join(' | ')}`);
} finally { await browser.close(); await server.close(); }
console.log(process.exitCode ? 'Some checks failed.' : 'All passed.');
