# Laptop and iPhone test

A first real-camera check, for when there is only one phone. It is not the two-phone test, so never copy
these results into `transfer-tests.csv`. The two-phone test has [its own page](two-phone-test.md).

These steps fit the version whose first screen says "Study offline. Share with friends."

## Get ready, with internet

1. Laptop: make the test file. In the project folder, run `node tests/e2e/test-file.mjs ~/Desktop`. It puts
   `transfer-test-10kb.studypack` on the desktop.
2. Laptop: open https://lockedinlarper13.github.io/studypack/ in Chrome and wait for "Works offline".
3. Laptop: press Receive a pack, then Choose a file, and pick that file. "10 KB transfer test" is now in the list.
4. iPhone: open the same address in Safari. Tap Safari's own Share button, then Add to Home Screen.
   It may be inside the ⋯ menu.
5. iPhone: open Study Pack from the Home Screen, not from Safari. Wait for "Works offline".
6. iPhone: turn on airplane mode, and check that Wi-Fi is off too. Close the app and open it again. It should
   still open and say "Works offline".
7. Laptop: turn off Wi-Fi and refresh the page. It should still open.

If either one says "A new version is ready", press Update now before you start.

There may be other packs in the list, such as "Working with percentages". Leave them there. Always use the
buttons under **10 KB transfer test**, so every try sends the same amount.

## Laptop to iPhone, 5 tries

1. Laptop: under 10 KB transfer test, press Share, then Start showing the code.
2. iPhone: tap Receive a pack, then Open the camera. Allow the camera if it asks.
3. Hold the iPhone so the whole code is in the frame.
4. It worked if the iPhone says "Arrived whole and saved" within 60 seconds. Write down the seconds it shows.
5. If not, tap Stop and write down "failed".
6. Tap Receive another for the next try, or Open the camera if the last one failed. There is no need to delete
   the pack first: the app keeps one copy.

## iPhone to laptop, 5 tries

1. Laptop: press Pause, then ← Packs, then Receive a pack, then Open the camera. Allow the camera.
2. iPhone: tap ← Packs. Under 10 KB transfer test, tap Share, then Start showing the code.
   If all 5 tries above failed, the iPhone does not have that pack. Turn airplane mode off, send it the file
   with AirDrop and save it to Files. Open it in the app with Receive a pack, then Choose a file. Then turn
   airplane mode back on.
3. Hold the iPhone about 8 inches (20 cm) from the laptop's camera. If nothing happens, move it slowly
   closer and further away.
4. Score it the same way: "Arrived whole and saved" within 60 seconds, or "failed".

This direction may be harder, because many laptop cameras blur things held close. If it fails, that does
not mean two phones will fail.

If a direction fails 2 times or more, choose the Slow speed on the sending side and do 5 more. Give each of these 3 minutes,
not 60 seconds, because Slow shows fewer codes a second and puts less in each one. Count them apart.

## Results

Only a person who did the try can give a result. Failures count too.

| Date | Direction | Try | Worked? | Seconds | Speed | Light |
|---|---|---|---|---|---|---|

No tries yet.
