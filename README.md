# Study Pack

Study Pack is made to pass lessons from phone to phone with no internet. We have tested it with a simulated camera,
and not yet on two real phones.

**Try it: https://lockedinlarper13.github.io/studypack/** There is no sign-in.

Made for Cosmo Hacks 2026 by two students, for students whose school or home has little or no internet.

## What it does

- **Study with no internet** after the first visit. Each lesson is 2 to 12 KB.
- **A quiz that explains every answer.** Questions you miss come back in the same quiz, and again the
  next day. If you get them right, they come back 3 days later, then a week after that.
- **Two more ways to practice.** Answer from memory before you see any choices, or play a short game with the questions.
- **Choose your language** when the app first opens: English, Spanish, Italian or Hindi. You can change it later from
  the home screen.
- **Find my class** lists our lessons under the curriculum and class they fit.
- **Make a pack** from your own notes, and pass it on like any other.
- **Pass a lesson on** with a moving QR code, or as a file.
- **Favorites and nicknames** put your packs in your own order. They stay on your phone, and are never sent with a pack.
- **A data meter** shows how much you downloaded, and how much you received from friends instead.

AI wrote our lessons, and each one lists its sources. No teacher has checked them, and the app says so on the lesson.

## Run it

You need [Node.js](https://nodejs.org). We have run it with the newest version 22, and with version 26.

```
npm ci
npm run dev
```

- `npm test` runs the fast tests.
- `npm run test:browser` runs the app in a real browser, with a simulated camera. It needs ffmpeg and
  `npx playwright install chromium`. To use your own Chrome instead, set `CHROME_PATH` to it.
- `npm run build` makes the website in `dist/`.

A camera needs an https address, so test on phones with the live website.

## Where things are

| Folder | What is in it |
|---|---|
| `src/screens/` | What students see |
| `src/engine.ts` | The one file the screens use to reach everything else |
| `src/text/` | The app's words, in each language |
| `src/share/` | Cutting a lesson into QR codes, reading them, and putting it back together |
| `src/packs/` | The lesson format, its safety checks, the library and the pack maker |
| `src/quiz/` | Marking, and when a missed question comes back |
| `src/storage/` | Saving lessons and progress on the phone |
| `content/` | The lessons, with their sources |
| `scripts/` | Turning `content/` into the files students download |
| `tests/` | Fast tests, and browser tests in `tests/e2e/` |
| `docs/` | The design, the team's decisions, and the tests for real phones |

Two people build this with different AI tools. `AGENTS.md` says who owns what.

## How a lesson crosses

```mermaid
flowchart LR
  subgraph one [Phone that sends]
    A[Shrink the lesson] --> B[Cut it into pieces]
    B --> C[Show each piece as a QR code, in a loop]
  end
  C -- screen to camera --> D
  subgraph two [Phone that receives]
    D[Collect the pieces, in any order] --> E{Is it exactly what was sent?}
    E -- yes --> F{Is it a safe, complete lesson?}
    F -- yes --> G[Save it]
    E -- no --> H[Say so, and save nothing]
    F -- no --> H
  end
```

- The loop plays in a new order each time, so a piece the camera missed comes round again.
- Every ninth code is a header. It carries the size of the file and its SHA-256 fingerprint. The phone compares
  them at the end.
- If the sending phone changes speed, the other one notices the new codes and starts again by itself. If the sender
  leaves and comes back, it carries on from where it was.
- The fingerprint finds damage. It does not prove who made a lesson.
- A lesson from another phone is never trusted. The app limits its size before and after unpacking, checks every
  field, and shows it only as plain text.

## What does not work yet

- No transfer has been tested between two real phones. The plan is in [docs/two-phone-test.md](docs/two-phone-test.md).
- We have tested in Chrome on a Mac. We have not tested Safari, an iPhone, an Android phone or a real screen reader.
- The other phone needs the internet once, to open Study Pack for the first time.
- No teacher has checked our lessons or their questions.
- AI wrote the translations, and no native speaker has checked them. Most lessons are in Hindi too, but only a few are in
  Spanish or Italian.
- **Find my class** covers a short list of curricula. Our lessons are about single topics, so none of them covers a whole
  course, and no exam board or ministry has approved them.
- A pack that you make can be passed on by QR code or as a file. You cannot add it to the library yet.

## What we did not make

- Sending files by moving QR code is not our idea. [TXQR](https://github.com/divan/txqr) and Decimen did it before us.
- [Kolibri](https://learningequality.org/kolibri/) shares lessons over a local network, with no internet.
- We use React, Vite, vite-plugin-pwa, Dexie, Zod, fflate, qrcode and jsQR.
