# Two-phone test

For the team, by January 8. Only one phone so far? Do the [laptop and iPhone test](laptop-iphone-test.md) first.

Only a person who did a try can write down its result. Failures count too.

## Get ready once, with internet

1. Open https://lockedinlarper13.github.io/studypack/ on both phones. On iPhone, add it to the Home Screen and open
   it from there. If it asks for a language, choose English, because this page uses the English names of the buttons.
2. Make the 10 KB test file on a computer: `node tests/e2e/test-file.mjs ~/Desktop`. Send it to phone A.
3. Phone A: Receive a pack > Choose a file, and pick `transfer-test-10kb.studypack`.
4. Both phones: wait for "Works offline". Turn on airplane mode, and turn off Wi-Fi and Bluetooth.
5. Close the app and open it again on both. It should still load.

## 20 tries at Normal speed, 10 each way

Every try counts, from the first one. Do not start again after a bad one, and do not leave any out.

A try worked if the pack arrived whole within a minute: the other phone says "Arrived whole and saved" within 60 seconds.

**Tries 1 to 10: phone A sends**

1. Phone A: under 10 KB transfer test, Share > Start showing the code. Leave the speed on Normal, and leave any other
   packs alone.
2. Phone B: Receive a pack > Open the camera. Hold it so the whole code is in the frame.
3. If a minute passes and it has not arrived, press Stop. That try failed.
4. Write the result down, failures too. See below.
5. Delete the pack from phone B before the next try, but keep it after the last one.

**Tries 11 to 20: phone B sends**

Delete the pack from phone A, and do the same with the phones swapped. If nothing arrived in the first 10 tries, phone B
does not have the pack. Turn airplane mode off, give it the test file as in "Get ready once", and turn airplane mode on.

**Pass mark:** 9 in 10, so 18 of the 20. If fewer worked, sharing as a file becomes the main way.

### Only if a phone cannot read the normal codes

That means the count of pieces stays at 0, or stops before the end. Then do 10 more tries with the sending phone on Slow.
Give each of these 3 minutes, because Slow shows fewer codes a second and puts less in each one. Write down which two
phones needed it. Slow tries are counted apart. They never join or replace the 20.

### Writing the results down

One row for each try, in `docs/transfer-tests.csv`. When a try works, the receiving phone shows a row to copy. It shows it
only for the 10 KB test pack, so students never see it. Then change the words in capitals:

- `SENDER` and `RECEIVER`: the kind of phone, such as the model. Never a person's name.
- `SPEED`: `normal` or `slow`.
- `LIGHTING`: such as daylight, or a lamp.

For a try that failed, there is no row to copy. Fill in this one, and leave the empty places empty:
`DATE,SENDER,RECEIVER,SPEED,BYTES,,no,,LIGHTING`
`BYTES` is the size of the test file. The computer printed it when you made the file.

## Pass one lesson on twice

"The whole class can have it" is only true if a phone that received a lesson can send it on.

1. Phone A: download any lesson from the library, before turning on airplane mode.
2. Phone A sends it to phone B. Phone B: tap Open this pack, and check that the lesson and the quiz are there.
3. Phone B sends it to a third device that does not have it. A laptop is fine.
4. Write down whether each step worked, and the seconds on the screen. Do not put these in `transfer-tests.csv`,
   because the pack is not the 10 KB one.

| Date | Lesson | A to B: worked? seconds | B to third device: worked? seconds | Devices |
|---|---|---|---|---|

No tries yet.
