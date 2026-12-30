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
| `src/App.tsx`, `src/screens/`, `src/style.css` | `src/engine.ts`, `src/packs/`, `src/storage/`, `src/quiz/`, `src/share/`, `content/`, `scripts/`, `tests/` |

Need something new from `src/engine.ts`? Ask, so its shape is agreed before either side builds on it.

## What works today

| Call | Today |
|---|---|
| `listPacks` `openPack` `savePack` `deletePack` `storageIsSafe` | Works |
| `getPackFile` `makeFrames` `playlist` `Receiver` | Works |
| `addSamplePack` | Works |
| `getLibrary` `downloadPack` | Works |
| `startRound` `answer` | Works |
| `getMeter` | Works |

## How to use it

Every call returns a promise. If one fails, show `error.message` to the student as it is.

```tsx
import { useEffect, useState } from 'react';
import { addSamplePack, answer, deletePack, downloadPack, getLibrary, getMeter, getPackFile, listPacks, openPack, savePack, startRound } from './engine';
import type { AnswerResult, LibraryEntry, Meter, Pack, PackSummary, Round } from './engine';

// The list of packs, newest first
export function PackList({ onOpen }: { onOpen: (id: string) => void }) {
  const [packs, setPacks] = useState<PackSummary[]>([]);
  const [error, setError] = useState('');
  const load = () => listPacks().then(setPacks, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  return <>
    {error && <p role="alert">{error}</p>}
    <ul>{packs.map((p) => <li key={p.id}>
      <button onClick={() => onOpen(p.id)}>{p.title}</button>
      {p.subject}, {p.level}, {p.questions} questions, {(p.size / 1024).toFixed(1)} KB
      {p.sameIdAsAnother && <small>Edition {p.edition}, saved {new Date(p.savedAt).toLocaleString()}</small>}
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
  useEffect(() => { void getLibrary().then(setList, (e: Error) => setMessage(e.message)); }, []);
  const download = async (entry: LibraryEntry) => {
    setBusy(true); setMessage(`Downloading ${entry.title}…`);
    await downloadPack(entry).then((p) => setMessage(`${p.title} is saved on this phone.`), (e: Error) => setMessage(e.message));
    setBusy(false);
  };
  return <>
    <p role="status">{message}</p>
    {list?.length === 0 && <p>No packs here yet.</p>}
    <ul>{list?.map((p) => <li key={p.id} lang={p.language}>
      {p.title}, {p.subject}, {p.level}, {p.questions} questions, {(p.size / 1024).toFixed(1)} KB
      <button disabled={busy} onClick={() => void download(p)}>Download</button>
    </li>)}</ul>
  </>;
}

// A lesson. lang and dir make Arabic, Chinese and others read correctly.
export function Lesson({ id }: { id: string }) {
  const [pack, setPack] = useState<Pack | null>(null);
  useEffect(() => { void openPack(id).then(setPack); }, [id]);
  if (!pack) return null;
  return <article lang={pack.language} dir="auto">
    <h1>{pack.title}</h1>
    {pack.lesson.map((s, i) => <section key={i}><h2>{s.heading}</h2><p style={{ whiteSpace: 'pre-line' }}>{s.body}</p></section>)}
  </article>;
}

// Saving: say how the pack arrived, or the data meter cannot count it
export const saveFromCamera = (bytes: Uint8Array) => savePack(bytes, 'camera');
export const saveFromFile = (bytes: Uint8Array) => savePack(bytes, 'file');

// Sending: the list has no file data, so ask for it
export const fileToSend = (id: string) => getPackFile(id); // { bytes, fileName }

// A quiz. `id` is the one from listPacks. Do not use pack.id: two different packs can share that one.
// 'all' asks every question. 'due' asks only missed questions that are ready to try again.
export function Quiz({ id, language, which }: { id: string; language: string; which: 'all' | 'due' }) {
  const [round, setRound] = useState<Round | null>(); // undefined: opening. null: nothing to ask
  const [result, setResult] = useState<AnswerResult>();
  const [error, setError] = useState('');
  const fail = (e: Error) => setError(e.message);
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
        <p lang={language} dir="auto">{result.explanation}</p>
        {result.notSaved && <p>{result.notSaved}</p>}
      </div>
      {result.next
        ? <button onClick={() => { setRound(result.next); setResult(undefined); }}>Next question</button>
        : <p role="status">{result.rightFirstTry} of {round.total} right on the first try</p>}
    </>}
  </>;
}

// The data meter. Only camera packs surely saved data: sending a file may have used some.
export function DataMeter() {
  const [meter, setMeter] = useState<Meter>();
  const [error, setError] = useState('');
  useEffect(() => { void getMeter().then(setMeter, (e: Error) => setError(e.message)); }, []);
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
  if (error) return <p role="alert">{error}</p>;
  return meter ? <dl>
    <dt>Data used by downloads</dt><dd>{kb(meter.downloaded)}</dd>
    <dt>Data saved by camera sharing</dt><dd>{kb(meter.byCamera)}</dd>
    <dt>Opened from files</dt><dd>{kb(meter.asFile)}</dd>
  </dl> : null;
}
```

## Changes the current screens need

- **`App.tsx`** uses the database directly. Switch it to `listPacks` and `deletePack`. Before deleting, say
  that the pack's list of missed questions goes too.
- **`Send.tsx`** needs `getPackFile(id)`, because the list no longer carries the file itself.
- **`Receive.tsx`** should call `savePack(bytes, 'camera')` or `savePack(bytes, 'file')`.
- If `storageIsSafe()` is false, suggest adding the app to the Home Screen.

## How the quiz behaves

- A missed question goes to the end of the round and repeats until it is right. `done` only goes up for a
  right answer, and the score counts first tries only.
- Each answer is saved at once. Closing the app loses the place in the round, not the missed questions.
- A missed question comes back after 1 day, then 3, then 7. `due` in `listPacks` says how many are ready.
- A double tap is safe: the first tap wins. Keep showing the result until the student presses "Next
  question", or the second tap could land on a new question.
- Give `answer` the round exactly as you received it. A copy, such as `{ ...round }`, loses that protection.
- On a full phone an answer is still marked, and `result.notSaved` holds a message to show with it.

## Rules for every screen

- Packs come from strangers. Show their text as plain text only. Never use `dangerouslySetInnerHTML`, and
  never turn pack text into links.
- No fonts, scripts or images from other websites. The app has to work with no internet.
- It must fit a screen 320 pixels wide, and work by keyboard and with a screen reader.
- Moving QR codes flash. Keep the warning, the pause button and "Send as a file".

## Good to know

- With `npm run dev` the header always says "Saving for offline…". To test offline mode, run
  `npm run build`, then `npm run preview`.
- The sample pack is simple sums, written for testing. For now every phone has it. It comes out when the real library goes online.
- `npm run dev` makes the library from the files in `content/`. Restart it after changing one.
- With `npm run build` the library is empty until a person has checked some questions, so the screen needs
  an "empty" message.
