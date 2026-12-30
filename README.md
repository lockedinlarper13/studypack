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
1. Open the address on both phones. On iPhone, add it to the Home Screen and open it from there.
2. Wait for "Works offline", then turn on airplane mode and turn off Wi-Fi on both.
3. Close and reopen the app. It should still load.
4. Phone A: Add the 10 KB test file > Pass on > Start showing the code.
5. Phone B: Receive a pack > Open the camera.
6. Record the result in `docs/transfer-tests.csv`, failures too. Do 10 tries per pair, and swap roles.

Pass mark: 9 of 10. If it struggles, try the Slow speed and note that.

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
