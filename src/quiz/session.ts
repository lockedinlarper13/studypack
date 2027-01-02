// Plays the quiz, active recall and the game from a saved pack, and saves what was missed after every answer.
import type { AnswerResult, Game, GameResult, RecallAnswer, RecallResult, RecallRound, Round, SelfMark } from '../engine';
import { decodePack, type Pack } from '../packs/pack';
import { bestScore, duePositions, findPack, NotSaved, placeIn, printOf, reading, saveAnswer, type Extra } from '../storage/db';
import { Problem } from '../text/words';
import { checkAnswer } from './check';
import { newGame, playGame as playOne } from './game';
import { newRecall, playRecall, wordsLeft } from './recall';
import { newRound, placeOf, play, roundAt, type From } from './round';
import { LEAST } from './schedule';

type Questions = Pack['questions'];

// Opens a saved pack to start a round with it. The round keeps its fingerprint.
async function openNew(packId: string): Promise<{ from: From; questions: Questions }> {
  const pack = decodePack((await findPack(packId)).bytes);
  return { from: { packId, print: await printOf(pack) }, questions: pack.questions };
}
// A different pack can take this id while a round is open. Never mark one pack with another's answers.
async function openFor(at: From): Promise<Pack> {
  const pack = decodePack((await findPack(at.packId)).bytes);
  if (await printOf(pack) !== at.print) throw new Problem('error.packGone');
  return pack;
}

// Only the questions that are ready to try again, or all of them.
async function positionsOf(packId: string, questions: Questions, which: 'all' | 'due'): Promise<number[]> {
  return which === 'due' ? reading(duePositions(packId, Date.now())) : questions.map((_, i) => i);
}

// Active recall shows the right answer, or the choices, before the student has said if they knew it. Someone who leaves
// then, and gets that question right in another round, has read the answer, not remembered it. So for a few hours it
// counts as missed, and comes back tomorrow. This is forgotten when the app closes.
const shown = new Map<string, { round: From; time: number }>();
const keyOf = (at: From, position: number) => `${at.packId}/${at.print}/${position}`;
const show = (round: RecallRound) => shown.set(keyOf(round, round.queue[0]!), { round, time: Date.now() });
function wasShown(at: From, position: number, now: number): boolean {
  const before = shown.get(keyOf(at, position));
  return !!before && before.round !== at && now - before.time < LEAST;
}

// Saves the answer and takes out what only the storage needs.
async function saved<R extends { position: number; firstTry: boolean; known?: boolean }>(at: From & { missed: number[] }, correct: boolean, played: R, extra: Extra = {}): Promise<Omit<R, 'position' | 'firstTry' | 'known'> & { tomorrow: number; notSaved?: string }> {
  const { position, firstTry, known: _, ...result } = played, now = Date.now(), read = wasShown(at, position, now);
  try {
    const tomorrow = await saveAnswer(at.packId, { position, correct: correct && !(firstTry && read), firstTry, read, missed: correct ? at.missed : [...at.missed, position], ...extra }, now);
    shown.delete(keyOf(at, position));
    return { ...result, tomorrow };
  }
  catch (e) {
    // On a full phone the student should still see the right answer and carry on.
    if (!(e instanceof NotSaved)) throw e;
    if (!correct) shown.set(keyOf(at, position), { round: at, time: now }); // the phone does not know that they have seen the answer now
    return { ...result, tomorrow: 0, notSaved: e.message };
  }
}

// A double tap answers the same round twice. The first tap wins, and the second gets the same result.
// Otherwise a right answer followed by a stray tap would be saved as a miss.
function once<K extends object, V>(done: WeakMap<K, Promise<V>>, at: K, work: () => Promise<V>): Promise<V> {
  const before = done.get(at);
  if (before) return before;
  const result = work();
  done.set(at, result);
  result.catch(() => done.delete(at)); // nothing was saved, so let them try again
  return result;
}

