// The text size a student sets in their browser. Not `font-size` on the page: that makes the words bigger too, but a media
// query in em goes by the browser's setting, so it would not notice.
const browsers = new WeakMap();
export async function textSize(page, percent) {
  if (!browsers.has(page)) browsers.set(page, await page.context().newCDPSession(page));
  const px = 16 * percent / 100;
  await browsers.get(page).send('Page.setFontSizes', { fontSizes: { standard: px } });
  return px === await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)); // false if the page keeps its own size
}
