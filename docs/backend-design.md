# Back-end design: no server

Status: **approved December 29, 2026.**

Rules in `CLAUDE.md` win over this page. "Decided" means the team decided it. "Proposed" means
Claude chose it while writing this page, and the team can change it.

## What we are building and why

Students with little or no internet can get a lesson and a quiz from a classmate's phone, and
study it offline. It is for students around the world, so it must be easy, small and fast. It is
also a hackathon entry, so it must work every time in a short demo.

The back end is everything behind the screens: storing, checking, marking, scheduling and sharing
packs. It runs on the phone. One person builds it. A teammate builds the screens.

**Goals**
1. Everything works in airplane mode after the first visit.
2. The teammate can build every screen without reading back-end code.
3. A bad pack from a stranger can never break the app or replace a good pack.

**Not doing** (decided, from `CLAUDE.md`): accounts, chat, leaderboards, video, cloud sync,
analytics, live AI. Also not now: an app-store version. The website already installs like an app;
a store version comes after the website is finished.

**It has failed if** the demo needs internet, a student loses work, or we claim something we have
not tested.

## Ways we could build it

| Way | Good | Bad |
|---|---|---|
| **A. No server (decided)** | Works anywhere, free, nothing to go down during judging | New packs need an app update |
| B. Small server for uploading packs | Teachers could add packs from anywhere | Logins, security work, breaks "no server" |
| C. No server, and no pack library either | Least work | Nobody has a first pack to pass on |

## Known limit we must say out loud

Each phone has to open the website **once with internet** before it can receive a pack. That first
visit is about 200 KB (measured December 29, 2026). After that it needs no internet. A judge will ask
about this.

## The parts

### 1. Pack format (`src/packs/`)

No real packs exist yet, so the format can still change freely. Proposed changes from the starter:

- `lesson` becomes a list of sections, each with a `heading` (up to 120 characters) and a `body`
  (up to 20,000), at most 40 sections. Screens can then show short pieces instead of one long
  block. Still plain text only.
- `language` must be a standard code such as `en`, `es` or `ar`, so screens can set the reading
  direction and screen readers can pronounce it.
- `level` is added: short text such as "Ages 14 to 16".
- `edition` is added: 1, 2, 3 and so on, so a student can tell a corrected copy from the old one. It is
  only shown, never trusted: a higher number does not replace anything.
- `formatVersion` becomes 2. The app reads version 2 only.

Added December 30, all optional, so packs saved before still open, and older copies of the app still open
new packs:

- `curriculum` (up to 80 characters) and `class` (up to 40), so students can find packs for their own class.
- `madeBy: "student"`, which only the pack maker sets.
- An explanation may be empty, because a student may not write one. Our own packs must have one.

**Who wrote it.** `packLabel(pack)` gives the words to show:

| Pack | Label |
|---|---|
| Made in the app | "Made by a student" |
| Any question not checked, or no questions | "Written with AI. Not checked by a teacher yet." |
| Every question checked by a person | none |

The label repeats what the pack says about itself. A changed pack from a stranger could claim to be checked, so
the app never says that a pack **is** checked.

Everything else stays. A question is known by its position in the pack, which is safe because a
saved pack never changes.

Size: 50 KB compressed is the limit for packs we publish. Received packs keep today's cap of 200,000
bytes, which protects the phone. Aim for 15 KB, because size decides how long the camera takes.
At normal speed a 50 KB pack needs at least 18 seconds with no missed codes; 15 KB needs about 6.

### 2. Pack library (`content/`, `public/packs/`)

- People write packs as readable JSON files in `content/`.
- A build step checks each file with the same rules the app uses, compresses it, and writes
  `public/packs/<id>.studypack` plus `public/packs/index.json`. (Not `.gz`: some web servers unzip
  those on the way.)
- `index.json` lists id, title, language, subject, level, edition, curriculum, class, label, number of
  questions, size in bytes and SHA-256 fingerprint, so the size shows before downloading.
- The build **fails** if a pack is over 50 KB, breaks the format, shares an id with another, has a question
  with no explanation, or says a student made it.
- The release keeps unreviewed questions, and the label says so. Only a person changes the `"reviewed"` mark.
  Until December 30 the release left those questions out.
- The release leaves out files whose name starts with `sample-`. They are only for testing the app.
- The release also leaves out packs on the short `HELD` list in `scripts/build-packs.ts`. Development shows them.
  `safe-drinking-water` is on it, because it is health advice and the team has not decided how to publish it.
