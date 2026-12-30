# Browser tests

Each file is a plain script that starts the app and uses it in a real Chrome. `npm run test:browser` runs
them. On a Mac, set `CHROME_PATH` to use your own Chrome (see the root README).

| File | What it proves | Port |
|---|---|---|
| `storage.mjs` | Packs never overwrite each other, and an update keeps them | 5199 |
| `engine.mjs` | Every call the screens use, in the development and release versions | 5198, 5197 |
| `library.mjs` | The pack list opens offline, and bad downloads are refused | 5196 |
| `journey.mjs` | Close the app, lose the internet, study, fill the phone, come back a day later | 5195 |
| `camera.mjs` | A pack crosses by a simulated camera. Needs ffmpeg | 4173 |
| `screens.mjs` | The screens show real packs, scores and numbers, with nothing made up | 5194 |

`screens.mjs` is not in `npm run test:browser` yet, because it fails until the new screens are connected.
Run it alone with `node tests/e2e/screens.mjs`. `test-file.mjs` makes the 10 KB test pack.

If a port is busy, another test is running. Wait for it. None of these prove that two real phones work.

## Checks to add

Planned from [decisions.md](../../docs/decisions.md). Tick each one when its test exists and passes.

### The example pack on a first visit
- [ ] A brand-new phone shows one pack in the list, before anything is tapped.
- [ ] Lose the internet right after the first visit: that pack still opens, and can be passed on.
- [ ] Delete it, close the app, open it again: it stays deleted.
- [ ] A phone that already has packs keeps all of them, and its missed questions, after updating.
- [ ] Opening the app twice at once still gives one copy.
- [ ] Receiving the same pack from a friend keeps one copy.
- [ ] Blocked or full storage: the app still opens and says what is wrong.
- [ ] The data meter does not count it as a download from the library.

### A pack a student makes
- [ ] Made with no internet, then saved, opened, and studied with the quiz.
- [ ] Passed on as a file and by code. The other phone shows the same words, and that a student made it.
- [ ] Arabic, Chinese, emoji and line breaks come back unchanged. `<script>` shows as plain text.
- [ ] Too long, too big, no right answer chosen, or an empty box: it says what to fix, and nothing typed is lost.
- [ ] A full phone: it says so, and nothing typed is lost.
- [ ] Two packs with the same title are both kept.
- [ ] The file holds only what the student typed, plus the pack's own settings. No name, device or time.
- [ ] Every question in it is saved as not reviewed.

### The label
- [ ] "Written with AI. Not checked by a teacher yet." shows in the list, the lesson and the library.
- [ ] One unreviewed question is enough to show it. It goes away only when every question is reviewed.
- [ ] A pack with no questions still shows it. "Every question is reviewed" is true of an empty list, so
      this is easy to get wrong.
- [ ] A pack made by a student shows the student label, not the AI one.
- [ ] Both labels survive being passed on, by code and as a file.
- [ ] The app never says a pack **is** checked. A pack from another phone can claim anything, so a missing
      label must not read as a promise.
