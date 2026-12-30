// Plays a quiz from a saved pack, and saves what was missed after every answer.
import type { AnswerResult, Round } from '../engine';
import { duePositions, findPack, reading, readPack, saveAnswer } from '../storage/db';
import { newRound, play } from './round';

const questionsOf = async (packId: string) => readPack((await findPack(packId)).bytes).questions;

// Null means there is nothing to ask. 'due' asks only missed questions that are ready to try again.
export async function startRound(packId: string, which: 'all' | 'due'): Promise<Round | null> {
  const questions = await questionsOf(packId);
  const positions = which === 'due' ? await reading(duePositions(packId, Date.now())) : questions.map((_, i) => i);
  return newRound(packId, questions, positions);
}

async function mark(round: Round, choice: number): Promise<AnswerResult> {
  const { position, firstTry, ...result } = play(round, await questionsOf(round.packId), choice);
  await saveAnswer(round.packId, { position, correct: result.correct, firstTry }, Date.now());
  return result;
}

// A double tap answers the same round twice. The first tap wins, and the second gets the same result.
// Otherwise a right answer followed by a stray tap would be saved as a miss.
const answered = new WeakMap<Round, Promise<AnswerResult>>();
export function answer(round: Round, choice: number): Promise<AnswerResult> {
  const before = answered.get(round);
  if (before) return before;
  const result = mark(round, choice);
  answered.set(round, result);
  result.catch(() => answered.delete(round)); // nothing was saved, so let them try again
  return result;
}
