// Every computer has its own letters. In DejaVu Sans, as on GitHub's Linux, a word is up to a quarter wider than on a Mac, and
// then it may not fit. So that this shows on any computer, a page can be looked at in other letters than its own:
//   'wide'   a little wider than DejaVu Sans. They come from the fonts that are already there: DejaVu Sans on Linux, or
//            Verdana (which has no Arabic) and Tahoma on a Mac or Windows.
//   'Arial'  ordinary letters, as wide on every computer: Linux has Liberation Sans for it, which was made to be.
//   ''       its own again.
const WIDE = [['400', ''], ['600 900', ' Bold']].map(([weight, name]) => [['U+0-5FF, U+1E00-FFFF', 'Verdana'], ['U+600-6FF', 'Tahoma']].map(([range, font]) =>
  `@font-face { font-family: wide; font-weight: ${weight}; size-adjust: 108%; unicode-range: ${range}; src: local("DejaVu Sans${name}"), local("${font}${name}") }`).join('')).join('');
export const letters = (page, font) => page.evaluate(async ([font, faces]) => {
  const sheet = globalThis.letters ??= new CSSStyleSheet(); // kept, because putting it in and taking it out is quick
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
  if (!font) return;
  sheet.replaceSync(`${faces} * { font-family: ${font}, system-ui, sans-serif !important }`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  await Promise.allSettled([...document.fonts].filter((face) => face.family === font).map((face) => face.load()));
}, [font, font === 'wide' ? WIDE : '']);
