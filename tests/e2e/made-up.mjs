// The real app in two made-up languages, for leaks.mjs: one with very long words, and one written right to left. None of
// their letters are English, and neither are those in the packs.
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build, preview } from 'vite';
import { buildPacks, writeLibrary } from '../../scripts/build-packs.ts';
import { en } from '../../src/text/en.ts';
import { letters } from './letters.mjs';
import { textSize } from './text-size.mjs';

const FOLDER = 'node_modules/.leaks-test', PUBLIC = `${FOLDER}/public`;

// ---- The made-up languages ----

const LONG = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, [...'ăƀćďéƒğĥîĵķĺɱñõƥʠřšţũṽŵẋýž'][i]]));
const RTL = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, [...'ابتثجحخدذرزسشصضطظعغفقكلمنه'][i]]));
const write = (text, letters, longer) => text.split(/(\{\w+\})/).map((part) => (part.startsWith('{') ? part : part.replace(/[A-Za-z]+/g, (w) => {
  const made = [...w.toLowerCase()].map((c) => letters[c]).join('');
  return longer && w.length > 3 ? made + made.slice(0, Math.ceil(w.length / 2)) : made; // half as long again
}).replace(/\d/g, (d) => (longer ? d : String.fromCharCode(0x660 + Number(d)))))).join(''); // a translator writes the numbers in a sentence too
// Every phrase ends in three characters that cannot be seen and take no room. They are its number, so a test knows which
// phrases were really on a screen, also when two have the same words.
const markOf = (i) => [i >> 6, (i >> 3) & 7, i & 7].map((n) => String.fromCharCode(0xfe00 + n)).join('');
export const PHRASES = Object.keys(en);
export const marksIn = (text) => [...text.matchAll(/[\ufe00-\ufe07]{3}/g)].map(([m]) => PHRASES[[...m].reduce((n, c) => 8 * n + c.charCodeAt(0) - 0xfe00, 0)]);
function wordsFor(code) {
  const right = code === 'ar', forms = [...new Set(Array.from({ length: 201 }, (_, n) => new Intl.PluralRules(code).select(n)))];
  const one = (w, i) => write(w, right ? RTL : LONG, !right) + markOf(i);
  return Object.fromEntries(Object.entries(en).map(([key, w], i) => [key, typeof w === 'string' ? one(w, i) : Object.fromEntries([...forms, 'other'].map((f) => [f, one(w.other, i)]))]));
}

