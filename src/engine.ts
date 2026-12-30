// The one file the screens use. How to use each call: docs/for-the-front-end.md
// If a call fails, it throws an Error whose message can be shown to the student.
import { fetchList, fetchPack, type LibraryEntry } from './packs/library';
import { encodePack, PackSchema, type Pack } from './packs/pack';
import {
  db, deletePack as remove, dueCounts, findPack, meterTotals, reading, readPack, savePack as store, type StoredPack,
} from './storage/db';

export type { LibraryEntry, Pack, StoredPack };
export { makeFrames, playlist, Receiver, type Outgoing } from './share/transfer';
export { answer, startRound } from './quiz/session';

// ---- Packs on this phone ----

export interface PackSummary {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  size: number;      // bytes
  savedAt: number;   // milliseconds, as in new Date(savedAt)
  questions: number;
  due: number;       // missed questions ready to try again
  sameIdAsAnother: boolean; // two different packs share an id, so show something to tell them apart
}

// Two packs with one id are stored as "id" and "id~fingerprint".
const plainId = (id: string) => id.split('~')[0]!;

export async function listPacks(): Promise<PackSummary[]> {
  const rows = await reading(db.packs.orderBy('savedAt').reverse().toArray());
  const due = await reading(dueCounts(Date.now()));
  return rows.map(({ bytes, ...row }) => ({
    ...row, size: bytes.length, due: due.get(row.id) ?? 0,
    sameIdAsAnother: rows.some((other) => other.id !== row.id && plainId(other.id) === plainId(row.id)),
  }));
}

export async function openPack(id: string): Promise<Pack> {
  return readPack((await findPack(id)).bytes);
}

// Say how the pack arrived, or the data meter cannot count it.
export function savePack(bytes: Uint8Array, via?: 'camera' | 'file'): Promise<StoredPack> {
  return store(bytes, via);
}

// Its list of missed questions goes too, so ask the student first.
export function deletePack(id: string): Promise<void> {
  return reading(remove(id));
}

// False means the phone may clear saved packs when it runs low on space.
export async function storageIsSafe(): Promise<boolean> {
  return await navigator.storage?.persisted?.().catch(() => false) ?? false;
}

// ---- Sharing ----

export async function getPackFile(id: string): Promise<{ bytes: Uint8Array; fileName: string }> {
  return { bytes: (await findPack(id)).bytes, fileName: `${plainId(id)}.studypack` };
}

// ---- Library ----

// Works offline: the list is saved with the app. Downloading a pack needs internet.
export function getLibrary(): Promise<LibraryEntry[]> {
  return fetchList();
}

export async function downloadPack(entry: LibraryEntry): Promise<StoredPack> {
  return store(await fetchPack(entry), 'download');
}

// ---- Quiz: startRound and answer ----

// startRound(packId, 'all' or 'due') gives a Round, or null when there is nothing to ask.
export interface Round {
  packId: string;
  question: { prompt: string; choices: string[] };
  done: number; total: number; rightFirstTry: number;
  queue: number[]; missed: number[]; // for the engine only
}
// answer(round, choice) saves the answer and gives this. A second tap on the same round changes nothing.
export interface AnswerResult {
  correct: boolean; rightChoice: number; explanation: string; rightFirstTry: number;
  next: Round | null; // null when the round is finished
  notSaved?: string;  // a message to show: it was marked, but the phone could not save it
}

// ---- Data meter ----

export interface Meter { downloaded: number; byCamera: number; asFile: number } // bytes

// Each pack is counted once for each way it arrived, even if it is deleted later.
export async function getMeter(): Promise<Meter> {
  const { download, camera, file } = await reading(meterTotals());
  return { downloaded: download, byCamera: camera, asFile: file };
}

// ---- For development ----

export async function addSamplePack(): Promise<StoredPack> {
  if (!import.meta.env.DEV) throw new Error('The sample pack is only for development.');
  const sample = await import('../content/sample-sums.json');
  return store(encodePack(PackSchema.parse(sample.default)));
}
