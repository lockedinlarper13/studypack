# Back-end build plan

> **For agentic workers:** use superpowers:executing-plans to work through this task by task.
> Steps use checkboxes for tracking.

**Goal:** the whole back end from the approved design, working offline on a phone.

**Architecture:** plain functions for the rules (`src/packs`, `src/quiz`), one small database layer
(`src/storage`), and one file the screens use (`src/engine.ts`). No server.

**Tech stack:** what is already installed. TypeScript, Vite, Dexie, Zod, fflate, Vitest, Playwright.

**Spec:** [backend-design.md](backend-design.md)

## Global constraints

- Everything works in airplane mode after the first visit. No outside scripts, fonts or images.
- No new packages without asking.
- Screens belong to the teammate. Back-end tasks do not edit `src/App.tsx`, `src/screens/` or
  `src/style.css`.
- Every error a screen can receive is a plain sentence a student can read.
- Write each test first and watch it fail.
- Only a person sets `"reviewed": true`. The release publishes unreviewed questions too, and the pack says so
  (see [decisions.md](decisions.md), December 30).
- Do not commit or push unless asked.

## Review focus

Things the design does not spell out that are likely to bite someone. Each has a test in its task.

1. The library is opened with no internet: the list still shows, and downloading says why it cannot (task 3).
2. An answer button is tapped twice: it counts once (task 5).
3. The browser blocks storage: a clear message, not a blank screen (task 2).
4. The phone's clock jumps: missed questions still come back (task 4).
5. Lessons in Arabic, Chinese or Spanish: every letter survives saving and sharing (task 1).

---

### Task 1: Pack format 2 and the sample pack

**Files:** change `src/packs/pack.ts`, `src/packs/testPack.ts`. Create `content/sample-sums.json`,
`tests/pack.test.ts`.

**Produces:** `PackSchema`, `Pack`, `encodePack`, `decodePack` (same names, new shape) and, since December 30,
`packLabel(p: Pack): string | null`, the words that say who wrote a pack.

- [x] Tests: reads format 2 and refuses format 1; refuses a lesson that is one string, has 0 or 41
      sections, or has a body over 20,000 characters; accepts `en`, `pt-BR`, `zh-Hans`, `ar` and
      refuses `English` and an empty language; refuses edition 0 and 1.5; needs a level; Arabic,
      Chinese and Spanish come back unchanged; every sample question is unreviewed; the AI label stays
      until every question is reviewed, and a pack with no questions keeps it.
- [x] Watch them fail, write the code, run `npm test`.

### Task 2: `src/engine.ts`, the upgrade, and the teammate's guide

**Files:** create `src/engine.ts`, `tests/e2e/engine.mjs`, `docs/for-the-front-end.md`. Change
`src/storage/db.ts`, `tests/e2e/storage.mjs`, `package.json`.

**Produces:** every call in part 6 of the design. Packs and sharing work. Library, quiz and meter
have their final types and reject with "... is not built yet." until tasks 3 to 6.

- [x] Database version 2: `StoredPack` gains `language`, `level`, `edition`, `questions`. The upgrade
      empties packs saved in format 1.
- [x] Tests in a real browser: the upgrade; summaries newest first; `sameIdAsAnother` turns on for
      both and off after one is deleted; a pack file has a clean name and reopens; a missing pack and
      blocked storage give plain messages; the release version keeps unreviewed questions.

### Task 3: Pack library

**Files:** create `scripts/build-packs.ts`, `src/packs/library.ts`, `tests/library.test.ts`,
`tests/e2e/library.mjs`. Change `src/engine.ts`, `package.json`, `.gitignore` (`public/packs/`).

**Produces:** `getLibrary(): Promise<LibraryEntry[]>`, `downloadPack(e: LibraryEntry): Promise<StoredPack>`.

- [x] `buildPacks(files, { release }): { packs, index, skipped, held }`, a plain function the script calls. Tests: over
      50 KB fails and names the file; a repeated id fails; the release keeps unreviewed questions
      and leaves out sample and held packs; a question with no explanation fails; each pack it writes opens
      with `decodePack`; `size` and `sha256` match.
- [x] `npm run dev` builds every pack. `npm run build` leaves out `sample-` files and packs on the `HELD` list.
- [x] Browser tests: the list shows offline; downloading offline says "You need internet to download
      this pack."; a changed file says "This pack has changed. Update the app, then try again."; a
      reply over the cap stops early.

### Task 4: Review schedule

**Files:** create `src/quiz/schedule.ts`, `tests/schedule.test.ts`.

**Produces:** `Missed { stage: 0 | 1 | 2; due: number }`,
`afterAnswer(prev: Missed | null, right: boolean, now: number): Missed | null`,
`isDue(m: Missed, now: number): boolean`. `null` means nothing to bring back.

- [x] Tests: a miss is due in 1 day; right when due moves to 3, then 7, then `null`; right before it is
      due changes nothing; a miss at any stage returns to 1 day; right with no earlier miss stays
      `null`; a due time over 7 days ahead counts as due.

### Task 5: Quiz rounds

**Files:** create `src/quiz/round.ts`, `tests/round.test.ts`.

**Produces:** `newRound(packId, questions, positions): Round | null`,
`play(round, questions, choice): AnswerResult & { position: number; firstTry: boolean }`, using the
`Round` and `AnswerResult` types from task 2.

- [x] Tests: a miss goes to the end and repeats until right; `rightFirstTry` counts first tries only;
      `next` is `null` after the last question; no questions gives `null`; a choice that does not
      exist is refused; playing the same round twice gives the same result.

### Task 6: Saved progress and the data meter

**Files:** create `src/quiz/session.ts`. Change `src/storage/db.ts` (version 3: `progress` keyed by pack
and position, and `meter`), `src/engine.ts`, `tests/e2e/engine.mjs`, `tests/e2e/storage.mjs`,
`tests/e2e/library.mjs`.

**Produces:** working `startRound`, `answer`, `getMeter`, and a real `due` in `listPacks`.

- [x] Browser tests: a miss survives closing the app; `due` counts it a day later; a double tap counts
      once; deleting a pack deletes its progress and nobody else's; packs from version 2 survive.
- [x] Meter tests: each way of arriving adds to its own total; every download adds, and a pack from
      another phone adds once, only if it is new here; a pack saved without saying how adds nothing.

### Task 7: Whole journey, offline

**Files:** create `tests/e2e/journey.mjs`. Change `.github/workflows/deploy.yml` to run the browser tests
before publishing.

- [x] One test, built app, network off after the first visit: open a downloaded pack, miss a question,
      get it right, close, reopen, move the clock on a day, see it due.
- [x] Full-storage test: saving fails with a clear message and the packs already there still open. On a phone with
      no space at all, the browser cannot open them either. The app says that the phone is full, and they open again once
      there is space, without closing the app.
