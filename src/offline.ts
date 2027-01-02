// Is the app really saved on this phone? A browser can call our service worker ready although it saved nothing, because a
// piece of it was lost on the way. So this looks in the phone's storage for what this page needs to open again.
import { getRest } from './screens/later';

// Undefined means that the storage cannot be read, so nobody knows.
export async function isSaved(): Promise<boolean | undefined> {
  // The page names its own files: the main script, and the student's language (src/before.ts adds that one).
  const named = [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[rel=stylesheet], link[rel=modulepreload]')].map((e) => ('src' in e ? e.src : e.href));
  const others = await getRest().then((rest) => [rest.address], () => []); // did not come now: the files above still tell, because a browser saves all or none
  try {
    const found = await Promise.all([new URL('index.html', document.baseURI).href, ...named, ...others].map((file) => caches.match(file, { ignoreSearch: true, ignoreVary: true })));
    return found.every(Boolean);
  } catch { return undefined; }
}

let repairing = false;
export const isRepairing = () => repairing; // the worker that comes now is not a new version, so nobody has to be told

// For "Try again". An empty service worker stays for ever: the browser finds nothing new at its address, so it never fills it,
// and gives the same one back even after it was removed. At another address it is new, and all files are saved. It comes
// beside the old one and takes over only when it is complete, so a failed try takes nothing away. Then the usual address
// again, or the app would offer the repair as a new version. The packs and answers are in the database, which this does not touch.
export async function replaceEmptyWorker(): Promise<void> {
  const now = await navigator.serviceWorker?.getRegistration();
  if (!now?.active || await isSaved() !== false) return;
  const usual = now.active.scriptURL.split('?')[0]!;
  repairing = true;
  try {
    for (const address of [`${usual}?${Date.now()}`, usual]) await takeOver(await navigator.serviceWorker.register(address, { scope: now.scope }));
  } finally { repairing = false; }
}

function takeOver({ installing, waiting }: ServiceWorkerRegistration): Promise<void> {
  const worker = installing ?? waiting;
  return new Promise((done, failed) => {
    if (!worker) { done(); return; }
    const step = () => {
      if (worker.state === 'installed') { worker.postMessage({ type: 'SKIP_WAITING' }); setTimeout(failed, 5000); } // an empty one does not answer
      else if (worker.state === 'activated') done();
      else if (worker.state === 'redundant') failed();
    };
    worker.addEventListener('statechange', step); step();
  });
}
