# Browser tests

Each file is a plain script that starts the app and uses it in a real Chrome. `npm run test:browser` runs
them. On a Mac, set `CHROME_PATH` to use your own Chrome (see the root README).

| File | What it proves | Port |
|---|---|---|
| `storage.mjs` | Packs never overwrite each other, and an update keeps them | 5199 |
| `engine.mjs` | Every call the screens use, in the development and release versions | 5198, 5197 |
| `library.mjs` | The pack list opens offline, and bad downloads are refused | 5196 |
| `journey.mjs` | Close the app, lose the internet, study, fill the phone, come back a day later | 5195 |
| `place.mjs` | A quiz carries on after a reload, a closed browser or a look at the lesson, and no answer counts twice | 5182 |
| `modes.mjs` | The lesson opens active recall and the game, and there is a way back: by finger, by keyboard, offline, in four languages | 5181 |
| `play.mjs` | Active recall and the game, with a keyboard, a finger, and at 320 px in four languages | 5184 |
| `leaks.mjs` | In two made-up languages: 70 screens, and every message and error, have no English left and fit in 320 px, also when the student set bigger text in their browser (150% and 200%, with `text-size.mjs`). It uses `made-up.mjs` (the languages, and what counts as fitting) and `messages.mjs` (how to cause each message). `SLOWER=6` slows the browser down, like a slow computer | 5183 |
| `camera.mjs` | The 10 KB test pack and two real lessons, one in Hindi, cross by a simulated camera. Needs ffmpeg | 4173 |
| `saved.mjs` | Favorites, their order, nicknames and deleting, by keyboard, tap and dragging, at 320 px | 5188 |
| `rough.mjs` | Small phones, double taps, and internet or a camera that stops in the middle. Each one went wrong once | 5187 |
| `screens.mjs` | A first visit is clear, and every screen shows real packs, labels, scores and numbers | 5194 |
| `start.mjs` | On a slow first visit the top bar shows at once and nothing jumps, the language is asked for early, and a script that does not come gives a message | 5177 |
| `parts.mjs` | Every screen opens with no internet from the moment “Works offline” shows, and after an update from a version made of one file | 5176 |
| `speed.mjs` | Not a check: it measures how fast the app is on a **simulated** cheap phone with slow internet. About 8 minutes | 5178 |
| `class-and-make.mjs` | Finding a class and making a pack, on a 320 px screen, by touch and by keyboard | 5205 |
| `languages.mjs` | The library, courses and starter pack follow the chosen language, offline too | 5193 |
| `language-screen.mjs` | Choosing a language at first open and from the home screen, by keyboard, offline, at 320 px, with everything kept | 5186 |
| `handover.mjs` | One phone's screen feeds another's camera: speed changes, leaving and coming back, labels | 5189 |
| `find-and-make.mjs` | The way to finding a class and making a pack, in the whole app: by keyboard, offline, in four languages. No button moves while the app opens | 5207 |
| `text.mjs` | The app opens in the phone's language, and choosing another works offline | 5192 |
| `uploads.mjs` | The upload program, run in Deno as Supabase would run it, with a pretend database. Needs Deno | 5201, 5202 |
| `no-uploads.mjs` | With uploads off, no button leads there, and the app asks the internet for nothing | 5206 |
| `upload-screens.mjs` | The two screens, in an app built with uploads open: send a pack, and report one. Our upload program answers, with a pretend database | 5212 |
| `true-offline.mjs` | "Works offline" shows only when the app is really saved, and "Try again" repairs a phone where it is not, with every pack and answer kept | 5209 |
| `update.mjs` | Saving for offline fails and is tried again. An update never interrupts a quiz, a transfer or a half-made lesson, and its notice moves nothing and hides nothing, in four languages | 5191 |

To run one alone: `npm run build`, then `node tests/e2e/screens.mjs`. `test-file.mjs` makes the 10 KB test pack.

If a port is busy, another test is running. Wait for it. None of these prove that two real phones work.

### From the version that is live to this one

`from-live.mjs` moves a phone from an older version to the one in your folder, and checks that nothing is lost. Run it
before every upload to the website. It is not part of `npm run test:browser`, because it needs the old commit from git.

```bash
node tests/e2e/from-live.mjs            # from the version of December 30, 2026 (03b3445)
node tests/e2e/from-live.mjs <commit>   # from another version. "gh run list" shows which commit was published last
```

It takes about three minutes, uses port 5208 (or another one: `PORT=5210 node …`), and builds both versions itself, so it
works on any branch. It builds the old
one with the libraries you have now. If an upload changes a library, that part is not exactly what is live. It never opens
the real website.

It checks:
- every pack, favorite, nickname, missed question and data number is still there, in the storage and on the screens
- every screen opens with no internet straight after the update
- the phone is switched off in the middle of the update
- the internet stops partway: between two files, in the middle of one, or in the middle of `sw.js`, which saves the others
- a phone that the version of December 30 left unable to open offline works again after the update, with everything on it
- old tabs stay open beside a new one
- the old version is used offline for a week first, and somebody who deleted everything gets nothing back

In the version of December 30, the library, the data meter and the quiz are only previews. So no real student can have
scores, missed questions or downloads there. The test writes three such rows into the storage itself, as that version's
code would. When a later version is live, use its real screens instead.

