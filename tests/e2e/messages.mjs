// The messages that the walk in leaks.mjs does not meet: what went wrong, what the app is waiting for, and what the camera
// finds. Each one shows in the real app, where a student would see it. Most are caused for real: a full phone, no internet,
// a damaged code. The screens for uploads are here too, in an app where those are open. Three cannot happen by tapping, so `say` puts their words in the place where that screen shows an error.
// leaks.mjs runs this, so it does nothing by itself. A new message needs a scene here. With SCENE=camera, only scenes with
// that word in their name run, and SHOTS=a-folder saves a picture of each screen.
import { makeFrames } from '../../src/share/transfer.ts';
import { calm, inspect, marksIn, PHRASES, press, WAITING, zip } from './made-up.mjs';

// Phrases that no screen can show now, and why, such as 'recall.none': 'the reason'. There are none, and that is best.
export const NEVER = {};

// ---- What can go wrong. This runs in the page, before the app ----
const breakable = ({ opening, standalone, register }) => {
  window.broken = {}; // saving, reading, deleting: the name of the browser's error. waiting: true
  const wrap = (on, names, kind) => { for (const name of names) for (const type of on) {
    const real = type.prototype[name]; if (!real) continue;
    type.prototype[name] = function (...a) {
      if (broken[kind]) throw new DOMException('', broken[kind]);
      return broken.waiting ? {} : real.apply(this, a); // {}: a request that never gets an answer
    };
  } };
  wrap([IDBObjectStore], ['put', 'add'], 'saving'); wrap([IDBObjectStore], ['delete'], 'deleting');
  wrap([IDBObjectStore, IDBIndex], ['get', 'getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count'], 'reading');
  if (opening === 'waiting') broken.waiting = true;
  else if (opening) IDBFactory.prototype.open = () => { throw new DOMException('', opening); };
  if (standalone) Object.defineProperty(navigator, 'standalone', { value: true });
  if (register) {
    window.register = (app) => { window.app = app; return () => {}; };
    // The app looks in the storage itself, so everything has to be there too.
    window.savedForOffline = () => { CacheStorage.prototype.match = async () => new Response(''); app.onRegisteredSW('', { active: Object.assign(new EventTarget(), { state: 'activated' }) }); };
  }
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (...a) { if (broken.settings) throw new DOMException('', 'QuotaExceededError'); return setItem.apply(this, a); };
  const arrayBuffer = File.prototype.arrayBuffer;
  File.prototype.arrayBuffer = function () { return broken.file ? Promise.reject(new DOMException('', 'NotReadableError')) : arrayBuffer.call(this); };
  // A camera that always sees the next of `codes`. camera.mjs tests the real reader.
  window.codes = [];
  const picture = document.createElement('canvas'), pen = picture.getContext('2d');
  setInterval(() => { pen.fillStyle = Math.random() > 0.5 ? '#888' : '#878787'; pen.fillRect(0, 0, 300, 150); }, 40);
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { if (broken.camera) throw new DOMException('', broken.camera); return (window.stream = picture.captureStream(30)); };
  window.Worker = class {
    constructor() { if (broken.reader) setTimeout(() => this.onerror(), 0); }
    postMessage() { setTimeout(() => this.onmessage({ data: { text: codes.shift() ?? null, reader: 'test' } }), 0); }
    terminate() {}
  };
};

