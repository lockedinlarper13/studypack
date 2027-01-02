// The one file the screens use. How to use each call: docs/for-the-front-end.md
// If a call fails, it throws an Error whose message can be shown to the student, in their language.
// `code` says which error it is, such as 'error.packGone', whatever the language.
import sample from '../content/sample-sums.json'; // not fetched later: on a slow phone that kept the first buttons waiting
import { getLanguage, languageNow, rememberLanguage } from './language';
import { fetchCurricula, fetchList, fetchPack, inLanguage, type Course, type Curriculum, type LibraryEntry } from './packs/library';
import type { PackDraft } from './packs/make';
import { decodePack, encodePack, packLabel as labelOf, PackSchema, TEST_PACK, type Pack } from './packs/pack';
import {
  aboutPack, db, dueCounts, fingerprint, findPack, matchStarter, meterTotals, reading, savePack as store, type StoredPack,
} from './storage/db';
import { makePack as makeAndStore, type DraftSummary } from './storage/drafts';
import { messageFor } from './text/format';
import { loadWords, translateLabel } from './text/words';

export type { Course, Curriculum, DraftSummary, LibraryEntry, Pack, PackDraft, StoredPack };
export { getLanguage } from './language';
export { getMyClass, rememberMyClass } from './my-class'; // the last choice in "Find my class"
export { TEST_PACK };
export { makeFrames, playlist, Receiver, type Outgoing } from './share/transfer';
export { answer, answerRecall, markRecall, playGame, recallChoices, savedRound, startGame, startRecall, startRound } from './quiz/session';
export { deletePack } from './storage/db'; // its missed questions and best game score go too, so ask the student first
export { canOffer, offer as offerPack, REASONS, reportPack, sendPack, uploadsOpen, type Reason } from './uploads'; // closed for now: see that file
export { deleteDraft, listDrafts, newDraftId, openDraft, saveDraft } from './storage/drafts';

// ---- Language ----

// getLanguage() gives the student's choice, such as 'es', or null if they have not chosen yet.
// Call this when they choose. The words on the screen change by themselves. Then load the lists again: the library,
// the courses, the labels and the starter pack follow it.
export async function setLanguage(code: string): Promise<void> {
  rememberLanguage(code);
  await loadWords(code);
  // Last, because words can be slow to arrive, and until the lists are loaded again they still name the old pack.
  await matchStarter().catch(() => {}); // the choice still counts if the pack cannot change
}

// ---- Packs on this phone ----

export interface PackSummary {
  id: string; title: string; subject: string; language: string; level: string; edition: number;
  curriculum?: string; class?: string; // for finding packs for your own class
  label: string | null; // who wrote it. Show this on the pack
  size: number;      // bytes
  sha256: string;    // the file's fingerprint. A library pack is on this phone only if it has the same one. Anyone can copy the rest
  savedAt: number;   // milliseconds, as in new Date(savedAt)
  questions: number;
  due: number;       // missed questions ready to try again
  sameIdAsAnother: boolean; // two different packs share an id, so show something to tell them apart
  olderVersion: boolean;    // the newer edition from our library is on this phone too, so say that this is the older one
}

const translated = <T extends { label: string | null; level: string }>(about: T): T => ({ ...about, label: translateLabel(about.label), level: translateLabel(about.level) });
// Who wrote a pack, for the screen where it is read. Null once a person has checked every question.
export const packLabel = (pack: Pack) => translateLabel(labelOf(pack));

// Two packs with one id are stored as "id" and "id~fingerprint".
const plainId = (id: string) => id.split('~')[0]!;

export async function listPacks(): Promise<PackSummary[]> {
  const rows = await reading(db.packs.orderBy('savedAt').reverse().toArray());
  const due = await reading(dueCounts(Date.now()));
  // Saved before packs had labels. If today's rules refuse it, it stays in the list, so it hides no others and can be deleted.
  const older = (bytes: Uint8Array) => { try { return aboutPack(decodePack(bytes)); } catch (e) { return { label: messageFor(e) }; } };
  const twins = (id: string) => rows.filter((other) => other.id !== id && plainId(other.id) === plainId(id));
  const prints = new Map(await Promise.all(rows.map(async (row) => [row.id, await fingerprint(row.bytes)] as const)));
  // Anyone can write a higher edition on a pack with our id, so only the pack in our library's list makes another one older.
  const ours = new Set(rows.some((row) => twins(row.id).length) ? (await fetchList().catch(() => [])).map((p) => p.sha256) : []);
  return rows.map(({ bytes, ...row }) => translated({
    ...row, ...(row.label === undefined && older(bytes)),
    size: bytes.length, sha256: prints.get(row.id)!, due: due.get(row.id) ?? 0,
    sameIdAsAnother: twins(row.id).length > 0,
    olderVersion: twins(row.id).some((other) => other.edition > row.edition && ours.has(prints.get(other.id)!)),
  }));
}

export async function openPack(id: string): Promise<Pack> {
  const pack = decodePack((await findPack(id)).bytes);
  return { ...pack, level: translateLabel(pack.level) };
}

// Say how the pack arrived, or the data meter cannot count it.
export async function savePack(bytes: Uint8Array, via?: 'camera' | 'file'): Promise<StoredPack> {
  return translated(await store(bytes, via));
}

// False means the phone may clear saved packs when it runs low on space.
export async function storageIsSafe(): Promise<boolean> {
  return await navigator.storage?.persisted?.().catch(() => false) ?? false;
}

// ---- Sharing ----

