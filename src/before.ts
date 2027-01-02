// Runs inside the page itself, before the app's script has arrived. vite.config.ts puts it there as text, so it must stand
// alone: nothing from another file, only what it is given.
export type Said = { slow: string; failed: string; again: string };

export function before(files: Record<string, string>, words: Record<string, Said>): void {
  let chosen: string | null = null;
  try { chosen = localStorage.getItem('language'); } catch { /* blocked */ }
  const code = (chosen || navigator.language || 'en').split('-')[0]!, said = words[code] ?? words.en!;

  // Asks for the student's language together with the script. Otherwise a slow phone asks for it only once the script has
  // arrived. It picks the language as src/language.ts does. If it picks wrong or fails, the app still loads the right one itself.
  if (files[code]) {
    const link = document.createElement('link');
    link.rel = 'modulepreload'; link.href = files[code];
    document.head.append(link);
  }

  // Nobody should look at an empty page for ever. #waiting is the top bar in index.html, and it goes when the app takes over.
  let failed = false;
  const say = (text: string, button: boolean) => {
    const bar = document.getElementById('waiting');
    if (!bar || failed) return;
    failed = button;
    bar.nextElementSibling?.remove();
    const main = document.createElement('main'), line = document.createElement('p');
    main.lang = words[code] ? code : 'en'; main.dir = 'auto';
    line.className = 'warn'; line.setAttribute('role', 'alert'); line.textContent = text;
    main.append(line);
    if (button) {
      const again = document.createElement('button');
      again.className = 'main'; again.textContent = said.again; again.onclick = () => location.reload();
      main.append(again);
    }
    bar.after(main);
  };
  setTimeout(say, 15_000, said.slow, false);
  setTimeout(say, 90_000, said.failed, true);
  addEventListener('error', (e: Event) => { if (e instanceof ErrorEvent || e.target instanceof HTMLScriptElement) say(said.failed, true); }, true);
}