// ---- A pack that a student is writing ----
const W = 'საკითხი', NOTHING = { heading: '', body: '' }, long = (n) => 'ა'.repeat(n), many = (n, part) => Array.from({ length: n }, () => part);
const question = (part) => ({ prompt: W, choices: [W, 'მათემატიკა', '', ''], answer: 1, explanation: '', ...part }), asks = (part) => ({ questions: [question(part)] });
const letters = (n) => Array.from({ length: n }, () => String.fromCharCode(0x10d0 + Math.floor(Math.random() * 33))).join(''); // does not get smaller
const WRONG = {
  'error.noTitle': { title: '' }, 'error.noSubject': { subject: '' }, 'error.packLanguage': { language: '?' },
  'error.noLesson': { lesson: [NOTHING] }, 'error.noHeading': { lesson: [{ heading: '', body: W }] }, 'error.noBody': { lesson: [{ heading: W, body: '' }] },
  'error.manySections': { lesson: many(41, { heading: W, body: W }) },
  'error.noPrompt': asks({ prompt: '' }), 'error.fewChoices': asks({ choices: [W, '', '', ''] }), 'error.sameChoice': asks({ choices: [W, W, '', ''] }),
  'error.manyChoices': asks({ choices: many(7, W).map((w, i) => w + 'ა'.repeat(i)) }), 'error.noAnswer': asks({ answer: undefined }), 'error.emptyAnswer': asks({ answer: 3 }),
  'error.manyQuestions': { questions: many(101, question()) },
  'error.tooBig': { lesson: many(6, NOTHING).map(() => ({ heading: W, body: letters(20_000) })) },
  'error.part.title': { title: long(121) }, 'error.part.subject': { subject: long(61) }, 'error.part.curriculum': { curriculum: long(81) }, 'error.part.class': { class: long(41) },
  'error.part.heading': { lesson: [{ heading: long(121), body: W }] }, 'error.part.body': { lesson: [{ heading: W, body: long(20_001) }] },
  'error.part.prompt': asks({ prompt: long(1001) }), 'error.part.choice': asks({ choices: [W, long(401), '', ''] }), 'error.part.explanation': asks({ explanation: long(2001) }),
};

// ---- Packs from another phone ----
const ask = (...choices) => ({ prompt: 'კითხვა', choices, answer: 0, explanation: 'ახსნა', reviewed: false }), three = ask('დიდი ლურჯი ზღვა', 'პატარა თეთრი მთა', 'ძველი მწვანე ტყე');
const MEMORY = zip('memory', 'მეხსიერება', { questions: [three, ask('დიახ', 'არა')] }), TWO = zip('two', 'ორი', { questions: [ask('დიახ', 'არა')] });
const OLD = zip('zebra', 'ძველი ზებრა'), TRANSLATED = zip('other', 'თარგმანი', { translationOf: 'percentages' });
const file = (bytes) => ({ name: 'a.studypack', mimeType: 'application/gzip', buffer: Buffer.from(bytes) });
const damaged = Uint8Array.from(OLD, (b, i) => (i === 40 ? b ^ 1 : b));
const [FIRST, SECOND, BAD, OTHER] = await Promise.all([makeFrames(OLD, 60), makeFrames(TRANSLATED, 60), makeFrames(damaged, 60, 7), makeFrames(OLD, 60, 7)]);

const RECEIVE = '.actions button:last-child', SHARE = 'li > button:has(+ .delete)', NEW = 'li:not(:has(.here)) button', LIBRARY = '.home nav button', CLASS = 'nav button.wide', START = 'article ~ .main';
const ALERT = '[role=alert]', reply = (n) => `.choice >> nth=${n}`, FULL = 'QuotaExceededError', ODD = 'UnknownError';

// Only the app with uploads open has these.
const UPLOAD = PHRASES.filter((p) => p.startsWith('upload.')), REPORT = PHRASES.filter((p) => p.startsWith('report.')), CLOSED = new Set([...UPLOAD, ...REPORT]);