export async function getPackFile(id: string): Promise<{ bytes: Uint8Array; fileName: string }> {
  return { bytes: (await findPack(id)).bytes, fileName: `${plainId(id)}.studypack` };
}

// ---- Making a pack ----

// Works offline, and asks for no names. If something needs fixing, the error says what.
// With a draft's id, that draft is removed once the pack is saved, and kept if anything goes wrong.
export async function makePack(draft: PackDraft, draftId?: string): Promise<StoredPack> {
  return translated(await makeAndStore(draft, languageNow(), draftId));
}

// ---- Library ----

// Works offline: the list is saved with the app. Downloading a pack needs internet.
// Each pack is listed once, in the student's language. If there is no version in it, notTranslated is true.
export async function getLibrary(): Promise<LibraryEntry[]> {
  return inLanguage(await fetchList(), languageNow()).map(translated);
}

// For finding your own class: each curriculum, its courses, and each course's packs. Works offline too.
// A course's packs are the same entries as in getLibrary, so give one to downloadPack.
// Not every pack is in a course, so keep a way to see them all.
export async function getCurricula(): Promise<Curriculum[]> {
  return (await fetchCurricula(languageNow())).map((c) => ({ ...c, courses: c.courses.map((x) => ({ ...x, packs: x.packs.map(translated) })) }));
}

export async function downloadPack(entry: LibraryEntry): Promise<StoredPack> {
  return translated(await store(await fetchPack(entry), 'download'));
}

// ---- Quiz: savedRound, startRound and answer ----

// The place is saved with every answer, so a quiz is not lost when the phone closes the page. savedRound(packId, which)
// gives the round they stopped in the middle of, or null. Offer it, or a new one from startRound.
// startRound(packId, 'all' or 'due') gives a Round, or null when there is nothing to ask.
export interface Round {
  packId: string;
  question: { prompt: string; choices: string[] };
  done: number; total: number; rightFirstTry: number;
  which: 'all' | 'due'; print: string; queue: number[]; missed: number[]; // for the engine only
}
// answer(round, choice) saves the answer and gives this. A second tap on the same round changes nothing.
export interface AnswerResult {
  correct: boolean; rightChoice: number; explanation: string; rightFirstTry: number;
  next: Round | null; // null when the round is finished
  tomorrow: number;   // at the end: how many missed questions come back tomorrow. Some can be ready today, or later
  notSaved?: string;  // a message to show: it was marked, but the phone could not save it
}

// ---- Active recall: startRecall, answerRecall, markRecall and recallChoices ----

// The student answers from memory. startRecall gives null when there is nothing to ask.
export interface RecallRound {
  packId: string;
  question: { prompt: string }; // the choices are kept back. recallChoices(round) gives them
  done: number; total: number; rightFirstTry: number;
  leftOut: number;              // questions that make no sense without their choices. The quiz has them
  print: string; queue: number[]; missed: number[]; // for the engine only
}
// 'unsure' means the student decides, as for every answer in words. Show the right answer next to theirs, and the
// words they missed. `missed` is empty when their numbers are not the same, because the list cannot show numbers.
// Ask "Did you have it?", then call markRecall. The app never calls an answer in words wrong, unless it is exactly one
// of the wrong choices.
export type RecallAnswer = { verdict: 'unsure'; rightAnswer: string; explanation: string; missed: string[] } | RecallResult;
export type SelfMark = 'yes' | 'partly' | 'no'; // "I had it", "Partly", "Not yet". The last two bring the question back
export interface RecallResult {
  verdict: 'right' | 'partly' | 'wrong'; // also 'partly' the first time they were right only after seeing the choices
  rightAnswer: string; explanation: string; rightFirstTry: number;
  next: RecallRound | null; // null when the round is finished
  tomorrow: number; notSaved?: string; // as in AnswerResult
}

// ---- The game: startGame and playGame ----

// Every question in a new order. The student picks a choice and says how sure they are, before seeing the answer.
// playGame(game, choice, sure). A question comes back until it is right and sure, and nobody can lose.
export interface Game {
  packId: string;
  question: { prompt: string; choices: string[] };
  again: boolean; // it has come back, so this time it earns nothing
  points: number; most: number; // most: what the whole game can earn
  best: number; // the score to beat, from earlier games with this pack. 0 the first time
  counts: boolean; // false after the first game of the day: this one is for practice, and cannot set a best score
  done: number; total: number;
  print: string; queue: number[]; missed: number[]; // for the engine only
}
export interface GameResult {
  correct: boolean; rightChoice: number; explanation: string;
  earned: number; points: number; // 3: right and sure. 2: right, not sure. 1: wrong, not sure. 0: wrong and sure, or again
  newBest: boolean;   // this game has beaten the best score. Never in a game for practice
  comesBack: boolean; // later in this game, and on a later day in the quiz
  next: Game | null;  // null when every question has been right and sure
  tomorrow: number; notSaved?: string; // as in AnswerResult
}

// ---- Data meter ----

export interface Meter { downloaded: number; byCamera: number; asFile: number } // bytes

// Every download is data used. A pack from another phone is data saved, once, if it was not on this phone already.
// Deleting a pack changes nothing here.
export async function getMeter(): Promise<Meter> {
  const { download, camera, file } = await reading(meterTotals());
  return { downloaded: download, byCamera: camera, asFile: file };
}

// ---- For testing ----

export async function addSamplePack(): Promise<StoredPack> {
  return store(encodePack(PackSchema.parse(sample)));
}
