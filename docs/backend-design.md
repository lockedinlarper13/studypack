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
- `index.json` lists id, title, language, subject, level, edition, number of questions, size in bytes and
  SHA-256 fingerprint, so the size shows before downloading.
- The build **fails** if a pack is over 50 KB, breaks the format, or shares an id with another.
- The release build removes questions marked `"reviewed": false`, and skips a pack with none left.
  The development build keeps them. Only a person changes that mark.
- The release app also leaves out unreviewed questions when it opens a pack that came from another
  phone. A stranger can still mark a bad question as reviewed, so the mark is not proof of quality.
- Downloading stops at the size cap, checks the fingerprint, then saves. If the file is missing or
  does not match, the message is "This pack has changed. Update the app, then try again."

### 3. Storage (`src/storage/`)

- **Done December 29:** a pack can no longer replace a different pack that has the same id. Both are
  kept. The same pack received twice is kept once.
- A new `progress` table holds one row per missed question: pack, question, stage, due time.
- A new `meter` table holds one row for each pack and way it arrived, so the three totals in part 5 never
  count a pack twice.
- The upgrade removes packs saved in the old format. Only the 10 KB test file exists in it today.
  From version 2 on, saved packs must survive every upgrade.
- Deleting a pack deletes its list of missed questions, so the screen must say so first.
- A corrected edition appears beside the old one, and its missed questions start fresh. The student
  deletes the old one when ready.

### 4. Quiz engine (`src/quiz/`, plain functions with no screen or storage code)

- Marks an answer at once and returns the right choice and the explanation.
- A missed question goes to the end of the same round, and keeps returning until it is right.
- It also comes back on later days: after 1 day, then 3, then 7. Then it is finished.
- Missing it again starts it over at 1 day.
- A right answer moves a question forward only if it was due, and only on the first try in that
  round. Getting it right a minute after seeing the answer does not count as remembering it.
- Questions never missed are not scheduled.
- Each answer is saved at once. Closing the app mid-round loses the place in the round, not the
  record of what was missed.
- A due time more than 7 days away counts as due, in case the phone's clock was wrong.

### 5. Data meter

Three totals, for packs only, each pack counted once per way it arrived:
- **Downloaded:** fetched from the library. This is the data used.
- **Received by camera:** arrived with no internet. This is the data saved.
- **Opened as a file:** shown separately, because the app cannot tell whether sending that file used
  data. If file sharing becomes the main way on January 8, this total is already there.

The sending phone cannot know if a transfer worked, so it counts nothing.

### 6. The one door for the screens (`src/engine.ts`)

Screens import from this file only. Every failure throws an `Error` whose message can be shown to
the student as it is.

```ts
// Packs on this phone
listPacks(): Promise<PackSummary[]>   // id, title, subject, language, level, edition, size, savedAt,
                                      // questions, due, sameIdAsAnother
openPack(id): Promise<Pack>
savePack(bytes, via?: 'camera' | 'file'): Promise<StoredPack>
deletePack(id): Promise<void>
storageIsSafe(): Promise<boolean>     // false: the phone may clear packs when it runs low on space

// Sharing
getPackFile(id): Promise<{ bytes, fileName }>
makeFrames, playlist, Receiver        // passed through from src/share/, unchanged

// Library (needs internet to download, not to look)
getLibrary(): Promise<LibraryEntry[]>
downloadPack(entry): Promise<StoredPack>

// Quiz
startRound(packId, which: 'all' | 'due'): Promise<Round | null>   // null: nothing to ask
                                      // Round: current question, done, total, right first time
answer(round, choice): Promise<{ correct, rightChoice, explanation, rightFirstTry, next: Round | null }>

// Meter
getMeter(): Promise<{ downloaded: number; byCamera: number; asFile: number }>
```

The code in `src/share/` does not change. The Send and Receive screens keep working as they are, and the
teammate switches their imports to `src/engine.ts`. Receive must also say how a pack arrived
(`'camera'` or `'file'`), or the meter will not count it.

The teammate also gets `docs/for-the-front-end.md`, with an example of each call, and a small sample
pack of simple sums. The sample is marked not reviewed, so the release leaves it out.

## Safety

Already in place and kept: every pack is checked before saving, size caps before and after unzipping,
fingerprint check, plain text only. The fingerprint catches damage. It does not prove who made a pack.

## Testing

- Fast tests for the format, the quiz engine and the schedule, with a fixed clock.
- Real-browser tests for storage, the upgrade, downloading, and a full round
  offline.
- **Only people can do this:** 10 transfers between two real phones, recorded in
  `docs/transfer-tests.csv`. The pass mark is 9 of 10.

## The lessons themselves

The release has no packs until people have checked some questions, so this work needs dates too.
Proposed: three packs. The team picks the subjects by **January 4**. Claude can draft them from sources
the team names. A person checks every question and changes its mark by **January 10**.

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
