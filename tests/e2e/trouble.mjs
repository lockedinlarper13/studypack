// What makes a screen hard to use: too wide, too small to tap, or without a name for a screen reader.
export const trouble = (page) => page.evaluate(() => {
  const found = [], wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 0) found.push(`${wide} px too wide`);
  for (const e of document.querySelectorAll('main :is(button, input, textarea, select, summary)')) {
    if (!e.checkVisibility()) continue;
    const { width, height } = (e.type === 'radio' ? e.closest('label') : e).getBoundingClientRect(), name = e.getAttribute('aria-label') || e.labels?.[0]?.innerText || e.innerText;
    if (width < 44 || height < 44) found.push(`${name || e.tagName} is ${Math.round(width)} by ${Math.round(height)}`);
    if (!name?.trim()) found.push(`${e.outerHTML.slice(0, 60)} has no name`);
    if (e.type !== 'radio' && /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16) found.push(`${name} makes an iPhone zoom in`);
  }
  return found.join('; ');
});