// ---- Quiz ----

// Null means there is nothing to ask. 'due' asks only missed questions that are ready to try again.
export async function startRound(packId: string, which: 'all' | 'due'): Promise<Round | null> {
  const { from, questions } = await openNew(packId);
  return newRound(from, questions, await positionsOf(packId, questions, which), which);
}

// The round the student stopped in the middle of, or null. A pack that has changed since then starts again.
export async function savedRound(packId: string, which: 'all' | 'due'): Promise<Round | null> {
  const { from, questions } = await openNew(packId), at = await reading(placeIn(packId, which));
  if (!at || at.print !== from.print) return null;
  // The missed questions of another day: if one missed here is ready again, or a new one is, the old round is out of date.
  if (which === 'due' && (await positionsOf(packId, questions, which)).some((p) => at.missed.includes(p) || !at.queue.includes(p))) return null;
  return roundAt(at, questions);
}

const answered = new WeakMap<Round, Promise<AnswerResult>>();
export function answer(round: Round, choice: number): Promise<AnswerResult> {
  return once(answered, round, async () => {
    const result = play(round, (await openFor(round)).questions, choice);
    return saved(round, result.correct, result, { place: { which: round.which, next: result.next && placeOf(result.next) } });
  });
}

// ---- Active recall ----

export async function startRecall(packId: string, which: 'all' | 'due'): Promise<RecallRound | null> {
  const { from, questions } = await openNew(packId);
  return newRecall(from, questions, await positionsOf(packId, questions, which));
}

const checked = new WeakMap<RecallRound, Promise<RecallAnswer>>(), marked = new WeakMap<RecallRound, Promise<RecallResult>>();

// Marks what the student typed. If it cannot tell, it saves nothing and waits for markRecall.
export function answerRecall(round: RecallRound, typed: string): Promise<RecallAnswer> {
  return once(checked, round, async () => {
    const pack = await openFor(round), q = pack.questions[round.queue[0]!]!;
    const { verdict, missed } = await checkAnswer(typed, q, pack.language);
    if (verdict === 'unsure') show(round);
    return verdict === 'unsure' ? { verdict, rightAnswer: q.choices[q.answer]!, explanation: q.explanation, missed: wordsLeft(typed, q.choices[q.answer]!, missed) } : markRecall(round, verdict === 'right' ? 'yes' : 'no');
  });
}

// The student says if they had it. After a sure answer it changes nothing.
export function markRecall(round: RecallRound, said: SelfMark): Promise<RecallResult> {
  return once(marked, round, async () => {
    // Picking an answer out of a list is easier than remembering it. So it comes back once, to try without the choices.
    // Only once, because a few questions make no sense without them, and those must be able to finish.
    const mark = said === 'yes' && helped.has(round) && !round.missed.includes(round.queue[0]!) ? 'partly' : said;
    return saved(round, mark === 'yes', playRecall(round, (await openFor(round)).questions, mark));
  });
}

// For a student who is stuck, or a question that needs its choices. Give the tapped choice to answerRecall as it is.
const helped = new WeakSet<RecallRound>();
export async function recallChoices(round: RecallRound): Promise<string[]> {
  const { choices } = (await openFor(round)).questions[round.queue[0]!]!;
  helped.add(round);
  show(round);
  return choices;
}

// ---- The game ----

export async function startGame(packId: string): Promise<Game | null> {
  const { from, questions } = await openNew(packId);
  return newGame(from, questions, await reading(bestScore(packId, Date.now())), Math.random);
}

const played = new WeakMap<Game, Promise<GameResult>>();
export function playGame(game: Game, choice: number, sure: boolean): Promise<GameResult> {
  return once(played, game, async () => {
    const result = playOne(game, (await openFor(game)).questions, choice, sure);
    return saved(game, result.known, result, { game: { points: result.points, counts: game.counts } }); // a lucky guess is not remembering, so it comes back too
  });
}
