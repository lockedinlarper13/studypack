# Laptop and iPhone test

A first real-camera check, for when there is only one phone. It is not the two-phone test, so never copy
these results into `transfer-tests.csv`. The two-phone test is in the [README](../README.md).

**Which version:** these steps are for the website with an "Add the 10 KB test file" button on its first page,
as it was on December 30, 2026. The new screens, headed "My packs", do not have that button. On those, make the
file on the laptop with `node tests/e2e/test-file.mjs ~/Desktop`, then use Receive a pack > Choose File
wherever a step says to press that button. To start with the iPhone, send it the file with AirDrop.

## Get ready, with internet

1. iPhone: open https://lockedinlarper13.github.io/studypack/ in Safari.
2. Tap Share, then Add to Home Screen. Share may be inside the ⋯ menu.
3. Open Study Pack from the Home Screen, not from Safari. Wait for "Works offline".
4. Turn on airplane mode, and check that Wi-Fi is off too.
5. Close the app and open it again. It should still open and say "Works offline".
6. Laptop: open the same address in Chrome and wait for "Works offline".
7. Turn off the laptop's Wi-Fi and refresh the page. It should still open.

If either one says "A new version is ready", press Update now before you start.

## Laptop to iPhone, 5 tries

1. Laptop: press Add the 10 KB test file, then Pass on, then Start showing the code.
2. iPhone: tap Receive a pack, then Open the camera. Allow the camera if it asks.
3. Hold the iPhone so the whole code is in the frame.
4. It worked if the iPhone says "Checked and saved" within 60 seconds. Write down the seconds it shows.
5. If not, tap Stop and write down "failed".
6. Tap Receive another for the next try, or Open the camera if the last one failed.

## iPhone to laptop, 5 tries

1. Laptop: press Pause, then ← Packs, then Receive a pack, then Open the camera. Allow the camera.
2. iPhone: tap ← Packs, then Pass on, then Start showing the code.
   If there is no pack, tap Add the 10 KB test file first.
3. Hold the iPhone about 8 inches (20 cm) from the laptop's camera. If nothing happens, move it slowly
   closer and further away.
4. Score it the same way: "Checked and saved" within 60 seconds, or "failed".

This direction may be harder, because many laptop cameras blur things held close. If it fails, that does
not mean two phones will fail.

If a direction fails 2 times or more, choose the Slow speed on the sending side and do 5 more.

## Results

Only a person who did the try can give a result. Failures count too.

| Date | Direction | Try | Worked? | Seconds | Speed | Light |
|---|---|---|---|---|---|---|

No tries yet.