- **The catalogue.** Each file in `content/curricula/` is one curriculum: its place, its name, the official page where
  the name was checked and the day, and its courses. A course lists pack ids, so one pack can serve many courses.
  `scripts/build-catalogue.ts` joins them into `public/packs/curricula.json`, which is saved with the app and works
  offline. The build **fails** if a course names a pack that is not in the release, has no packs, or lists one twice,
  or if a field is misspelled. No database is involved.
- `country` is the code of the place, such as `IN`, so the app can name it in the student's language. England is `GB-ENG`.
  The build **fails** if the code is for another place. `board` is a short name, such as `CBSE`: the app then says that
  we are not connected with it. `notice` is for words the owner asks for, shown as they are.
- A course can also have `"full": ["simple-equations"]`, for packs that teach every learning point the official page
  lists for that topic. A pack that is not in it covers part of a topic, so a forgotten mark never promises too much.
  `full` can only name packs in the same course, once each. It is about one topic, never the whole course.
- **Languages.** A translation is a pack of its own, in a folder named by its language: `content/es/percentages.json`
  has the id `percentages-es` and says `"translationOf": "percentages"`. The ids differ, so both can sit on one phone.
  The build **fails** if it has a different number of sections, questions or choices, or a different right answer. It
  lists translations of an older edition as out of date, but still publishes them. A translation of a held pack is
  held too. The label says that no teacher or native speaker has checked it.
- The student's choice is kept in `localStorage` (`src/language.ts`), because the app needs it before the database opens.
  Until they choose, the phone's own language is used. The library and the courses give one version of each pack.
- Both lists are downloaded on the first visit. With 7 packs that is about 1 KB. With 300 it would be about 16 KB, and
  with 1,000 about 53 KB (measured with made-up packs), so split the list by curriculum before it gets that big.
- Downloading stops at the size cap, checks the fingerprint, then saves. If the file is missing or does not match, the
  app looks for a newer version of itself. If there is one, the message is "This pack has changed. Update the app, then
  try again.", and "Update now" appears. If not, it is "This pack could not be downloaded. Try again later."

**What a pack file may hold.** Packs come from strangers' phones, so `decodePack` in `src/packs/pack.ts` refuses a file:

- that is over 1 MB, before or after unpacking, or whose check number (CRC-32) shows damage;
- with hidden characters, characters that turn text round, or a part with nothing to see (`src/packs/hidden.ts`). The
  joining characters that Hindi, Persian and emoji need are allowed where they do something, and direction marks only in text with Arabic or Hebrew
  letters. Titles and other short parts are one line. A language code is short, such as `en`, `pt-BR` or `zh-Hans`;
- with anything no screen shows: an unknown field, a field written twice, a file name or a comment. It could carry
  someone's name from phone to phone, unseen. We refuse it instead of removing it, because removing it would change the
  file, so the same pack would no longer match on two phones.

The pack maker cleans the text first, so a student never sees these errors for something they pasted. It also types every
accent the same way (Unicode NFC), so the same words always make the same pack.
Packs are compressed at level 7, not 9. On our packs the total size is the same, but some text made level 9 ten times slower.
**After launch, a new field in the format means older apps refuse the pack.** So add one only with a new `formatVersion`.

**The starter pack** (`src/packs/starter.ts`). `content/percentages.json` is built into the app, with its translations
(about 2 KB more on the first visit for each language). It is saved
once, when the phone's storage is first created, so it is there offline and stays deleted if a student deletes
it. A phone that opened the app before December 30 does not get it. The meter does not count it.
It is added in its own save, just after the phone's storage is made. Adding it in the same step let a full phone undo the
storage, so nothing could be saved afterwards. Two limits we accept:
- A phone with no room for it on the first visit opens without it, and never gets it by itself later. That is simpler
  than trying again, and the same pack is in the library.
- If two windows open at the same moment on the very first visit, the second may show an empty list until it is reloaded.
  Both then show one copy.

When the student chooses a language, the starter pack is swapped for that version, offline too. Once they have opened,
passed on or deleted it, it is never swapped, so changing language halfway through loses nothing. A phone that got its
starter pack before this was built keeps the English one.

