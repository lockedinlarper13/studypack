# Guide for the front end

You build the screens. Everything behind them is in one file: `src/engine.ts`. Import from there and
nowhere else, and you never need to read the back-end code.

## Set up once

1. Accept the invitation to the GitHub repository.
2. Copy it to your computer with [GitHub Desktop](https://desktop.github.com): File > Clone repository.
3. Install [Node.js](https://nodejs.org), version 22 or newer.
4. In the ChatGPT desktop app, open Codex and choose the folder you just copied. It reads `AGENTS.md`
   by itself, so it already knows the team's rules.
5. In a terminal in that folder, run `npm install`, then `npm run dev`. Open the address it prints.

## Each time you work

1. In GitHub Desktop, switch to `main` and press **Pull** to get the newest version.
2. Make a new branch named after the job, such as `screens-lesson`.
3. Work, then run `npm test` and `npm run build`. Both must pass.
4. Commit, push, and open a pull request. Merge it when the check turns green.

Keep each branch small and merge it the same day if you can. Whatever is on `main` is the live website.

## Who owns what

| Front end | Back end |
|---|---|
| `src/App.tsx`, `src/screens/`, `src/style.css`, the screens' words in `src/text/en.ts` | `src/engine.ts`, the rest of `src/text/`, `src/packs/`, `src/storage/`, `src/quiz/`, `src/share/`, `content/`, `scripts/`, `tests/` |

Need something new from `src/engine.ts`? Ask, so its shape is agreed before either side builds on it.

## Keep the first visit fast

Many students have a cheap phone and slow internet. On slow 3G, every extra 50 KB is about one more second of waiting.

- A new screen that nobody needs before their first tap goes in `src/screens/rest.ts`, with one more name at the end of
  `src/screens/later.tsx`. Then import it from `./screens/later`. It loads right after the home screen, and works offline.
- The top bar is drawn twice: first by `index.html`, while the app is still on its way, then by `App.tsx`. If you change
  one, change the other. `node tests/e2e/start.mjs` fails when they differ.
- To see what a change costs, run `npm run build`, then `PART=first node tests/e2e/speed.mjs`. It takes about five minutes.
  It pretends to be a slow phone, so use it to compare two versions, not to say how fast a real phone is.

## What works today

| Call | Today |
|---|---|
| `listPacks` `openPack` `savePack` `deletePack` `storageIsSafe` | Works |
| `getPackFile` `makeFrames` `playlist` `Receiver` | Works |
| `addSamplePack` | Works |
| `getLanguage` `setLanguage` | Works. The packs follow it. The words on the screens come from `src/text` |
| `getLibrary` `getCurricula` `downloadPack` | Works |
| `getMyClass` `rememberMyClass` | Works. The last course and class chosen in "Find my class". See the notes on `getCurricula` |
| `packLabel` `makePack` | Works |
| `newDraftId` `saveDraft` `listDrafts` `openDraft` `deleteDraft` | Works |
| `savedRound` `startRound` `answer` | Works |
| `startRecall` `answerRecall` `markRecall` `recallChoices` | Works |
| `startGame` `playGame` | Works |
| `getMeter` | Works |

## How to use it

Every call returns a promise. If one fails, show `messageFor(error)` from `src/text`, never `error.message`. For our own
errors it gives the message in the student's language. For anything unexpected, where the browser would speak English, it
gives a plain sentence in their language. `error.code`, such as `'error.packGone'`, says which one it is, if a screen needs to know.

The examples below have their words written in English to keep them short. In the app, every word comes from
`src/text`, as the next section shows.

```tsx
import { useEffect, useState } from 'react';
import {
  addSamplePack, answer, answerRecall, deleteDraft, deletePack, downloadPack, getCurricula, getLanguage, getLibrary, getMeter,
  getPackFile, listDrafts, listPacks, makePack, markRecall, newDraftId, openDraft, openPack, packLabel, playGame, recallChoices,
  savedRound, saveDraft, savePack, setLanguage, startGame, startRecall, startRound,
} from './engine';
import type {
  AnswerResult, Curriculum, DraftSummary, Game, GameResult, LibraryEntry, Meter, Pack, PackDraft, PackSummary, RecallAnswer, RecallRound, Round, SelfMark,
} from './engine';
import { formatCountry, formatDate, formatList, formatSize, LANGUAGES, messageFor } from './text';

// Choosing a language: on the first visit, when getLanguage() is null, and in settings.
// The words on the screen change by themselves. `onChosen` should load every list again.
export function LanguagePicker({ onChosen }: { onChosen: () => void }) {
  return <fieldset><legend>Language</legend>
    {LANGUAGES.map(({ code, name }) => <button key={code} type="button" lang={code} aria-pressed={getLanguage() === code}
      onClick={() => void setLanguage(code).then(onChosen)}>{name}</button>)}
  </fieldset>;
}

// The list of packs, newest first
export function PackList({ onOpen }: { onOpen: (id: string) => void }) {
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [error, setError] = useState('');
  const load = () => listPacks().then(setPacks, (e: unknown) => setError(messageFor(e)));
  useEffect(() => { void load(); }, []);
  return <>
    {error && <p role="alert">{error}</p>}
    <ul>{packs.map((p) => <li key={p.id}>
      <button onClick={() => onOpen(p.id)}>{p.title}</button>
      {p.subject}, {p.level}, {p.questions} questions, {formatSize(p.size)}
      {p.label && <small>{p.label}</small>}
      {p.sameIdAsAnother && <small>Edition {p.edition}, saved {formatDate(p.savedAt)}</small>}
      {p.olderVersion && <small>Older version</small>}
      <button onClick={() => void deletePack(p.id).then(load)}>Delete</button>
    </li>)}</ul>
    <button onClick={() => void addSamplePack().then(load)}>Add the sample pack</button>
  </>;
}

// The library. The list opens offline. Downloading needs internet.
export function Library() {
  const [list, setList] = useState<LibraryEntry[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [forClass, setForClass] = useState(''); // empty: show every class. Do the same for curriculum
  const classes = [...new Set(list?.flatMap((p) => p.class ?? []))].sort();
  const shown = list?.filter((p) => !forClass || p.class === forClass);
  useEffect(() => { void getLibrary().then(setList, (e: unknown) => setMessage(messageFor(e))); }, []);
  const download = async (entry: LibraryEntry) => {
    setBusy(true); setMessage(`Downloading ${entry.title}…`);
    await downloadPack(entry).then((p) => setMessage(`${p.title} is saved on this phone.`), (e: unknown) => setMessage(messageFor(e)));
    setBusy(false);
  };
  return <>
    <p role="status">{message}</p>
    {list?.length === 0 && <p>No packs here yet.</p>}
    {classes.length > 0 && <label>Class <select value={forClass} onChange={(e) => setForClass(e.target.value)}>
      <option value="">All classes</option>
      {classes.map((c) => <option key={c}>{c}</option>)}
    </select></label>}
    <ul>{shown?.map((p) => <li key={p.id}>
      <span lang={p.language} dir="auto">{p.title}, {p.subject}, {p.level}</span>, {p.questions} questions, {formatSize(p.size)}
      {p.label && <small>{p.label}</small>}
      {p.notTranslated && <small>Not in your language yet</small>}
      <button disabled={busy} onClick={() => void download(p)}>Download</button>
    </li>)}</ul>
  </>;
}

// To show "On this phone" for a pack in the library, compare fingerprints: mine.find((m) => m.sha256 === entry.sha256),
// with `mine` from listPacks. Anyone can make a pack with our id, edition and size.

// Finding packs for your own class. Opens offline. `onDownload` is the same as `download` in Library.
export function FindMyClass({ onDownload }: { onDownload: (entry: LibraryEntry) => void }) {
  const [all, setAll] = useState<Curriculum[]>([]);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { void getCurricula().then(setAll, (e: unknown) => setError(messageFor(e))); }, []);
  const curriculum = all.find((c) => c.id === chosen);
  return <>
    {error && <p role="alert">{error}</p>}
    <label>Choose your country and curriculum <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
      <option value="">Choose one</option>
      {all.map((c) => <option key={c.id} value={c.id} lang={c.language}>{formatCountry(c.country, c.place)}: {c.name}</option>)}
    </select></label>
    {curriculum?.courses.map((course) => <section key={course.id}>
      <h3 lang={curriculum.language}>{course.name}</h3>
      <ul>{course.packs.map((p) => <li key={p.id}>
        <span lang={p.language} dir="auto">{p.title}</span>, {p.questions} questions, {formatSize(p.size)}
        {p.label && <small>{p.label}</small>}
        {p.notTranslated && <small>Not in your language yet</small>}
        <small>{course.full.includes(p.id) ? 'Covers this topic' : 'Covers part of this topic'}</small>
        <button aria-label={`Download ${p.title}`} onClick={() => onDownload(p)}>Download</button>
      </li>)}</ul>
    </section>)}
    {curriculum && <small>Nobody at the exam board or ministry has approved these packs.</small>}
    {curriculum?.board && <small>Study Pack is not connected with {curriculum.board}.</small>}
    {curriculum?.notice && <small>{curriculum.notice}</small>}
  </>;
}

// A lesson. lang and dir make Arabic, Chinese and others read correctly.
export function Lesson({ id }: { id: string }) {
  const [pack, setPack] = useState<Pack | null>(null);
  useEffect(() => { void openPack(id).then(setPack); }, [id]);
  if (!pack) return null;
  return <article lang={pack.language} dir="auto">
    <h1>{pack.title}</h1>
    {packLabel(pack) && <p>{packLabel(pack)}</p>}
    {pack.lesson.map((s, i) => <section key={i}><h2>{s.heading}</h2><p style={{ whiteSpace: 'pre-line' }}>{s.body}</p></section>)}
  </article>;
}

// Making a pack. Every change is saved as a draft, so a student can stop and come back later.
const PACK_LANGUAGES = ['ar', 'bn', 'de', 'en', 'es', 'fr', 'hi', 'id', 'it', 'pt', 'ru', 'sw', 'tr', 'ur', 'vi', 'zh'];
const nameOf = (code: string) => new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code; // in its own language
const emptyDraft: PackDraft = { title: '', subject: '', lesson: [{ heading: '', body: '' }], questions: [{ prompt: '', choices: ['', '', '', ''] }] };
export function PackForm({ id, start, onMade }: { id: string; start: PackDraft; onMade: (packId: string) => void }) {
  const [draft, setDraft] = useState(start);
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  const change = (part: Partial<PackDraft>) => {
    const next = { ...draft, ...part };
    setDraft(next);
    void saveDraft(id, next).then(() => setError(''), fail);
  };
  const section = (at: number, part: object) => change({ lesson: draft.lesson.map((s, i) => i === at ? { ...s, ...part } : s) });
  const question = (at: number, part: object) => change({ questions: draft.questions.map((q, i) => i === at ? { ...q, ...part } : q) });
  const box = (label: string, value: string | undefined, set: (text: string) => void) =>
    <label>{label} <input dir="auto" value={value ?? ''} onChange={(e) => set(e.target.value)} /></label>;
  return <>
    <p>Don’t put names or phone numbers in a pack. Anyone who gets it can read it.</p>
    {box('Title', draft.title, (title) => change({ title }))}
    {box('Subject', draft.subject, (subject) => change({ subject }))}
    <label>Language of the pack <select value={draft.language ?? ''} onChange={(e) => change({ language: e.target.value || undefined })}>
      <option value="">The same as the app</option>
      {[...new Set([...PACK_LANGUAGES, draft.language ?? 'en'])].map((code) => <option key={code} value={code} lang={code}>{nameOf(code)}</option>)}
    </select></label>
    {box('Curriculum (optional)', draft.curriculum, (curriculum) => change({ curriculum }))}
    {box('Class (optional)', draft.class, (forClass) => change({ class: forClass }))}
    {draft.lesson.map((s, i) => <fieldset key={i}><legend>Section {i + 1}</legend>
      {box('Heading', s.heading, (heading) => section(i, { heading }))}
      <label>Text <textarea dir="auto" value={s.body} onChange={(e) => section(i, { body: e.target.value })} /></label>
    </fieldset>)}
    <button onClick={() => change({ lesson: [...draft.lesson, ...emptyDraft.lesson] })}>Add a section</button>
    {draft.questions.map((q, i) => <fieldset key={i}><legend>Question {i + 1}</legend>
      {box('Question', q.prompt, (prompt) => question(i, { prompt }))}
      {q.choices.map((text, c) => <div key={c}>
        {box(`Choice ${c + 1}`, text, (now) => question(i, { choices: q.choices.map((old, k) => k === c ? now : old) }))}
        <label><input type="radio" name={`right-${i}`} checked={q.answer === c} onChange={() => question(i, { answer: c })} /> Choice {c + 1} is right</label>
      </div>)}
      {box('Why is it right? (optional)', q.explanation, (explanation) => question(i, { explanation }))}
    </fieldset>)}
    <button onClick={() => change({ questions: [...draft.questions, ...emptyDraft.questions] })}>Add a question</button>
    {error && <p role="alert">{error}</p>}
    <button onClick={() => void makePack(draft, id).then((p) => onMade(p.id), fail)}>Make the pack</button>
  </>;
}
// Unfinished packs, newest first, and the button that starts a new one
export function Drafts({ onOpen }: { onOpen: (id: string, start: PackDraft) => void }) {
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  const load = () => listDrafts().then(setDrafts, fail);
  useEffect(() => { void load(); }, []);
  return <>
    {error && <p role="alert">{error}</p>}
    <button onClick={() => onOpen(newDraftId(), emptyDraft)}>Make a new pack</button>
    <ul>{drafts.map((d) => <li key={d.id}>
      <button onClick={() => void openDraft(d.id).then((start) => onOpen(d.id, start), fail)}><bdi>{d.title || 'No title yet'}</bdi></button>
      <button onClick={() => void deleteDraft(d.id).then(load, fail)}>Delete</button>
    </li>)}</ul>
  </>;
}
// The whole page. The key matters: without it, opening a second draft keeps showing the first, and saves it over the second.
export function MakePack({ onMade }: { onMade: (packId: string) => void }) {
  const [open, setOpen] = useState<{ id: string; start: PackDraft }>();
  if (!open) return <Drafts onOpen={(id, start) => setOpen({ id, start })} />;
  return <>
    <button onClick={() => setOpen(undefined)}>Back to my drafts</button>
    <PackForm key={open.id} id={open.id} start={open.start} onMade={onMade} />
  </>;
}
// The smallest draft that works. `answer` is the number of the right choice, and 0 is the first one.
export const smallest: PackDraft = {
  title: 'Cells', subject: 'Biology',
  lesson: [{ heading: 'What a cell is', body: 'The smallest living part of a plant or animal.' }],
  questions: [{ prompt: 'Is a cell alive?', choices: ['Yes', 'No'], answer: 0 }], // may be an empty list
};

// Saving: say how the pack arrived, or the data meter cannot count it
export const saveFromCamera = (bytes: Uint8Array) => savePack(bytes, 'camera');
export const saveFromFile = (bytes: Uint8Array) => savePack(bytes, 'file');

// Sending: the list has no file data, so ask for it
export const fileToSend = (id: string) => getPackFile(id); // { bytes, fileName }

// A quiz. `id` is the one from listPacks. Do not use pack.id: two different packs can share that one.
// 'all' asks every question. 'due' asks only missed questions that are ready to try again.
// The place is saved with every answer, because phones close pages when memory is low. So ask for the round they left
// first, and offer to carry on or start again. This example always starts again. src/screens/Quiz.tsx shows both.
export const leftInTheMiddle = (id: string) => savedRound(id, 'all'); // null: start a new one with startRound
export function Quiz({ id, language, which }: { id: string; language: string; which: 'all' | 'due' }) {
  const [round, setRound] = useState<Round | null>(); // undefined: opening. null: nothing to ask
  const [result, setResult] = useState<AnswerResult>();
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  useEffect(() => { void startRound(id, which).then(setRound, fail); }, [id, which]);
  const choose = (choice: number) => {
    if (round && !result) void answer(round, choice).then((r) => { setError(''); setResult(r); }, fail);
  };
  return <>
    {error && <p role="alert">{error}</p>}
    {round === null && <p role="status">Nothing to ask right now.</p>}
    {round && <>
      <p>{round.done} of {round.total} done</p>
      <h1 lang={language} dir="auto">{round.question.prompt}</h1>
      {round.question.choices.map((text, i) =>
        <button key={i} lang={language} dir="auto" aria-disabled={!!result} onClick={() => choose(i)}>{text}</button>)}
    </>}
    {round && result && <>
      <div role="status">
        <strong>{result.correct ? 'Correct' : <>The answer is <bdi>{round.question.choices[result.rightChoice]}</bdi></>}</strong>
        {result.explanation && <p lang={language} dir="auto">{result.explanation}</p>}
        {result.notSaved && <p>{result.notSaved}</p>}
      </div>
      {result.next
        ? <button onClick={() => { setRound(result.next); setResult(undefined); }}>Next question</button>
        : <p role="status">{result.rightFirstTry} of {round.total} right on the first try</p>}
    </>}
  </>;
}

// Active recall. The student types an answer before seeing any choices.
export function Recall({ id, language, which }: { id: string; language: string; which: 'all' | 'due' }) {
  const [round, setRound] = useState<RecallRound | null>(); // undefined: opening. null: nothing to ask
  const [typed, setTyped] = useState('');
  const [choices, setChoices] = useState<string[]>();
  const [result, setResult] = useState<RecallAnswer>();
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  useEffect(() => { void startRecall(id, which).then(setRound, fail); }, [id, which]);
  const show = (r: RecallAnswer) => { setError(''); setResult(r); };
  const send = (text: string) => { if (round && !result) void answerRecall(round, text).then(show, fail); };
  const say = (said: SelfMark) => { if (round) void markRecall(round, said).then(show, fail); };
  const goOn = (next: RecallRound) => { setRound(next); setResult(undefined); setTyped(''); setChoices(undefined); };
  return <>
    {error && <p role="alert">{error}</p>}
    {round === null && <p role="status">Nothing to ask here without choices. Try the quiz.</p>}
    {round && <form onSubmit={(e) => { e.preventDefault(); send(typed); }}>
      <p>{round.done} of {round.total} done</p>
      {round.leftOut > 0 && <p>Left out, because they need their choices: {round.leftOut}. The quiz has them.</p>}
      <h1 lang={language} dir="auto">{round.question.prompt}</h1>
      <label>Your answer <input lang={language} dir="auto" autoComplete="off" readOnly={!!result} value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
      {!result && <>
        <button type="submit">Check</button>
        <button type="button" onClick={() => send('')}>I don’t know</button>
        {!choices && <button type="button" onClick={() => void recallChoices(round).then(setChoices, fail)}>Show the choices</button>}
        {choices?.map((text, i) => <button key={i} type="button" lang={language} dir="auto" onClick={() => send(text)}>{text}</button>)}
      </>}
    </form>}
    {round && result && <>
      <div role="status">
        <strong>{result.verdict === 'right' ? 'Correct' : result.verdict === 'partly' && choices ? 'Right, with the choices. It comes back once without them.' : <>The answer: <bdi lang={language}>{result.rightAnswer}</bdi></>}</strong>
        {result.verdict === 'unsure' && <p>You wrote: <bdi lang={language}>{typed}</bdi></p>}
        {result.verdict === 'unsure' && result.missed.length > 0 && <p>Words you didn’t use: <bdi lang={language}>{formatList(result.missed, language)}</bdi></p>}
        {result.explanation && <p lang={language} dir="auto">{result.explanation}</p>}
        {result.verdict !== 'unsure' && result.notSaved && <p>{result.notSaved}</p>}
      </div>
      {result.verdict === 'unsure'
        ? <fieldset><legend>Did you have it?</legend>
            <button onClick={() => say('yes')}>I had it</button>
            <button onClick={() => say('partly')}>Partly</button>
            <button onClick={() => say('no')}>Not yet</button>
          </fieldset>
        : result.next
          ? <button onClick={() => goOn(result.next!)}>Next question</button>
          : <p role="status">{result.rightFirstTry} of {round.total} right on the first try</p>}
    </>}
  </>;
}

// The game. The student picks a choice, then says how sure they are. Only then do they see the answer.
export function GameScreen({ id, language }: { id: string; language: string }) {
  const [game, setGame] = useState<Game | null>();
  const [picked, setPicked] = useState<number>();
  const [result, setResult] = useState<GameResult>();
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(messageFor(e));
  const start = () => { setResult(undefined); setPicked(undefined); void startGame(id).then(setGame, fail); };
  useEffect(start, [id]);
  const say = (sure: boolean) => {
    if (game && picked !== undefined && !result) void playGame(game, picked, sure).then((r) => { setError(''); setResult(r); }, fail);
  };
  return <>
    {error && <p role="alert">{error}</p>}
    {game === null && <p role="status">This pack has no questions.</p>}
    {game && <>
      <p>Points: {(result ?? game).points} of {game.most} · Best: {game.best} · {game.done + (result && !result.comesBack ? 1 : 0)} of {game.total} known</p>
      {game.again && <p>This one came back. No points this time.</p>}
      <h1 lang={language} dir="auto">{game.question.prompt}</h1>
      {game.question.choices.map((text, i) =>
        <button key={i} lang={language} dir="auto" aria-pressed={picked === i} aria-disabled={!!result} onClick={() => { if (!result) setPicked(i); }}>{text}</button>)}
      {picked !== undefined && !result && <fieldset><legend>How sure are you?</legend>
        <button onClick={() => say(true)}>Sure</button>
        <button onClick={() => say(false)}>Not sure</button>
      </fieldset>}
    </>}
    {game && result && <>
      <div role="status">
        <strong>{result.correct ? 'Correct!' : <>The answer is <bdi lang={language}>{game.question.choices[result.rightChoice]}</bdi></>}</strong>
        {!game.again && <p>Points: +{result.earned}</p>}
        {result.explanation && <p lang={language} dir="auto">{result.explanation}</p>}
        {result.comesBack && <p>It comes back later, so you can be sure.</p>}
        {result.notSaved && <p>{result.notSaved}</p>}
        {!result.next && <p>You know every question! {result.points} of {game.most} points.{result.newBest && ' New best!'}</p>}
      </div>
      {result.next
        ? <button onClick={() => { setGame(result.next); setResult(undefined); setPicked(undefined); }}>Next question</button>
        : <button onClick={start}>Play again</button>}
    </>}
  </>;
}

// The data meter. Only camera packs surely saved data: sending a file may have used some.
export function DataMeter() {
  const [meter, setMeter] = useState<Meter>();
  const [error, setError] = useState('');
  useEffect(() => { void getMeter().then(setMeter, (e: unknown) => setError(messageFor(e))); }, []);
  if (error) return <p role="alert">{error}</p>;
  return meter ? <dl>
    <dt>Data used by downloads</dt><dd>{formatSize(meter.downloaded)}</dd>
    <dt>Data saved by camera sharing</dt><dd>{formatSize(meter.byCamera)}</dd>
    <dt>Opened from files</dt><dd>{formatSize(meter.asFile)}</dd>
  </dl> : null;
}
```

### Active recall and the game are already screens

`src/screens/Recall.tsx` and `src/screens/Game.tsx` work and are tested. `Lesson.tsx` opens them, under the quiz button.
`id` is the one from `listPacks`, and `back` is what "Back to lesson" does. `look` opens the pack again, in case another
window has put a different one in its place:

```tsx
<Recall id={id} pack={pack} look={look} back={back} />
<Game id={id} pack={pack} look={look} back={back} />
```

In the quiz, active recall and the game, taps do nothing for 400 ms after a new screen is drawn, so a double tap cannot
answer for the student, even on a slow phone (`useCalm` in `src/screens/play.ts`). A new screen with buttons of its own
needs it too: give it everything that makes new buttons appear. A test that taps quickly has to wait: use `press` in
`tests/e2e/taps.mjs`, or move the page's clock on, as `play.mjs` does.

A pack with no questions needs no button for them. Their styles are in one block at the end of `src/style.css`.

## The words on the screen

Every word the app shows is in `src/text/en.ts`, and in one file like it for each other language. Never write words
for the student straight into a screen.

```ts
// src/text/en.ts
'home.title': 'My packs',
'receive.pieces': '{got} of {total} pieces',
'home.questions': { one: '{n} question', other: '{n} questions' },
```

```ts
// In a screen
import { useText } from '../text';
const t = useText();
t('home.title');
t('receive.pieces', { got: 3, total: 12 });
t('home.questions', { n: 6 });
```

- A wrong key or a missing value fails `npm run build`. A word that is not
  translated yet fails the build too, and `npm test` lists what is missing.
- **Anything counted** needs `one` and `other`, and its number is called `n`. Some languages have more forms than
  English, and the other files have them.
- Give numbers as numbers, not text. They are written the way the language writes them: 1,234 or 1.234.
- **Sizes, dates, lists and errors** have their own functions in `src/text`, because the browser would write them in its
  own language:

  | Instead of | Use |
  |---|---|
  | `(p.size / 1024).toFixed(1) + ' KB'` | `formatSize(p.size)` |
  | `new Date(p.savedAt).toLocaleString()` | `formatDate(p.savedAt)` |
  | `missed.join(', ')` | `formatList(missed, language)`, with the pack's language |
  | `error.message` | `messageFor(error)` |

- Words that only a screen reader says count too: `aria-label`, `alt`, `title` and `placeholder`. So do the questions in
  `confirm()`.
- Keep a sentence in one piece. Do not build one from two words, because the order changes between languages. If part of
  a line is bold, make it two keys.
- When the student changes language, every screen that uses `useText` is drawn again. Nothing needs reloading, except
  the lists of packs.
- Words in Spanish or Hindi are often longer than in English, so leave room, and check at 320 pixels.
- For right-to-left languages later, use `margin-inline-start` and `text-align: start` in CSS, not left and right.
- A pack's own text is not in the app's language. Put `lang={p.language} dir="auto"` on it, and only on it.
- To add a language: write its file, then add one line to `LANGUAGES` in `src/text/words.ts`.

Two tests look for words that are not translated:

- `npm test` reads the code of every screen and names each file, line and word that is written straight into it. It also names
  `<input type="file">` and `required`, because the browser writes its own words there. Hide the file input, and open it from
  a button with a word from `src/text`. Screens that
  are not finished yet are in the list `WAITING` in `tests/leaks.test.ts`. When a screen is clean, the test fails until its
  name is taken off the list, and then it can never slip back. A new screen has to be clean from the start.
- `node tests/e2e/leaks.mjs` builds the app with two made-up languages, one with very long words and one written right to
  left. It presses every button and causes every error, and lists each English word, each plain number, and everything that
  does not fit in 320 pixels, at the usual text size, one and a half times that, and twice that. It is part of
  `npm run test:browser`.
  - It looks at every screen in wide letters too. Each computer and phone has its own letters, and on GitHub's Linux a word is
    up to a quarter wider than on a Mac. Leave room for that. A test of your own can do the same with `letters(page, 'wide')`
    from `tests/e2e/letters.mjs`.
  - **A new phrase in `src/text` has to be on some screen.** If the test says that it was on none, add the way to it in
    `tests/e2e/messages.mjs`, or take the phrase out.
  - What does not fit yet at twice the text size is in the list `WAITING` in `tests/e2e/made-up.mjs`. Once it fits, the test
    fails until it is taken off the list.
  - Give text its size in `rem`, not in `px`. A student can set bigger text in their browser, and `px` does not grow with it.
  - Rules for large text on a narrow screen go at the end of `src/style.css`, in `@media (max-width: 15em)`. There, `1em` is
    the text size of the browser, so these rules change nothing at the usual size.

## Changes the current screens need

- **`App.tsx`** uses the database directly. Switch it to `listPacks` and `deletePack`. Before deleting, say
  that the student's progress and best score with this pack go too, and that it cannot be undone.
- **`Send.tsx`** needs `getPackFile(id)`, because the list no longer carries the file itself.
- **`Receive.tsx`** should call `savePack(bytes, 'camera')` or `savePack(bytes, 'file')`.
- **Show the label** wherever a pack is shown: `label` in both lists, and `packLabel(pack)` in a lesson.
- If `storageIsSafe()` is false, suggest adding the app to the Home Screen.

## Labels, classes and the first pack

- Show the label's words exactly as they come. If it is null, show nothing. Never write "checked" or "safe":
  a pack from another phone could claim anything.
- `curriculum` and `class` are often missing, so a filter must still show those packs under "All".
- A new phone starts with one pack, "Working with percentages". If the student deletes it, it stays deleted, so
  the list still needs an "empty" message.
- Every new phone has that pack, so passing it on to someone changes nothing: they keep one copy, and it moves to
  the top of their list. Use a different pack to test or show sharing.
- To see the first visit again while building, clear the site's data in the browser and reload.

## How the pack maker behaves

The real screens are `src/screens/FindClass.tsx` and `src/screens/MakePack.tsx`. The shorter ones above show the calls.

- Send it everything in the form. It skips rows left empty and removes spare spaces.
- It gives one problem at a time, such as "Mark the right answer for question 3." The numbers match the rows on
  the screen, so number the rows.
- Optional: `curriculum`, `class`, `language`, `explanation`. Without a language it uses the phone's own.
- Keep the form as it is after an error, so nothing typed is lost.
- **Always give `PackForm` a `key`**, as `MakePack` does: `key={id}`. Without it, one draft can be saved over another.
  Do the same for a quiz or lesson that can change to another pack while it is on the screen.
- Ask which language the pack is in. A student may write in Arabic on a phone set to English, and a screen reader
  needs to know.
- Call `newDraftId()` once, when a new form opens. Asking again on every save would make a new draft each time.
- Save on every change, as `PackForm` does, not on a timer. A late timer could bring back a finished draft.
- `makePack(draft, id)` removes the draft once the pack is made. If something needs fixing, the draft stays.
- Drafts stay on this phone and are never shared. Ask before deleting one: it cannot be undone.
- Making the same thing twice keeps one pack. After a change it is a new pack, and the old one stays.
- To fix a finished pack, open it with `openPack` and pass it to `PackForm` as `start`, with a new draft id.
  Offer this only when `pack.madeBy` is `'student'`. Otherwise a pack written with AI would come out labelled
  "Made by a student".
- An explanation may be empty, so leave out its line in the quiz when it is.

## How the quiz behaves

- A missed question goes to the end of the round and repeats until it is right. `done` only goes up for a
  right answer, and the score counts first tries only.
- Each answer is saved at once. Closing the app loses the place in the round, not the missed questions.
- A missed question comes back after 1 day, then 3, then 7. These are calendar days, and a new day starts at 4 in the
  morning. So write "tomorrow", not "in 24 hours". `due` in `listPacks` says how many are ready.
- A double tap is safe: the first tap wins. Keep showing the result until the student presses "Next
  question", or the second tap could land on a new question.
- Give `answer` the round exactly as you received it. A copy, such as `{ ...round }`, loses that protection.
- On a full phone an answer is still marked, and `result.notSaved` holds a message to show with it.
- At the end of a quiz or active recall, `result.tomorrow` is how many missed questions come back tomorrow. Do not work it
  out from the score: in a quiz carried on the next day, a missed question can be ready today, or remembered already.

## How active recall behaves

- It never sends the choices with the question, so a screen cannot show them by mistake.
- **The app marks numbers. The student marks words.** In our test, simple matching called 39 of 66 right answers in
  words wrong, so the app never calls an answer in words wrong, unless it is exactly one of the wrong choices.
- When `verdict` is `'unsure'`, show the right answer next to what the student wrote, and the words in `missed`. Then
  ask "Did you have it?" with three buttons: "I had it", "Partly" and "Not yet". Until the student says, nothing is
  saved. Partly and Not yet both bring the question back.
  Someone who sees the answer, leaves, and gets it right in the quiz a little later has only read it. The app counts that as
  missed, so it comes back tomorrow. You do not have to do anything for this.
- `missed` is a hint, not a mark. The student may have said the same thing in other words, so do not show it in red
  or call it a mistake. It is empty for numbers.
- A number is also left to the student when it could mean two things, or has another unit or no unit.
- An empty answer means "I don't know" and counts as a miss.
- Always offer "Show the choices". Questions such as "Which of these…" are left out, but some can still get
  through, mostly in languages the app does not know. Send the tapped choice to `answerRecall` as it is.
- A right answer after "Show the choices" gives the verdict `'partly'` the first time, and the question comes back once,
  to try from memory. Say "Right, with the choices. It comes back once without them."
- Tell the student how many questions were left out (`leftOut`), and that the quiz has them.
- Misses, days and double taps work as in the quiz. A miss here comes back in the quiz too, and the other way round.

## How the game behaves

- Every question comes in a new order. The student picks a choice, then says "Sure" or "Not sure", and only then sees
  the answer. Send both: `playGame(game, choice, sure)`.
- Right and sure earns 3 points. Right but not sure earns 2. Wrong but not sure earns 1. Wrong and sure earns 0. Explain
  this before the first game. It rewards knowing what you know, so a guess called "Sure" is a bad plan.
- **A question comes back until it is right and sure.** `result.comesBack` says so. Only its first time earns points:
  `game.again` is true when it has come back.
- Nobody can lose, and the game ends when every question is known. There are no lives, no streaks and no timer, on
  purpose. Please do not add them. `docs/backend-design.md`, part 4, says why each rule helps someone remember.
- Everything that was not right and sure is also asked in the quiz the next day. Say so at the end. Coming back
  tomorrow helps more than playing again now.
- **Only the first game of the day can set a best score**, for each pack, by the phone's own date. After it the student has
  just seen every answer. `game.counts` is false for every later game that day. Say so before they tap "Play again", kindly:
  "Playing again today is for practice. Your best score can go up again tomorrow." The first answer starts the day's game,
  so opening the game and leaving costs nothing, and leaving halfway does not give a second chance.
- The best score is kept on this phone for each pack, and saved after every answer. There are no names and no lists
  of other players.

## Rules for every screen

- Packs come from strangers. Show their text as plain text only. Never use `dangerouslySetInnerHTML`, and
  never turn pack text into links.
- No fonts, scripts or images from other websites. The app has to work with no internet.
- It must fit a screen 320 pixels wide, and work by keyboard and with a screen reader.
- Moving QR codes flash. Keep the warning, the pause button and "Send as a file".

## Good to know

- With `npm run dev` the header always says "Saving for offline…". To test offline mode, run
  `npm run build`, then `npm run preview`.
- The sample pack is simple sums, written for testing. For now every phone has it. It stays off the library.
- `npm run dev` makes the library from the files in `content/`. Restart it after changing one.
- The library can be empty, so the screen needs an "empty" message.
- `getLibrary` and `getCurricula` list each pack once, in the student's language. If a pack has no version in it, they
  give the English one with `notTranslated: true`. Say so on the screen. In the library, lessons in the student's
  language come first. In a course they stay in the order to study them.
- When `t` changes, load every list again: put `t` in the list of what your `useEffect` depends on. That covers
  `setLanguage`, and a slow first visit, where the app starts in English and the words arrive later.
- The starter pack changes language too, until the student opens it or deletes it. Every other pack on the phone stays as it is, with its missed questions, so a language can change at any time.
- The page's `lang` and `dir` are set for you. Labels and error messages arrive in the student's language.
- `getCurricula` gives everything in one call: each curriculum, its courses, and each course's packs. Not every pack
  is in a course, so keep a way to see the whole library too.
- `course.full` holds the ids of the packs that cover their whole topic. Say "Covers this topic" for those and "Covers
  part of this topic" for the rest. Never say that a pack covers a course. One line on that screen is enough for all
  of them: "Nobody at the exam board or ministry has approved these packs." If a curriculum has a
  `board`, also say that we are not connected with it (`class.notConnected`). If it has a `notice`, show it as it is.
  `formatCountry(c.country, c.place)` gives the country in the student's language.
- "Find my class" opens with the student's last choice. `getMyClass()` gives the two ids, or empty text, and
  `rememberMyClass(curriculum, course)` keeps them. **They are saved on this phone only,** next to the language. They are never
  sent anywhere, and never go into a pack. Two people who share a phone see the same choice. Choosing "Choose one" removes it.
- The lists can change after someone chooses. If the saved course is gone, show "Choose one". If only the class is gone, show
  every class. Neither is an error. If the browser blocks storage, the choice is forgotten when they leave the screen.
