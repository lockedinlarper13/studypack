// The one file the screens use. How to use each call: docs/for-the-front-end.md
// If a call fails, it throws an Error whose message can be shown to the student.
import { fetchList, fetchPack, type LibraryEntry } from './packs/library';
import { encodePack, PackSchema, type Pack } from './packs/pack';
import { BLOCKED, db, readPack, savePack as store, type StoredPack } from './storage/db';

export type { LibraryEntry, Pack, StoredPack };
export { makeFrames, playlist, Receiver, type Outgoing } from './share/transfer';

// ---- Packs on this phone ----

export interface PackSummary {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  size: number;      // bytes
  savedAt: number;   // milliseconds, as in new Date(savedAt)
  questions: number;
  due: number;       // missed questions ready to try again (0 until the quiz engine is built)
  sameIdAsAnother: boolean; // two different packs share an id, so show something to tell them apart
}

// Two packs with one id are stored as "id" and "id~fingerprint".
const plainId = (id: string) => id.split('~')[0]!;
const reading = <T>(work: PromiseLike<T>) => Promise.resolve(work).catch(() => { throw new Error(BLOCKED); });

async function find(id: string): Promise<StoredPack> {
  const row = await reading(db.packs.get(id));
  if (!row) throw new Error('That pack is no longer on this phone.');
  return row;
}

export async function listPacks(): Promise<PackSummary[]> {
  const rows = await reading(db.packs.orderBy('savedAt').reverse().toArray());
  return rows.map(({ bytes, ...row }) => ({
    ...row, size: bytes.length, due: 0,
    sameIdAsAnother: rows.some((other) => other.id !== row.id && plainId(other.id) === plainId(row.id)),
  }));
}

export async function openPack(id: string): Promise<Pack> {
  return readPack((await find(id)).bytes);
}

// Say how the pack arrived, so the data meter can count it once that is built.
export function savePack(bytes: Uint8Array, _via?: 'camera' | 'file'): Promise<StoredPack> {
  return store(bytes);
}

export async function deletePack(id: string): Promise<void> {
  await reading(db.packs.delete(id));
}

// False means the phone may clear saved packs when it runs low on space.
export async function storageIsSafe(): Promise<boolean> {
  return await navigator.storage?.persisted?.().catch(() => false) ?? false;
}

// ---- Sharing ----

export async function getPackFile(id: string): Promise<{ bytes: Uint8Array; fileName: string }> {
  return { bytes: (await find(id)).bytes, fileName: `${plainId(id)}.studypack` };
}

// ---- Library ----

// Works offline: the list is saved with the app. Downloading a pack needs internet.
export function getLibrary(): Promise<LibraryEntry[]> {
  return fetchList();
}

export async function downloadPack(entry: LibraryEntry): Promise<StoredPack> {
  return store(await fetchPack(entry));
}

// ---- For development ----

export async function addSamplePack(): Promise<StoredPack> {
  if (!import.meta.env.DEV) throw new Error('The sample pack is only for development.');
  const sample = await import('../content/sample-sums.json');
  return store(encodePack(PackSchema.parse(sample.default)));
}

// ---- Not built yet: the types are final, the calls are not ----

export interface Round {
  packId: string;
  question: { prompt: string; choices: string[] };
  done: number; total: number; rightFirstTry: number;
  queue: number[]; missed: number[]; // for the engine only
}
export interface AnswerResult {
  correct: boolean; rightChoice: number; explanation: string; rightFirstTry: number;
  next: Round | null; // null when the round is finished
}
export interface Meter { downloaded: number; byCamera: number; asFile: number } // bytes

const notYet = (what: string) => Promise.reject(new Error(`${what} is not built yet.`));

// Null when there is nothing to ask.
export function startRound(_packId: string, _which: 'all' | 'due'): Promise<Round | null> { return notYet('The quiz'); }
export function answer(_round: Round, _choice: number): Promise<AnswerResult> { return notYet('The quiz'); }
export function getMeter(): Promise<Meter> { return notYet('The data meter'); }
