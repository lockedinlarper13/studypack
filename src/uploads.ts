// Sending a pack to the public library, and reporting one. Uploads are closed: the app has neither, until it is built with
// VITE_UPLOADS, the address of our upload program. docs/upload-design.md says what has to happen first.
// What the program answers is only compared with the codes we know. Its words are never shown.
import { MAX_PACK_BYTES, decodePack, encodePack, type Pack } from './packs/pack';
import { db, findPack, printOf, reading } from './storage/db';
import { Problem, type Key } from './text/words';

export const uploadsOpen = Boolean(import.meta.env.VITE_UPLOADS);
export const REASONS = ['wrong', 'copied', 'name', 'harmful'] as const; // the ones scripts/uploads/program.ts takes
export type Reason = (typeof REASONS)[number];

// Only a pack that was made on this phone. The data meter remembers what came from somewhere else. A phone with an older
// version of the app may have forgotten, so the student is asked too.
export async function canOffer(id: string): Promise<boolean> {
  const pack = decodePack((await findPack(id)).bytes), print = await printOf(pack);
  return pack.madeBy === 'student' && !await reading(db.meter.where('[way+hash]').anyOf([['camera', print], ['file', print], ['download', print]]).count());
}

// What will be sent, for the student to read first: the same pack, and nothing that the file on this phone may have around it.
export async function offer(id: string): Promise<{ pack: Pack; bytes: Uint8Array }> {
  const pack = decodePack((await findPack(id)).bytes);
  return { pack, bytes: encodePack(pack) };
}

// Gives the code of the answer, or nothing when there is none: no internet, or the page of a Wi-Fi that wants a password.
async function ask(body: BodyInit, type: string): Promise<unknown> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 90_000); // the program itself waits for a minute
  try {
    const reply = await fetch(import.meta.env.VITE_UPLOADS as string, {
      method: 'POST', headers: { 'content-type': type }, body, signal: stop.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    });
    return (await reply.json() as { code?: unknown } | null)?.code;
  } catch { return undefined; } finally { clearTimeout(timer); }
}
type Say = Extract<Key, `upload.${string}` | `report.${string}` | 'error.tooBig'>;
function stop(said: unknown, known: Record<string, Say>, other: Say): never {
  const say: Key = known[Object.keys(known).find((code) => code === said) ?? ''] ?? other;
  throw new Problem(say as 'upload.failed'); // none of them has a {value} to fill in
}

export async function sendPack(bytes: Uint8Array): Promise<void> {
  if (bytes.length > MAX_PACK_BYTES) throw new Problem('error.tooBig');
  const said = await ask(bytes as BufferSource, 'application/octet-stream');
  if (said !== 'saved') stop(said, { known: 'upload.known', full: 'upload.closed', busy: 'upload.busy', 'not-ours': 'upload.notOurs', 'not-a-pack': 'upload.notOurs', 'too-big': 'error.tooBig' }, 'upload.failed');
}

export async function reportPack(id: string, reason: Reason): Promise<void> {
  const said = await ask(JSON.stringify({ id, reason }), 'application/json');
  if (said !== 'reported') stop(said, { 'unknown-pack': 'report.gone', full: 'report.closed', busy: 'report.busy' }, 'report.failed');
}