**The pack maker** (`src/packs/make.ts`). It turns what a student typed into a pack, on the phone. It gives one
plain sentence for the first thing to fix, naming the section or question. The limits are the same ones the
format uses (`LIMITS` in `pack.ts`). It asks for no names, and marks every question as not reviewed. The id is
`made-` and a fingerprint of the content. It never uses the title, because a title can hold a name.

**Drafts** (`src/storage/drafts.ts`). An unfinished pack is saved as it is, in its own `drafts` table (database
version 4). It is never shared. Making the pack removes the draft, but only after the pack is saved.

### 3. Storage (`src/storage/`)

- **Done December 29:** a pack can no longer replace a different pack that has the same id. Both are
  kept. The same pack received twice is kept once.
- **Done December 30:** "the same pack" means the same words, not the same bytes. A new version of the zip library can
  pack the same lesson another way, and that must not give a student two copies. The missed questions and the best score
  stay. From another phone, the file already here is kept. A download takes its place, because it is the one our list names.
- A new `progress` table holds one row per missed question: pack, question, stage, due time.
- A new `meter` table holds one row for each pack and way it arrived, for the three totals in part 5.
- The upgrade removes packs saved in the old format. Only the 10 KB test file exists in it today.
  From version 2 on, saved packs must survive every upgrade.
- A new `best` table holds the best game score for each pack, and the last day it was played (database version 5).
- A new `places` table holds where the student is in a quiz they have not finished: one row for each pack, and one more for
  its missed questions (database version 6). It is saved in the same step as the answer, so the phone never has one
  without the other, and no answer counts twice. If the pack has changed, or the missed questions are ready for
  another day, the quiz with only missed questions starts again. Active recall and the game do not keep their place yet.
- A full quiz carried on the next day keeps its place. A question missed yesterday and right today counts as remembered,
  because nobody has shown them the answer since. The score still says it was not right on the first try.
- Deleting a pack deletes its list of missed questions, its best score and its place in a quiz, so the screen must say so first.
- A corrected edition appears beside the old one, and its missed questions start fresh. The student
  deletes the old one when ready.

### 4. Quiz engine (`src/quiz/`, plain functions with no screen or storage code)

- Marks an answer at once and returns the right choice and the explanation.
- A missed question goes to the end of the same round, and keeps returning until it is right.
- It also comes back on later days: after 1 day, then 3, then 7. Then it is finished.
- These are calendar days, not 24 hours. A new day starts at 4 in the morning, in the phone's own time zone. So a
  student who studies at 8 in the evening finds the questions ready at 7 the next morning. The shortest wait is 6 hours.
- Missing it again starts it over at 1 day.
- A right answer moves a question forward only if it was due, and only on the first try in that
  round. Getting it right a minute after seeing the answer does not count as remembering it.
- Questions never missed are not scheduled.
- Each answer is saved at once. Closing the app mid-round loses the place in the round, not the
  record of what was missed.
- A due time more than a day past its longest wait means the phone's clock was wrong. The question is asked again, but a
  right answer then repeats the same wait, because nobody knows how long the student really waited.
- A round keeps the fingerprint of its pack. If another pack takes its place, the round stops, even if only one right
  answer differs.

**Active recall** (`recall.ts`, `check.ts`) and **the game** (`game.ts`) use the same rounds and the same days.
- `checkAnswer` in `check.ts` is the only code that marks a typed answer, so a model on the phone could replace it there.
- **Numbers:** the app marks them, but only when every part of the answer is explained. Two numbers, another unit, a
  unit the question never names, another form (1/4 for 0.25), any extra sign or word, or a number that means two things
  in two countries are all left to the student. So is a capital, an accent or a space that could change the meaning.
- **Words:** the student decides. We tested simple matching on 178 new answers, and it called 39 of 66 right answers in
  words wrong. The app shows both answers and the key words that were not used. It says "right" only for the same words,
  and "wrong" only for exactly one of the wrong choices.
- Questions with two choices, or phrases such as "Which of these", are left out of active recall. The phrases cover
  English, Spanish, French, Italian, Portuguese, German, Hindi, Arabic and Chinese. Only the English ones were
  checked on real packs, so a speaker of each language should look at them.

**Why each rule helps someone remember.** A rule we cannot explain in one sentence does not belong here. "Our reasoning"
means that we have no study for it. We read the summaries of the five studies on PubMed, not the full papers.