// Every pack is in Georgian letters, so a pack's words are never mistaken for the app's.
const ka = (n) => 'საკითხი '.repeat(n).trim();
const packText = (id, title, extra) => JSON.stringify({
  formatVersion: 2, id, title, language: 'ka', subject: 'მათემატიკა', level: 'დონე', edition: 1, sources: ['წყარო'], lesson: [{ heading: 'დასაწყისი', body: ka(12) }],
  questions: ['პირველი', 'მეორე', 'მესამე'].map((prompt) => ({ prompt, choices: ['არა', 'დიახ', 'ალბათ'], answer: 1, explanation: ka(4), reviewed: false })), ...extra,
});
export const zip = (id, title, extra) => gzipSync(packText(id, title, extra));
const library = buildPacks([{ name: 'percentages.json', text: packText('percentages', 'პროცენტები') }, { name: 'zebra.json', text: packText('zebra', 'ზებრა', { edition: 2, curriculum: 'პროგრამა', class: 'კლასი' }) }], { release: true });
// Builds the app and serves it. And a second one with uploads open, at `open`, for the screens that the normal app does not have.
export async function madeUpSite(port) {
  rmSync(FOLDER, { recursive: true, force: true });
  cpSync('public', PUBLIC, { recursive: true });
  // Like the real lists: the place is in English, with its code, and the other names are in the language of the packs.
  writeLibrary(library, `${PUBLIC}/packs`, [
    { place: 'India', country: 'IN', name: 'პროგრამა ერთი', language: 'ka', board: 'CBSE', courses: [{ id: 'one', name: 'კლასი ერთი', packs: ['percentages', 'zebra'], full: ['zebra'] }, { id: 'two', name: 'კლასი ორი', packs: ['zebra'] }] },
    { place: 'England', country: 'GB-ENG', name: 'პროგრამა ორი', language: 'ka', courses: [{ id: 'three', name: 'კლასი სამი', packs: ['percentages'] }] },
  ].map((list, i) => ({ id: `list-${i}`, ...list })));
  process.env.NODE_ENV = 'production'; delete process.env.VITE_UPLOADS; // closed
  const madeUp = {
    name: 'made-up-languages', enforce: 'pre',
    resolveId(id, from) {
      if (id === './ar.ts' && /src\/text\/words\.ts$/.test(from ?? '')) return `${process.cwd()}/src/text/ar.ts`;
      if (id === 'made-up-pwa') return id;
    },
    load(id) {
      // The real one, unless messages.mjs wants to say by itself that there is a new version of the app.
      if (id === 'made-up-pwa') return "import { registerSW as real } from 'virtual:pwa-register'; export const registerSW = (o) => (globalThis.register ?? real)(o);";
      const code = /\/src\/text\/(\w{2,3})\.ts$/.exec(id)?.[1];
      if (code && code !== 'en') return `export default ${JSON.stringify(wordsFor(code))}`;
      if (/\/content\/(\w+\/)?percentages\.json$/.test(id)) return packText('percentages', 'პროცენტები');
      if (/\/content\/sample-sums\.json$/.test(id)) return packText('sample-sums', 'შეკრება');
    },
    transform(code, id) {
      if (/\/src\/.*\.tsx?$/.test(id) && code.includes("from 'virtual:pwa-register'")) return code.replace("from 'virtual:pwa-register'", "from 'made-up-pwa'");
      // So that messages.mjs can put another message in the place where a screen shows an error.
      if (/\/src\/text\/format\.ts$/.test(id)) {
        if (!code.includes('=> (e instanceof Problem')) throw new Error('messageFor in src/text/format.ts has changed, so made-up.mjs has to change too.');
        return code.replace('=> (e instanceof Problem', '=> (globalThis.say ? t(...globalThis.say) : e instanceof Problem');
      }
      if (/\/src\/text\/words\.ts$/.test(id) && !code.includes("code: 'ar'")) return code.replace(/(\{ code: 'en',[^\n]*\n)/, "$1  { code: 'ar', name: 'العربية', load: () => import('./ar.ts') },\n");
    },
  };
  // The two messages in the page itself come from vite.config.ts, not from a file of the app. See src/before.ts.
  const inThePage = { name: 'made-up-page', enforce: 'post', transformIndexHtml: { order: 'post', handler: (html) => {
    const said = /\{"en":\{"slow":.*?\}\}(?=\)<\/script>)/; if (!said.test(html)) throw new Error('beforeTheApp in vite.config.ts has changed, so made-up.mjs has to change too.');
    const own = (w) => ({ slow: w['start.slow'], failed: w['start.failed'], again: w['offline.again'] });
    return html.replace(said, () => JSON.stringify({ en: own(en), es: own(wordsFor('es')), ar: own(wordsFor('ar')) }));
  } } };
  const make = (folder, define) => build({ publicDir: PUBLIC, plugins: [madeUp, inThePage], define, logLevel: 'error', build: { outDir: `${FOLDER}/${folder}`, emptyOutDir: true } });
  await Promise.all([make('site'), make('open', { 'import.meta.env.VITE_UPLOADS': '"/upload"' })]); // messages.mjs answers there, so nothing leaves this computer
  const serve = (folder, port) => preview({ configFile: false, logLevel: 'error', build: { outDir: `${FOLDER}/${folder}` }, preview: { port, strictPort: true } });
  const site = await serve('site', port), open = await serve('open', 0); // 0: any free port
  return { open: `http://localhost:${open.httpServer.address().port}/`, close: () => Promise.all([site.close(), open.close()]) };
}

// What does not fit yet when the text is twice as big, and why that may wait. Anything else that does not fit fails the
// check. So does a place that fits again, until it is taken off this list.
export const WAITING = {
  '.news': 'the message about a new version covers more than a third of a small screen, but it can be closed',
  '.pick input': 'the words in an empty answer box: they fit in our four languages, but not if "Choice" is as long as here',
  'select': 'a list where nothing is chosen: it fits in our four languages, but not if "Choose one" is as long as here',
};

// ---- Looking at one screen. This runs in the page ----