### Two people, or two copies, testing at once

- **Give every copy its own `node_modules` folder.** Eleven tests build a small site in there, so two copies that share
  the folder can overwrite each other's site. A link to the whole folder shares it. Link what is inside instead:

  ```bash
  mkdir node_modules && ln -s /path/to/the/first/copy/node_modules/* /path/to/the/first/copy/node_modules/.bin node_modules/
  ```

- **A test that counts requests keeps its port until its browser is closed.** Chrome looks for a new version of the app
  by itself, also when the page is offline. If the server closes first, another run can take the port, and that Chrome
  then fetches the other run's app. `no-uploads.mjs` used to fail this way, so its server stays and stops answering.

## Checks for the team's decisions

From [decisions.md](../../docs/decisions.md). A tick means the test exists and passes.

### The example pack on a first visit
- [x] A brand-new phone shows one pack in the list, before anything is tapped. `journey.mjs`
- [x] With the internet gone, that pack still opens and can be passed on. `journey.mjs`
- [x] Delete it, close the app, open it again: it stays deleted. `engine.mjs`
- [x] A phone that already has packs keeps all of them, and its missed questions. `engine.mjs`, `storage.mjs`
- [x] Opening the app twice at once still gives one copy. `engine.mjs`
- [x] Receiving the same pack from a friend keeps one copy. `engine.mjs`
- [x] Blocked or full storage: the app still opens and says what is wrong. `engine.mjs`, `journey.mjs`
- [x] The data meter does not count it as a download from the library. `engine.mjs`

### The label
- [x] One unreviewed question is enough to show it. It goes away only when every question is reviewed. `pack.test.ts`
- [x] A pack with no questions still shows it. `pack.test.ts`
- [x] A pack made by a student shows the student label, not the AI one. `pack.test.ts`
- [x] The labels survive being passed on. `engine.mjs`
- [x] The label shows in the list, the lesson, the quiz and the library. `screens.mjs`
- [x] It shows as soon as a pack arrives by code. `handover.mjs`
- [x] No screen says a pack **is** checked, because one from another phone can claim anything. `screens.mjs`

### A pack a student makes
`engine.mjs` and `make.test.ts` already test the engine's half. These stay open until the form is on a screen.
- [ ] Made with no internet, then saved, opened, and studied with the quiz.
- [ ] Passed on as a file and by code. The other phone shows the same words, and that a student made it.
- [ ] Arabic, Chinese, emoji and line breaks come back unchanged. `<script>` shows as plain text.
- [ ] Too long, too big, no right answer chosen, or an empty box: it says what to fix, and nothing typed is lost.
- [ ] A full phone: it says so, and nothing typed is lost.
- [ ] Two different packs with the same title are both kept.
- [ ] The file holds only what the student typed, plus the pack's own settings. No name, device or time.
- [ ] Every question in it is saved as not reviewed.

### Finding a course (planned)
- [ ] The catalogue names a pack that does not exist: the build stops and says which course and which pack.
- [ ] A listed pack is missing from the website anyway: the student gets a clear message, and the others still download.
- [ ] After one visit, with no internet: a student can still find their course and see which of its packs are saved.
- [ ] Downloading with no internet says why it cannot, and saves nothing half-finished.
- [ ] A pack in two courses is one file, saved once, and counted once by the data meter.
- [ ] A course with no packs says so, and points to making one.
- [ ] Held packs and test packs are in no course.
- [ ] An app that has not updated yet can still read the new catalogue.
- [ ] Every curriculum named has its official page on record, and no wording suggests that its owner approved us.

### Packs people upload (planned)
Use a separate test database, never the real one.
- [ ] Waiting, refused or never looked at: the pack is not in the list, not in search, and not at a guessed address.
- [ ] With only the public key from the website, a stranger cannot list, read, approve, change or delete uploads.
- [ ] What gets published is exactly the file that was approved. A change after approval needs a new approval.
- [ ] Too big, broken, or a small file that unpacks to a huge one: refused, and never published.
- [ ] An upload cannot call itself reviewed or pass as one of ours, whatever the file claims.
- [ ] The saved row holds no name, email or address of the person.
- [ ] Taking an approved pack down removes it from the website.
- [ ] The database is asleep or gone: finding, downloading and studying still work, and an upload can be tried later.
- [ ] Hundreds of uploads from one place are slowed down.
- [ ] The finished website contains no secret key.

### Practice modes and the offline tutor (planned)
- [ ] With the model never downloaded, and again with it blocked, every mode works from start to finish offline.
- [ ] The model downloads only after the student says yes, and they see its size first. "No" loses no mode.
- [ ] While a student practises, the app sends nothing anywhere. Record every request and expect none.
- [ ] Active recall: the choices are not on the page before the student answers, not even for a screen reader.
- [ ] Every mode uses the same list of missed questions, and a double tap counts once.
- [ ] Typed answers: capitals, spaces, accents, Arabic, Chinese, `1/2` and `0.5`, and an empty box.
- [ ] Wrong answers that look right, such as "it is **not** a gas", are never called right. Write the example
      answers and their marks by hand first, then count how many the app gets wrong.
- [ ] The game works by keyboard and screen reader, with animation turned off, and without racing a clock.