| Rule | Why | From |
|---|---|---|
| Active recall asks before it shows any choices | Pulling an answer out of memory makes it last longer than reading it again. That study did not try choices, so leaving them out is our reasoning | [1] and our reasoning |
| The right answer and the explanation come at once | Seeing the right answer helps after a wrong answer, and after a lucky one | [2] |
| For words, the student compares the two answers, with the words they missed | Students call many wrong answers right. With the real answer beside theirs they do it less, and part by part less again | [3] |
| "Partly" comes back like a miss | The missing part is the part to practise | Our reasoning |
| An answer that needed the choices comes back once without them | Picking from a list is easier than remembering | Our reasoning |
| A missed question goes to the end of the round | Other questions come in between, so the student has to remember it, not repeat it. This does not work for the last question | Our reasoning |
| It comes back after 1, 3 and 7 days | Reviews with days between them last longer, and longer memory needs longer gaps. The exact days are our choice | [4] |
| A right answer moves it on only when it is due, on the first try, and not just after looking at the answer | Being right a minute after seeing the answer says little about next week | [1] |
| The game asks "How sure are you?" before the answer | It shows which right answers were guesses. A mistake someone was sure about is also the most likely to be put right once they see the answer, but the study does not say that asking helps | [5] and our reasoning |
| Right but not sure shows the answer, and comes back too | Seeing the right answer doubled what people kept of these. Asking the question again is our reasoning | [2] and our reasoning |
| 3, 2, 1 or 0 points, and "sure" pays only if it is right more than half the time | Being honest wins, and it shows the student what to study next | Our reasoning |
| Only the first try earns points | After that they have just seen the answer | Our reasoning |
| No lives and no timer, and nobody can lose | The student who misses most needs the most practice, and many read in a second language | Our reasoning |
| A new order each game | They learn the answer, not its place in the list | Our reasoning |
| The best score is kept | It is a reason to try the whole pack again. The practice helps, not the score | Our reasoning |
| Only the first game of the day can set a best score | After it they have just seen every answer. Coming back tomorrow helps more, and now it pays too | [4] and our reasoning |

We took out three lives and points for a streak. Lives ended the practice for whoever needed it most, and a streak
rewarded luck.

**Weak points that are left.** Say these before a judge does.
- The choices keep their order, so a student can learn "the second one". Mixing them would break choices such as "All of
  the above".
- The quiz does not ask "How sure are you?", so a lucky guess there does not come back. With three choices, about one
  guess in three is right. The game and active recall are for finding those.
- In active recall the student marks their own words. In study [3], students still gave full or part credit to
  44% of their wrong answers with the right one beside them. So "I had it" is weaker proof than a right answer in the quiz.
- The last gap is 7 days. That suits a test in the next few weeks. For a test a year away, the best gap in study
  [4] was 5 to 10% of that year, so a few weeks.
- If a student looks at an answer, closes the app, and then gets it right in the quiz, it counts as remembered. The app
  forgets what it showed when it closes.

1. Roediger and Karpicke, 2006, https://doi.org/10.1111/j.1467-9280.2006.01693.x
2. Butler, Karpicke and Roediger, 2008, https://doi.org/10.1037/0278-7393.34.4.918
3. Lipko and others, 2009, https://doi.org/10.1037/a0017599 (middle school students)
4. Cepeda and others, 2008, https://doi.org/10.1111/j.1467-9280.2008.02209.x
5. Butterfield and Metcalfe, 2001, https://doi.org/10.1037//0278-7393.27.6.1491

### 5. Data meter

The rule: every download is data used, and a pack from another phone is data saved, but only once, and only if it was
not on this phone already. Three totals, for packs only:
- **Downloaded:** fetched from the library. This is the data used, so downloading a pack again counts again.
- **Received by camera:** arrived with no internet. This is the data saved. A pack that is already here saves nothing,
  and neither does deleting one to receive it again.
- **Opened as a file:** shown separately, because the app cannot tell whether sending that file used
  data. If file sharing becomes the main way on January 8, this total is already there.

The sending phone cannot know if a transfer worked, so it counts nothing.

### 6. The one door for the screens (`src/engine.ts`)

Screens import from this file only. Every failure throws an `Error` whose message can be shown to
the student as it is.

