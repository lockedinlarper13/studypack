// After the screen changes, taps and keys do nothing for 400 ms, from when it is drawn. This waits just as long, also when
// the computer is busy. For pages in real time.
export const calm = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 420)))));
export const press = async (page, at) => { await at.waitFor(); await calm(page); await at.click(); };

// A slow phone, busy drawing. A tap made while the page is busy waits in line, and is handled only once the new buttons
// are there. Here the new button covers the whole screen, so the second tap of an impatient finger always lands on it.
// That is the worst case.

// Presses `first`, and `apart` milliseconds later the same spot again. `then` is the button that appears in between.
// `freeze`: how long the page is busy as soon as it appears. `slower`: how many times slower the processor is.
// `stamp`: the second tap is still sent after `apart`, but it carries a time this many milliseconds after the first. So it was
// made before the new button was there, and the page gets it after.
// Gives back `made`: true if the page got the second tap after the freeze, and it was made before the end of it, because
// otherwise it proves nothing. Then try again with a new page: a busy computer was late, not the app. And `tap`,
// to tap the same spot once more. The page must run in real time, because a pretend clock also changes the times of taps.
export async function secondTap(page, { first, then, freeze = 0, slower = 1, apart, stamp, finger = false }) {
  const phone = await page.context().newCDPSession(page);
  await page.locator(first).first().scrollIntoViewIfNeeded();
  const b = await page.locator(first).first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.addStyleTag({ content: `${then} { position: fixed !important; inset: 0; z-index: 99; min-height: 100vh }` });
  await page.evaluate(([then, freeze]) => {
    window.taps = []; addEventListener('click', (e) => window.taps.push({ made: e.timeStamp, handled: performance.now() }), true);
    const seen = new MutationObserver(() => { if (!document.querySelector(then)) return; seen.disconnect(); const from = performance.now(); window.froze = from; while (performance.now() < from + freeze); });
    seen.observe(document.body, { childList: true, subtree: true, attributes: true });
  }, [then, freeze]);
  await phone.send('Emulation.setCPUThrottlingRate', { rate: slower });
  // Sent without waiting for an answer, because a busy page gives none. Each carries the time it was made, as a real tap does.
  const now = () => Date.now() / 1000;
  const tap = (at = now()) => Promise.all(finger
    ? [phone.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp: at }), phone.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at + .02 })]
    : ['mousePressed', 'mouseReleased'].map((type) => phone.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, timestamp: at })));
  const began = now(), one = tap(began); await new Promise((done) => setTimeout(done, apart)); const two = tap(stamp === undefined ? undefined : began + stamp / 1000); await one; await two;
  await page.waitForTimeout(200); await phone.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const { taps, froze } = await page.evaluate(() => ({ taps: window.taps, froze: window.froze })), second = taps[1];
  const made = taps.length === 2 && (!freeze || (second.made < froze + freeze && second.handled >= froze + freeze));
  return { made, tap: () => tap(), before: second && froze - second.made, name: `${freeze ? `frozen for ${freeze} ms` : `${slower} times slower`}: a second ${finger ? 'tap' : 'click'} after ${stamp ?? apart} ms${stamp === undefined ? '' : ', which the page gets late'}${made ? '' : ` (it was not made in time: ${JSON.stringify([taps, froze])})`}` };
}