// Each scene starts in the app as it is on a new phone. First its name, then the phrases it must show, then the way.
const SCENES = [
  ['a phone that is slow to open what is saved', ['home.loading', 'meter.adding'], async (s) => { await s.look(); await s.go('.home nav button >> nth=1'); await s.look(); }, { opening: 'waiting' }],
  ['a private window', ['error.blocked'], async (s) => { await s.look(ALERT); }, { opening: 'SecurityError' }],
  ['a phone with no space at all', ['error.noRoom'], async (s) => { await s.look(ALERT); }, { opening: FULL }],
  ['storage that does not open', ['error.notOpened'], async (s) => { await s.look(ALERT); await s.go('.home nav button >> nth=1'); await s.look(ALERT); }, { opening: ODD }],
  ['an iPhone before the app is installed', ['home.installFirst', 'home.installHow'], async (s) => { await s.look(); }, { iPhone: true }],
  ['a slow visit, before the app is there', ['start.slow', 'start.failed', 'offline.again'], async (s) => {
    s.net.app = 'wait'; await s.page.reload({ waitUntil: 'commit' }); await s.page.locator('#waiting').waitFor();
    // The page is still marked as English here, and only the message says which language it is in. That is right, because the
    // app may start in English. But `look` wants one language for the whole page.
    const say = async (at) => { await s.page.locator(at).waitFor(); await s.page.evaluate(() => { document.documentElement.lang = document.querySelector('main').lang; }); await s.look(at); };
    await s.page.clock.fastForward(15_000); await say(ALERT); await s.page.clock.fastForward(75_000); await say('main .main');
  }],
  ['a screen from the second file', ['part.opening', 'part.failed', 'offline.again'], async (s) => {
    s.net.rest = 'wait'; await s.home(); await s.go(RECEIVE); await s.look('main > [role=status]'); s.net.rest = 'gone'; await s.home(); await s.go(RECEIVE); await s.look(ALERT);
  }],
  ['a new version of the app', ['app.saving', 'app.offline', 'app.newVersion', 'app.update'], async (s) => { await s.look(); await s.page.evaluate(() => { savedForOffline(); app.onNeedRefresh(); }); await s.look(); }, { register: true }],
  ['an installed app that the phone may clear', ['home.keepCopy'], async (s) => { await s.receive(OLD); await s.look('.storage-notice'); }, { standalone: true }],
  ['choosing a language', ['language.failed', 'language.now'], async (s) => {
    s.net.words = 'gone'; await s.go('.languages [lang=it]'); await s.look(ALERT);
    await s.go(`.languages [lang=${s.code}]`); await s.go('.to-language'); await s.go(`.languages [lang=${s.code}]`); await s.look();
  }],
  ['the list of packs', ['library.opening', 'error.noList', 'library.empty', 'library.downloading', 'error.offline', 'error.download', 'error.changed'], async (s) => {
    s.net.list = 'wait'; await s.go(LIBRARY); await s.look();
    for (const list of ['gone', { body: '[]' }, undefined]) { s.net.list = list; await s.go('header .back'); await s.go(LIBRARY); await s.look(list === 'gone' ? ALERT : 'main p'); }
    for (const pack of ['gone', { status: 500 }]) { s.net.pack = pack; await s.go(NEW); await s.look(ALERT); }
    await s.page.evaluate(() => { navigator.serviceWorker.getRegistration = async () => ({ update: async () => {}, waiting: {} }); });
    s.net.pack = { body: 'x' }; await s.go(NEW); await s.page.waitForTimeout(150); await s.look(ALERT);
    s.net.pack = 'wait'; await s.go(NEW); await s.look('[aria-disabled=true]');
  }],
  ['the classes', ['class.opening', 'error.noList', 'class.none', 'error.offline', 'library.downloading'], async (s) => {
    s.net.classes = 'wait'; await s.go(LIBRARY); await s.go(CLASS); await s.look();
    for (const classes of ['gone', { body: '[]' }, undefined]) { s.net.classes = classes; await s.go('header .back'); await s.go(LIBRARY); await s.go(CLASS); await s.look(classes === 'gone' ? ALERT : classes ? 'main p' : 'select'); }
    await s.page.locator('select').first().selectOption('list-0'); s.net.pack = 'gone'; await s.go(NEW); await s.look(ALERT); s.net.pack = 'wait'; await s.go(NEW); await s.look('[aria-disabled=true]');
  }],
  ['the camera', ['receive.look', 'receive.denied', 'receive.noCamera', 'receive.reader', 'receive.cameraStopped', 'receive.going', 'receive.lost', 'receive.again', 'receive.got', 'receive.whole', 'receive.open', 'receive.another', 'label.aiTranslated', 'error.damaged', 'receive.https'], async (s) => {
    const CAMERA = 'main .main', AGAIN = 'section > button:not(.main)';
    await s.go(RECEIVE);
    for (const camera of ['NotAllowedError', 'NotFoundError']) { await s.set({ camera }); await s.go(CAMERA); await s.look(ALERT); }
    await s.set({ camera: '', reader: true }); await s.go(CAMERA); await s.look(ALERT); await s.set({ reader: false });
    await s.go(CAMERA); await s.page.waitForFunction(() => window.stream?.active); await s.page.waitForTimeout(100); await s.page.evaluate(() => stream.getVideoTracks()[0].dispatchEvent(new Event('ended'))); await s.look(ALERT);
    await s.go(CAMERA); await s.page.waitForTimeout(100); await s.look(); await s.codes(FIRST.header, ...FIRST.chunks.slice(0, 2)); await s.look();
    await s.page.clock.fastForward(4100); await s.look();
    await s.codes(...SECOND.chunks); await s.look();
    await s.codes(SECOND.header); await s.look('.ok');
    await s.go(AGAIN); await s.codes(BAD.header, ...OTHER.chunks); await s.look(ALERT);
    await s.page.evaluate(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined })); await s.go(CAMERA); await s.look(ALERT);
  }],
  ['a file from another phone', ['receive.tooBig', 'error.notAPack', 'error.unexpected', 'error.full', 'error.notFinished', 'saved.older', 'saved.new', 'label.aiTranslated'], async (s) => {
    await s.go(RECEIVE);
    await s.choose(new Uint8Array(200_001)); await s.look(ALERT);
    await s.set({ file: true }); await s.choose(OLD); await s.look(ALERT); await s.set({ file: false });
    await s.set({ saving: FULL }); await s.choose(OLD); await s.look(ALERT); await s.set({ saving: '' });
    await s.choose([1, 2, 3]); await s.look(ALERT); await s.say('error.notFinished'); await s.choose([1, 2]); await s.look(ALERT); await s.say();
    await s.choose(OLD); await s.receive(TRANSLATED); await s.look();
    await s.go(LIBRARY); await s.go(NEW); await s.page.locator('.home').waitFor(); await s.look();
  }],
  ['passing on a pack', ['send.pause', 'send.codeLabel', 'send.hold', 'send.noDraw', 'error.tooBigForCamera'], async (s) => {
    await s.go(SHARE); await s.go('section > .main'); await s.look('canvas'); await s.go('header .back');
    await s.go(SHARE); await s.page.evaluate(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await s.go('section > .main'); await s.look(ALERT);
    await s.go('header .back'); await s.say('error.tooBigForCamera'); await s.set({ reading: ODD }); await s.page.locator(SHARE).first().click(); await s.look(ALERT);
  }],
  ['a name of your own', ['saved.renameTitle', 'saved.original', 'saved.nickname', 'saved.blank', 'saved.save', 'saved.cancel'], async (s) => { await s.go('.rename'); await s.look('dialog[open]'); }],
  ['the data meter', ['meter.avoided', 'meter.about', 'meter.downloaded', 'meter.byCamera', 'meter.asFile'], async (s) => { await s.go('.home nav button >> nth=1'); await s.look('dl'); }],
  ['favorites', ['saved.place', 'saved.unsaved'], async (s) => {
    await s.go('.star >> nth=0'); await s.go('.star >> nth=1'); await s.page.locator('.grip').first().press('ArrowDown'); await s.look();
    await s.set({ settings: true }); await s.go('.star'); await s.look(ALERT);
  }],
  ['deleting', ['saved.deleteAsk', 'error.notDeleted', 'home.none', 'home.noPacks', 'home.sampleAbout', 'home.addTest', 'home.adding', 'error.packGone'], async (s) => {
    s.yes = true; await s.set({ deleting: ODD }); await s.go('li .delete'); await s.look(ALERT); await s.set({ deleting: '' });
    await s.inStore('packs', 'clear'); await s.go('.open'); await s.look(ALERT);
    await s.go('header .back'); await s.look('.empty'); await s.set({ waiting: true }); await s.go('.starter .main'); await s.look();
  }],
  ['slow lessons', ['lesson.opening', 'quiz.opening', 'play.opening'], async (s) => {
    await s.set({ waiting: true }); await s.go('.open'); await s.look(); await s.set({ waiting: false });
    for (const button of [START, '.pair button', '.pair button >> nth=1']) { await s.home(); await s.go('.open'); await s.page.locator(START).waitFor(); await s.set({ waiting: true }); await s.go(button); await s.look(); }
  }],
  ['a quiz', ['lesson.sourcesNote', 'quiz.left', 'quiz.carryOn', 'quiz.startAgain', 'error.full', 'error.notAChoice', 'saved.tryAgainOf', 'quiz.nothing'], async (s, now) => {
    await s.go('.open'); await s.go('details summary'); await s.look('details[open]'); await s.go(START); await s.set({ reading: ODD }); await s.say('error.notAChoice'); await s.go(reply(0)); await s.look(ALERT); await s.say(); await s.set({ reading: '' });
    await s.go('.back-to-lesson'); await s.go(START); await s.set({ saving: FULL }); await s.go(reply(0)); await s.look('.feedback'); await s.set({ saving: '' });
    await s.home(); await s.go('.open'); await s.go(START); await s.go(reply(0)); await s.go('.feedback + .main'); await s.go('.back-to-lesson'); await s.go(START); await s.look();
    await s.page.clock.setSystemTime(new Date(now.getTime() + 26 * 3_600_000)); await s.home(); await s.look(); await s.inStore('progress', 'clear'); await s.go('.open + button'); await s.look();
  }],
  ['active recall', ['recall.empty', 'recall.none', 'recall.missed', 'recall.sameAgain', 'recall.onlyQuiz', 'error.full'], async (s) => {
    await s.receive(TWO); await s.go('li:has-text("ორი") .open'); await s.go('.pair button'); await s.look(); await s.go('header .back');
    await s.receive(MEMORY); await s.go('li:has-text("მეხსიერება") .open'); await s.go('.pair button');
    await s.go('.write .main'); await s.look(); await s.page.locator('#typed').fill('ლურჯი'); await s.go('.write .main'); await s.look('.marks');
    await s.go('.marks button >> nth=2'); await s.look('.note');
    await s.set({ saving: FULL }); await s.go('.write .pair button >> nth=1'); await s.go(reply(1)); await s.look('.feedback'); await s.set({ saving: '' }); await s.go('.feedback + .main');
    await s.go('.write .pair button >> nth=1'); await s.go(reply(0)); await s.go('.feedback + .main'); await s.look('.result');
  }],
  ['the game', ['game.noPoints', 'error.full', 'game.perfect', 'game.bestSoFar', 'game.practice', 'game.most', 'play.noQuestions'], async (s, now) => {
    const GAME = '.pair button >> nth=1', turn = async (n) => { await s.go(reply(n)); await s.go('.sure button'); };
    await s.go('.open'); await s.go(GAME); await s.go('.start .main'); await s.set({ saving: FULL }); await turn(0); await s.look('.feedback'); await s.set({ saving: '' });
    await s.go('.back-to-lesson'); await s.go(GAME); await s.go('.start .main'); await turn(1); await s.go('.back-to-lesson'); await s.go(GAME); await s.look('.start');
    await s.page.clock.setSystemTime(new Date(now.getTime() + 26 * 3_600_000)); await s.go('.back-to-lesson'); await s.go(GAME); await s.go('.start .main'); for (let i = 0; i < 3; i++) { await turn(1); await s.go('.feedback + .main'); } await s.look('.result .total'); await s.go('.result .main'); await s.page.locator('.start .main, .score').first().waitFor(); await s.look();
    await s.go('.back-to-lesson'); await s.go(GAME); await s.look('.start'); await s.go('.back-to-lesson'); await s.page.locator(START).waitFor(); await s.empty(); await s.go(GAME); await s.look();
  }],
  ['sending a pack to the public library', [...UPLOAD, 'make.curriculum', 'make.class', 'make.right', 'label.student', 'label.anyLevel'], async (s) => {
    const SEND = 'section > .main', says = async (answer) => { s.net.upload = answer; await s.go(SEND); await s.look(answer === 'wait' ? '.main[aria-disabled=true]' : ALERT); };
    await s.draft({ curriculum: W, lesson: many(2, { heading: W, body: W }), questions: [question({ explanation: W }), question()] }); await s.go('.on-device button'); await s.go('li button:not(.delete)'); await s.go('.finish .main'); await s.look('.offer button');
    await s.go('.offer button'); await s.look('.everything'); await says(); await s.go('input[type=checkbox]');
    for (const code of ['known', 'full', 'busy', 'not-ours']) await says({ json: { code } });
    await says('wait'); await s.page.clock.fastForward(90_000); await s.look(ALERT); // it gives up, and they can try again
    s.net.upload = { json: { code: 'saved' } }; await s.go(SEND); await s.look('.ok');
    await s.draft({ class: W }); await s.go('header .back'); await s.go('.on-device button'); await s.go('li button:not(.delete)'); await s.go('.finish .main'); await s.go('.offer button'); await s.look('.everything'); // with a class there is no “Any level”
  }, { open: true }],
  ['reporting a pack', REPORT, async (s) => {
    const SEND = 'section > .main', says = async (answer) => { s.net.upload = answer; await s.go(SEND); await s.look(ALERT); };
    await s.go(LIBRARY); await s.page.locator(NEW).first().waitFor(); await s.look('main > p > button'); await s.go('main > p > button'); await s.look('select'); await says();
    await s.page.locator('select').selectOption({ index: 1 }); await s.go('input[type=radio] >> nth=1'); await s.look('.chosen');
    for (const code of ['unknown-pack', 'full', 'busy']) await says({ json: { code } });
    await says('gone'); s.net.upload = { json: { code: 'reported' } }; await s.go(SEND); await s.look('.ok');
  }, { open: true }],
  ['a pack to finish', ['make.curriculum', 'make.class', 'make.noTitle', 'make.deleteSure', 'make.removeSection', 'make.removeSure', 'error.draftGone', 'error.full', 'error.tooLong', ...Object.keys(WRONG), 'label.student', 'label.anyLevel'], async (s) => {
    const CONTINUE = 'li button:not(.delete)', BACK = 'section.form > button', LIST = 'section:not(.form) > .main';
    const { draft } = s;
    await draft({ title: '', lesson: many(2, { heading: W, body: W }) }); await s.go('.on-device button'); await s.look(CONTINUE); await s.go('li .delete');
    await s.go(CONTINUE); await s.go('details summary'); await s.look('fieldset .delete'); await s.go('fieldset .delete');
    await s.set({ saving: FULL }); await s.page.locator('form input, .form input').first().fill(W); await s.look(ALERT); await s.set({ saving: '' });
    for (const part of Object.values(WRONG)) { await draft(part); await s.go(BACK); await s.go(CONTINUE); await s.go('.finish .main'); await s.look(ALERT); }
    await s.go(BACK); await s.page.locator(CONTINUE).waitFor(); await s.inStore('drafts', 'clear'); await s.go(CONTINUE); await s.look(ALERT);
    await draft({}); await s.go('header .back'); await s.go('.on-device button'); await s.go(CONTINUE); await s.go('.finish .main'); await s.page.locator('.steps').waitFor(); await s.go('header .back'); await s.look(); await s.go(`li:has-text("${W}") .open`); await s.look(START);
  }],
];