const look = ({ TYPED, waiting = [], at = '' }) => {
  const root = document.documentElement, right = root.dir === 'rtl', found = [], shown = [], waits = new Set(), add = (why, text) => found.push(`${why}: ${text.trim().replace(/\s+/g, ' ').slice(0, 90)}`);
  if (at) { fits(); return { found, waits: [...waits] }; } // the same words again, only bigger
  // The browser gives these, in the app's language: its own name, the languages of the packs here, a country, and today.
  const names = [root.lang, 'ka', 'en'].map((code) => new Intl.DisplayNames([root.lang], { type: 'language' }).of(code)).map((name) => name[0].toUpperCase() + name.slice(1));
  names.push(new Intl.DisplayNames([root.lang], { type: 'region' }).of('IN'), new Intl.DateTimeFormat(root.lang, { dateStyle: 'medium' }).format(new Date()), 'CBSE'); // an exam board, whose name is the same everywhere
  const judge = (text, lang, where) => {
    shown.push(text);
    if (lang === 'en' && text === 'Adding by making ten') return; // the test pack's title, on the button that adds it
    if (lang !== 'ka' && lang !== root.lang) { // only the name of another language, in that language
      const name = lang && new Intl.DisplayNames([lang], { type: 'language' }).of(lang);
      if (name?.toLowerCase() !== text.trim().toLowerCase()) add(`marked as another language (${lang || 'none'})`, text);
      return;
    }
    let own = text.replace(/Study Pack|https?:\/\/[^\s\u2066-\u2069]+|^made-[0-9a-f]{16}$/g, ''); // a web address is the same everywhere, and so is the code of a student's pack
    for (const name of names) own = own.replace(name, '').replace(name.toLowerCase(), '');
    if (/[A-Za-z]/.test(own)) add(`English${where}`, text);
    else if (right && lang !== 'ka' && /[0-9]/.test(own)) add(`a number not written for the language${where}`, text);
    // A subject, level or class is in the app's language if it is a common one, so it needs no lang.
    if (!where && lang !== 'ka' && /[\u10a0-\u10ff]/.test(text.replace(/მათემატიკა|დონე|პროგრამა|კლასი/g, ''))) add('a pack’s words without lang', text);
  };
  const langOf = (el) => el.closest('[lang]')?.lang ?? '';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    // The walk wrote this: in a pack marked with its language, as a subject, which needs no lang (see above), or as a
    // nickname, in a language that nobody knows.
    if (n.data.trim() === TYPED && (el.closest('[lang]') !== root || el.matches('li small bdi, [dir=auto]'))) continue;
    if (n.data.trim() && !el.closest('script, style, noscript, textarea') && (el.checkVisibility() || el.closest('option'))) judge(n.data, langOf(el), '');
  }
  for (const el of document.querySelectorAll('*')) for (const name of ['aria-label', 'aria-description', 'aria-valuetext', 'aria-roledescription', 'alt', 'title', 'placeholder']) {
    if (el.hasAttribute(name) && el.checkVisibility()) judge(el.getAttribute(name), root.lang, ` in ${name}`);
  }
  judge(document.title, root.lang, ' in the page title');
  for (const el of document.querySelectorAll('input')) if (el.checkVisibility()) {
    if (el.type === 'file') add('the browser writes its own words here', 'input type=file');
    if (['submit', 'button', 'reset'].includes(el.type)) judge(el.value || 'Submit', root.lang, ' on a button');
  }
  for (const el of document.querySelectorAll('svg title, optgroup')) judge(el.label ?? el.textContent, root.lang, ` in ${el.localName}`);
  for (const el of document.body.querySelectorAll('*')) for (const part of ['::before', '::after']) {
    const { content } = getComputedStyle(el, part);
    if (/^"/.test(content)) judge(content, root.lang, ' in the styles');
  }
  fits();
  return { found, shown: shown.join('\n'), waits: [...waits] };

  // Nothing wider than the screen, cut off, sticking out of its box, or on top of other words.
  function fits() {
    const misfit = (why, text, el) => { const place = at && waiting.find((w) => el.closest(w)); if (place) waits.add(place); else add(why + at, text); };
    if (root.scrollWidth > innerWidth) misfit('too wide for the screen', `${root.scrollWidth} px`, root);
    const top = document.querySelector('dialog[open]') ?? document.body, all = [], seen = { opacityProperty: true, visibilityProperty: true };
    for (const el of top.querySelectorAll('button, label, h1, h2, h3, small, strong, p, dt, dd, a, li, legend, summary')) {
      if (el.checkVisibility(seen) && !el.closest('.said') && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible') misfit('cut off', el.textContent, el);
    }
    const floating = [...top.querySelectorAll('*')].filter((el) => getComputedStyle(el).position === 'sticky' && el.checkVisibility(seen)); // these stay in sight while the page moves under them
    for (const el of floating) if (el.offsetHeight > innerHeight / 3) misfit('covers a third of the screen', el.textContent, el);
    const words = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n = words.nextNode(); n; n = words.nextNode()) {
      const el = n.parentElement;
      if (!n.data.trim() || el.closest('.said, option, script, style, noscript, textarea') || !el.checkVisibility(seen)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, letters = n.data.replace(/[\s\ufe00-\ufe07\u2066-\u2069]/g, '').length;
      if (lines > 1 && el.closest('header, .score, .home .hero h1, .home nav')) for (const { 0: word, index } of n.data.matchAll(/\S+/g)) {
        range.setStart(n, index); range.setEnd(n, index + word.length);
        const parts = [...range.getClientRects()].filter((r) => r.width > 1), long = parts.reduce((sum, r) => sum + r.width, 0);
        if (new Set(parts.map((r) => Math.round(r.top))).size > 1 && long < 0.75 * innerWidth) misfit('a word in pieces', word, el); // it would fit on a line of its own
      }
      range.selectNodeContents(n);
      if (lines > 2 && letters < 3 * lines) misfit(`squeezed into ${lines} lines`, n.data, el); // a letter or two on each
      const around = el.closest('button, summary, legend, fieldset, li, dialog, .ok, .bad, .warn, .look, .note, .hero, .empty, .starter, .score, header, main'), box = around?.getBoundingClientRect();
      const scrolls = around && /auto|scroll/.test(getComputedStyle(around).overflowY), above = floating.find((f) => f.contains(el));
      for (const r of range.getClientRects()) if (r.width > 1) {
        if (r.left < -1 || r.right > innerWidth + 1) misfit('off the screen', n.data, el);
        else if (box && (r.left < box.left - 2 || r.right > box.right + 2 || (!scrolls && (r.top < box.top - 8 || r.bottom > box.bottom + 8)))) misfit('sticks out of its box', n.data, el);
        const mid = (r.top + r.bottom) / 2, high = r.height / 4; // the middle of the line, because the tops and bottoms of two lines may touch
        for (const o of all) if (o.n !== n && o.above === above && r.left < o.right - 3 && r.right > o.left + 3 && mid + high > o.mid - o.high + 2 && mid - high < o.mid + o.high - 2) misfit(`on top of "${o.n.data.trim().slice(0, 30)}"`, n.data, el);
        all.push({ n, above, left: r.left, right: r.right, mid, high });
      }
    }
    // The browser cuts these off by itself. A list from a pack may be cut off, because the screen shows its name again below.
    const pen = document.createElement('canvas').getContext('2d');
    for (const el of top.querySelectorAll('input[placeholder], select')) if (el.checkVisibility(seen)) {
      const text = el.placeholder ?? el.selectedOptions[0]?.label ?? '', style = getComputedStyle(el);
      if (/[\u10a0-\u10ff]/.test(text)) continue;
      let room = el.offsetWidth, need; // clientWidth leaves out the padding of a text box in some browsers, and not in others
      if (el.localName === 'select') { // as wide as it would like to be, with its arrow
        const free = el.cloneNode(); free.append(new Option(text)); free.style.cssText = 'position: absolute; width: max-content; min-width: 0; max-width: none';
        el.after(free); need = free.offsetWidth; free.remove();
      } else {
        pen.font = style.font; need = pen.measureText(text).width;
        for (const side of ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']) room -= parseFloat(style[side]);
      }
      if (need > room + 1) misfit('cut off in a box', `${text} (${Math.round(need)} px, with room for ${Math.round(room)})`, el);
    }
  }
};

// Looks at a screen at the usual text size, and again with the bigger sizes a student can set. Then all of it in wide letters (letters.mjs).
const SIZES = [[100, ''], [150, ' at one and a half times the text size'], [200, ' at twice the text size']];
export async function inspect(page, TYPED, waiting = [], fonts = ['', 'wide']) {
  const seen = { found: [], waits: [], shown: '' };
  for (const font of fonts) {
    if (font) await letters(page, font);
    for (const [percent, at] of SIZES) {
      if (at) await textSize(page, percent);
      const { found, waits, shown } = await page.evaluate(look, { TYPED, waiting: at ? waiting : [], at: at + (font && ` in ${font} letters`) });
      seen.found.push(...found); seen.waits.push(...waits); seen.shown ||= shown;
    }
    await textSize(page, 100);
    if (font) await letters(page, '');
  }
  return seen;
}

// Taps do nothing until new buttons have been drawn and then stayed for 400 ms. This waits until they are drawn, also on a
// busy computer, and then moves the pretend clock.
export const calm = async (page) => {
  await page.evaluate(() => new Promise((drawn) => { let n = 3; const frame = () => (n-- ? requestAnimationFrame(frame) : drawn()); frame(); }));
  await page.clock.fastForward(450);
};
export const press = async (page, at) => { await page.locator(at).first().waitFor(); await calm(page); await page.locator(at).first().click(); };
