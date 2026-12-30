import { sha256 } from '../share/transfer';

// One pack in the library list. scripts/build-packs.ts writes the list and the pack files.
export interface LibraryEntry {
  id: string; title: string; language: string; subject: string; level: string; edition: number;
  questions: number;
  size: number;   // bytes to download
  sha256: string; // the file's fingerprint, checked after downloading
}

const FOLDER = `${import.meta.env.BASE_URL}packs/`;

// The list is saved with the app on the first visit, so this works offline.
export async function fetchList(): Promise<LibraryEntry[]> {
  try { return await (await fetch(`${FOLDER}index.json`)).json(); }
  catch { throw new Error('The pack list is not on this phone yet. Connect to the internet, then try again.'); }
}

// The packs themselves are not saved with the app, because each one uses data.
export async function fetchPack(entry: LibraryEntry): Promise<Uint8Array> {
  const bytes = new Uint8Array(entry.size);
  let reply: Response, got = 0;
  try {
    // "no-cache" makes the browser check for a newer file before using a copy it kept.
    reply = await fetch(`${FOLDER}${entry.id}.studypack`, { cache: 'no-cache' });
    if (reply.ok) {
      const reader = reply.body!.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        got += part.value.length;
        if (got > entry.size) { void reader.cancel(); break; } // too big to be the right file, so stop using data
        bytes.set(part.value, got - part.value.length);
      }
    }
  } catch { throw new Error('You need internet to download this pack.'); }
  if (!reply.ok && reply.status !== 404) throw new Error('This pack could not be downloaded. Try again later.');

  const fingerprint = async () => [...await sha256(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (got !== entry.size || await fingerprint() !== entry.sha256) throw new Error('This pack has changed. Update the app, then try again.');
  return bytes;
}
