// One round of a quiz: which question is next, and the score. It saves nothing and changes nothing
// it is given, so the same round and choice always give the same result.
import type { AnswerResult, Round } from '../engine';
import type { Pack } from '../packs/pack';
import { Problem } from '../text/words';

type Questions = Pack['questions'];
export interface From { packId: string; print: string } // the pack a round was made from. print: its fingerprint

// Where a student is in a round. This is what the phone keeps, so that they can carry on later.
// queue: positions still to ask, the current one first. missed: positions missed in this round.
export type Place = Omit<Round, 'question' | 'done'>;
export const placeOf = ({ question: _, done: __, ...place }: Round): Place => place;

// The round at that place. Null means it is finished, or that there was nothing to ask.
export function roundAt(at: Place, questions: Questions): Round | null {
  if (!at.queue.length) return null;
  const { prompt, choices } = questions[at.queue[0]!]!;
  return { ...at, question: { prompt, choices }, done: at.total - at.queue.length };
}

// Null means there is nothing to ask.
export function newRound({ packId, print }: From, questions: Questions, positions: number[], which: Round['which'] = 'all'): Round | null {
  return roundAt({ packId, print, which, total: positions.length, rightFirstTry: 0, queue: positions, missed: [] }, questions);
}

// Every way to practise moves on like this: a missed question goes to the end, and comes back until it is right.
export function moveOn(at: { queue: number[]; missed: number[] }, correct: boolean) {
  const position = at.queue[0]!, rest = at.queue.slice(1), firstTry = !at.missed.includes(position);
  return { position, firstTry, queue: correct ? rest : [...rest, position], missed: correct ? at.missed : [...at.missed, position] };
}

export function pick(questions: Questions, position: number, choice: number): Questions[number] {
  const q = questions[position];
  if (!q?.choices[choice]) throw new Problem('error.notAChoice');
  return q;
}

export function play(round: Round, questions: Questions, choice: number): Omit<AnswerResult, 'tomorrow'> & { position: number; firstTry: boolean } {
  const q = pick(questions, round.queue[0]!, choice), correct = choice === q.answer;
  const { position, firstTry, queue, missed } = moveOn(round, correct), rightFirstTry = round.rightFirstTry + (correct && firstTry ? 1 : 0);
  return { correct, rightChoice: q.answer, explanation: q.explanation, rightFirstTry, next: roundAt({ ...placeOf(round), rightFirstTry, queue, missed }, questions), position, firstTry };
}
