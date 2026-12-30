// One round of a quiz: which question is next, and the score. It saves nothing and changes nothing
// it is given, so the same round and choice always give the same result.
import type { AnswerResult, Round } from '../engine';
import type { Pack } from '../packs/pack';

type Questions = Pack['questions'];

// queue: positions still to ask, the current one first. missed: positions missed in this round.
function show(packId: string, questions: Questions, total: number, rightFirstTry: number, queue: number[], missed: number[]): Round | null {
  if (!queue.length) return null;
  const { prompt, choices } = questions[queue[0]!]!;
  return { packId, question: { prompt, choices }, done: total - queue.length, total, rightFirstTry, queue, missed };
}

// Null means there is nothing to ask.
export function newRound(packId: string, questions: Questions, positions: number[]): Round | null {
  return show(packId, questions, positions.length, 0, positions, []);
}

export function play(round: Round, questions: Questions, choice: number): AnswerResult & { position: number; firstTry: boolean } {
  const position = round.queue[0]!, rest = round.queue.slice(1), q = questions[position];
  if (!q?.choices[choice]) throw new Error('That is not one of the choices.');
  const correct = choice === q.answer, firstTry = !round.missed.includes(position);
  const rightFirstTry = round.rightFirstTry + (correct && firstTry ? 1 : 0);
  const next = correct
    ? show(round.packId, questions, round.total, rightFirstTry, rest, round.missed)
    : show(round.packId, questions, round.total, rightFirstTry, [...rest, position], [...round.missed, position]);
  return { correct, rightChoice: q.answer, explanation: q.explanation, rightFirstTry, next, position, firstTry };
}