```ts
// Packs on this phone
listPacks(): Promise<PackSummary[]>   // id, title, subject, language, level, edition, curriculum, class,
                                      // label, size, sha256, savedAt, questions, due, sameIdAsAnother,
                                      // olderVersion
openPack(id): Promise<Pack>
packLabel(pack): string | null        // who wrote an opened pack
savePack(bytes, via?: 'camera' | 'file'): Promise<StoredPack>
deletePack(id): Promise<void>
storageIsSafe(): Promise<boolean>     // false: the phone may clear packs when it runs low on space

// Sharing
getPackFile(id): Promise<{ bytes, fileName }>
makeFrames, playlist, Receiver        // passed through from src/share/, unchanged

// Making a pack
makePack(draft: PackDraft, draftId?): Promise<StoredPack>   // with a draftId, removes that draft once it works
newDraftId(): string                  // once for each new form
saveDraft(id, draft), listDrafts(), openDraft(id), deleteDraft(id)

// Library (needs internet to download, not to look)
getLibrary(): Promise<LibraryEntry[]>
downloadPack(entry): Promise<StoredPack>

// Quiz
startRound(packId, which: 'all' | 'due'): Promise<Round | null>   // null: nothing to ask
                                      // Round: current question, done, total, right first time
savedRound(packId, which): Promise<Round | null>  // the round they stopped in the middle of. null: there is none
answer(round, choice): Promise<{ correct, rightChoice, explanation, rightFirstTry, next: Round | null, tomorrow }>

// Active recall. 'unsure': ask the student, then call markRecall
startRecall(packId, which): Promise<RecallRound | null>
answerRecall(round, typed): Promise<{ verdict: 'right' | 'wrong' | 'unsure', rightAnswer, explanation, missed, ... }>
markRecall(round, said: 'yes' | 'partly' | 'no'), recallChoices(round): Promise<string[]>

// The game
startGame(packId): Promise<Game | null>
playGame(game, choice, sure: boolean): Promise<{ correct, earned, points, newBest, comesBack, next: Game | null, ... }>

// Meter
getMeter(): Promise<{ downloaded: number; byCamera: number; asFile: number }>
```

The code in `src/share/` does not change. The Send and Receive screens keep working as they are, and the
teammate switches their imports to `src/engine.ts`. Receive must also say how a pack arrived
(`'camera'` or `'file'`), or the meter will not count it.

The teammate also gets `docs/for-the-front-end.md`, with an example of each call, and a small sample
pack of simple sums. Its file name starts with `sample-`, so the release leaves it out.

### 7. The app's words (`src/text/`)

- `en.ts` has every word the app shows, and the other languages have the same keys. TypeScript refuses a wrong key or a
  missing value. A test refuses a missing translation, a lost `{value}`, or a missing plural form, and the app shows
  English in the meantime.
- Only the chosen language is loaded. The others are saved with the app, so changing works offline. Each adds about
  1.2 KB for the engine's messages. The screens' words will add more, and `tests/e2e/text.mjs` prints the size.
- The app waits for the words before it draws, for two seconds at most. Then it starts in English and changes later.
- Engine errors are a `Problem`, with a code, its values, and a message in the student's language.
- Labels are saved in English, in lists and on phones, and translated when a screen asks for them. So a label always
  follows the language, even for a pack that was saved in another one.
- AI wrote the translations. No native speaker has checked them.

## Safety

Already in place and kept: every pack is checked before saving, size caps before and after unzipping,
fingerprint check, plain text only. The fingerprint catches damage. It does not prove who made a pack.

## Testing

- Fast tests for the format, the quiz engine and the schedule, with a fixed clock.
- Real-browser tests for storage, the upgrade, downloading, and a full round
  offline.
- **Only people can do this:** 20 transfers between two real phones, 10 each way, recorded in
  `docs/transfer-tests.csv`. The pass mark is 9 in 10. The steps are in [two-phone-test.md](two-phone-test.md).

## The lessons themselves

Our packs are examples, written with AI and labelled that way (see [decisions.md](decisions.md)). When a person
has checked every question in one, they change the marks and the label goes away.

## Order and dates

1. Pack format, sample pack and `src/engine.ts`, so the teammate can start.
2. Library, then quiz engine, then storage for progress, then meter.
3. **January 8:** if real phones pass fewer than 9 in 10, sharing as a file becomes the main way.
4. **January 12:** no new features.
5. **January 18, 4 PM Central:** submit.

The two-phone test does not wait for any of this. It can happen as soon as the site is on GitHub.

## Left to the builder

Function names inside the parts, how files are split, the build step's form, and test layout.
No new packages are expected. Ask before adding one.
