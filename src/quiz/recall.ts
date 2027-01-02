// One round of active recall. It uses the quiz's rules, but shows no choices, and leaves out questions that need them.
import type { RecallResult, RecallRound, SelfMark } from '../engine';
import type { Pack } from '../packs/pack';
import { needsChoices } from './check';
import { moveOn, type From } from './round';

type Questions = Pack['questions'];

function show(questions: Questions, r: Pick<RecallRound, 'packId' | 'print' | 'total' | 'rightFirstTry' | 'leftOut' | 'queue' | 'missed'>): RecallRound | null {
  return r.queue.length ? { ...r, question: { prompt: questions[r.queue[0]!]!.prompt }, done: r.total - r.queue.length } : null;
}

export function newRecall({ packId, print }: From, questions: Questions, positions: number[]): RecallRound | null {
  const queue = positions.filter((p) => !needsChoices(questions[p]!));
  return show(questions, { packId, print, total: queue.length, rightFirstTry: 0, leftOut: positions.length - queue.length, queue, missed: [] });
}

// ४ is 4: the digits of a script are in a row, so count back to its zero.
function digit(d: string): number {
  let n = 0;
  while (n < 9 && /\p{Nd}/u.test(String.fromCodePoint(d.codePointAt(0)! - n - 1))) n++;
  return n;
}
// The numbers in a text, in order and in the digits 0 to 9.
const numbersIn = (text: string) => (text.normalize('NFKC').match(/\p{Nd}+/gu) ?? []).map((n) => [...n].map(digit).join('')).join(' ');

// The important words of the right answer that the student did not use. The list has no numbers. So if theirs are not the
// same, there is no list: "Also in the right answer: every" would hide that they missed the 40.
export function wordsLeft(typed: string, rightAnswer: string, missed: string[]): string[] {
  const numbers = numbersIn(rightAnswer);
  return !numbers || numbers === numbersIn(typed) ? missed : [];
}

// "Partly" comes back like a miss, because it was not all remembered.
export function playRecall(round: RecallRound, questions: Questions, said: SelfMark): Omit<RecallResult, 'tomorrow'> & { position: number; firstTry: boolean } {
  const gotIt = said === 'yes', { position, firstTry, queue, missed } = moveOn(round, gotIt), q = questions[position]!;
  const rightFirstTry = round.rightFirstTry + (gotIt && firstTry ? 1 : 0);
  return {
    verdict: gotIt ? 'right' : said === 'partly' ? 'partly' : 'wrong', rightAnswer: q.choices[q.answer]!, explanation: q.explanation, rightFirstTry,
    next: show(questions, { packId: round.packId, print: round.print, total: round.total, rightFirstTry, leftOut: round.leftOut, queue, missed }), position, firstTry,
  };
}