// `note` gets what does not fit, and where. Gives back the phrases it saw, and the scenes that did not show theirs.
// `open` is the app with uploads open. The scenes with that word use it. No other scene may show a word of those screens.
export async function messages({ browser, site, open, locale, now, slower, note }) {
  const seen = new Set(), missed = [], errors = [], only = process.env.SCENE;
  for (const [name, shows, way, { iPhone, ...how } = {}] of SCENES) {
    if (only && !name.includes(only)) continue;
    const context = await browser.newContext({ locale, viewport: { width: 320, height: 640 }, serviceWorkers: 'block', ...(iPhone && { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }) });
    const page = await context.newPage(), here = new Set(), net = {};
    page.setDefaultTimeout(8000);
    await page.clock.install({ time: now });
    await page.addInitScript(breakable, how);
    await page.route(/\/packs\/|\/assets\/(it|index|rest)-|\/upload$/, (route) => {
      const url = route.request().url(), what = net[/upload$/.test(url) ? 'upload' : /index\.json/.test(url) ? 'list' : /curricula/.test(url) ? 'classes' : /assets\/it-/.test(url) ? 'words' : /assets\/index-/.test(url) ? 'app' : /assets/.test(url) ? 'rest' : 'pack'];
      return what === 'wait' ? undefined : what === 'gone' ? route.abort() : what ? route.fulfill(what) : route.continue();
    });
    if (slower > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slower });
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message || e}`));
    let last = 'the first screen', step = 0;
    const see = (text) => { for (const phrase of marksIn(text)) { seen.add(phrase); here.add(phrase); } };
    const s = {
      page, net, code: locale.slice(0, 2), yes: false,
      // Not before the app has read what is saved, because a scene that breaks something earlier would break that too.
      home: async () => { await page.goto(how.open ? open : site); await page.locator(`html[lang=${s.code}] .home${how.opening === 'waiting' ? '' : ':not(.waiting)'}`).waitFor(); await calm(page); },
      go: async (at) => { last = at; step++; await press(page, at); await calm(page); },
      look: async (at) => { if (at) await page.locator(at).first().waitFor(); await calm(page); const { found, shown, waits } = await inspect(page, W, Object.keys(WAITING)); see(shown); note(found, waits, `${name}, after ${last}`); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${locale}-${name.replace(/ /g, '-')}-${++step}.png`, fullPage: true }); },
      set: (what) => page.evaluate((what) => { Object.assign(broken, what); }, what),
      say: (key, values = {}) => page.evaluate((say) => { window.say = say; }, key && [key, values]),
      codes: async (...codes) => { await page.evaluate((next) => { codes.push(...next); }, codes); await page.waitForFunction(() => !codes.length); await page.waitForTimeout(60); },
      choose: (bytes) => page.locator('input[type=file]').setInputFiles(file(bytes)),
      receive: async (bytes) => { await s.go(RECEIVE); await s.choose(bytes); await page.locator('.home li').first().waitFor(); },
      inStore: (store, what, ...values) => page.evaluate(([store, what, values]) => new Promise((done, fail) => {
        const open = indexedDB.open('studypack'); open.onerror = fail;
        open.onsuccess = () => { const work = open.result.transaction(store, 'readwrite'); work.objectStore(store)[what](...values); work.oncomplete = () => { open.result.close(); done(); }; work.onerror = fail; };
      }), [store, what, values]),
      // A pack that the student is still writing.
      draft: async (part) => { await s.inStore('drafts', 'clear'); await s.inStore('drafts', 'put', { id: 'draft-1', savedAt: await page.evaluate(() => Date.now()), draft: { title: W, subject: W, language: s.code, lesson: [{ heading: W, body: W }], questions: [question()], ...part } }); },
      // The same pack, but with no questions, as if another window had saved it.
      empty: () => page.evaluate((bytes) => new Promise((done) => {
        const open = indexedDB.open('studypack');
        open.onsuccess = () => { const work = open.result.transaction('packs', 'readwrite'), packs = work.objectStore('packs'), rows = packs.getAll(); rows.onsuccess = () => { for (const row of rows.result) packs.put({ ...row, bytes: new Uint8Array(bytes) }); }; work.oncomplete = () => { open.result.close(); done(); }; };
      }), [...zip('percentages', 'პროცენტები', { questions: [] })]),
    };
    page.on('dialog', async (d) => { see(d.message()); await (s.yes ? d.accept() : d.dismiss()); });
    let stopped = '';
    try { await s.home(); await way(s, now); } catch (e) { stopped = ` It stopped after "${last}": ${e.message.split('\n')[0]}`; }
    const not = shows.filter((p) => !here.has(p)), early = how.open ? [] : [...here].filter((p) => CLOSED.has(p));
    if (early.length) missed.push(`${name}: uploads are closed, but it showed ${early.join(', ')}.`);
    if (stopped || not.length) missed.push(`${name}:${not.length ? ` not shown: ${not.join(', ')}.` : ''}${stopped}`);
    await context.close();
  }
  return { seen, missed, errors };
}
for (const phrase of [...SCENES.flatMap(([, shows]) => shows), ...Object.keys(NEVER)]) if (!PHRASES.includes(phrase)) throw new Error(`There is no phrase ${phrase} in src/text/en.ts any more, so take it out of messages.mjs.`);
