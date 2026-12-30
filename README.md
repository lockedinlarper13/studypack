# Study Pack (working name)

Pass study packs from phone to phone with no internet, using moving QR codes.
Built for Cosmo Hacks 2026.

**Status:** early test build. It has a 10 KB test file, not lessons or quizzes yet.
It has passed a simulated-camera test, but has not been tested on real phones.

## Publish it (needed for phone testing)
Cameras and offline mode need an https address.
1. Create an empty **public** GitHub repository.
2. In Settings > Pages, set Source to **GitHub Actions**.
3. In this folder:
   ```
   git add -A && git commit -m "Offline app and QR transfer test"
   git remote add origin https://github.com/YOU/REPO.git
   git push -u origin main
   ```
4. Wait for the green tick in the Actions tab. The address is on the Pages screen.

## Two-phone test
Only one phone so far? Do the [laptop and iPhone test](docs/laptop-iphone-test.md) first. The steps below open
a file, so they work on the website both before and after the new screens (the ones headed "My packs") go live.

Get ready once, with internet:
1. Open the address on both phones. On iPhone, add it to the Home Screen and open it from there.
2. Make the 10 KB test file on a computer: `node tests/e2e/test-file.mjs ~/Desktop`. Send it to phone A.
3. Phone A: Receive a pack > Choose File, and pick `transfer-test-10kb.studypack`.
4. Both phones: wait for "Works offline". Turn on airplane mode, and turn off Wi-Fi and Bluetooth.
5. Close the app and open it again on both. It should still load.

Do this 10 times with phone A sending:
1. Phone A: Pass on > Start showing the code.
2. Phone B: Receive a pack > Open the camera. Hold it so the whole code is in the frame.
3. It worked if phone B says "Checked and saved" within 60 seconds. If not, press Stop: that try failed.
4. Write the result in `docs/transfer-tests.csv`, failures too. Phone B shows the row to copy when it works.
5. Delete the pack from phone B before the next try.

Pass mark: 9 of 10. If it does worse, do 10 more on the Slow speed and note that. If there is time, swap
which phone sends and do 10 more.

## Work on it
`npm install`, then `npm run dev`. `npm test` runs the fast tests.
`npm run test:browser` runs the storage, engine and library tests and the simulated phone test (needs
ffmpeg and `npx playwright install chromium`).

Two people work on this with different AI tools. `AGENTS.md` has the shared rules and says who owns
what. Building screens? Start with `docs/for-the-front-end.md`.

## How a transfer works
The pack is compressed and cut into pieces. Each piece becomes a QR code in a shuffled loop.
The receiver collects pieces in any order, checks the SHA-256 fingerprint, validates the pack, then saves it.
- `src/share/transfer.ts`: cutting and rebuilding
- `src/share/decoder.worker.ts`: reading codes
- `src/packs/pack.ts`: pack format and safety checks

## Credits
Sending files by moving QR code is an existing idea; see TXQR and Decimen.
Built with React, Vite, vite-plugin-pwa, Dexie, Zod, fflate, qrcode and jsQR.
