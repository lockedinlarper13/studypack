// The game: say how sure you are before you see the answer. Points reward knowing what you know, not lucky guesses.
// Every question comes in a random order, and comes back until it is right and sure. Why each rule helps someone
// remember is in docs/backend-design.md, part 4. A rule that only makes it exciting does not belong here.
// The choices keep their order, or "All of the above" would stop making sense.
import type { Game, GameResult } from '../engine';
import type { Pack } from '../packs/pack';
import { moveOn, pick, type From } from './round';

type Questions = Pack['questions'];
// Right and sure 3, right but not sure 2, wrong but not sure 1, wrong and sure 0. So "sure" earns more only when it is
// right more than half the time, and the best plan is to be honest.
const MOST = 3;
const pointsFor = (correct: boolean, sure: boolean) => (correct ? (sure ? MOST : 2) : sure ? 0 : 1);

function show(questions: Questions, g: Omit<Game, 'question' | 'again' | 'most' | 'done'>): Game | null {
  if (!g.queue.length) return null;
  const position = g.queue[0]!, { prompt, choices } = questions[position]!;
  return { ...g, question: { prompt, choices }, again: g.missed.includes(position), most: g.total * MOST, done: g.total - g.queue.length };
}

// `best.counts`: this game can set a best score. Only the first game of the day can, because after it the student has
// just seen every answer.
// `random` gives a number from 0 up to 1, as Math.random does.
export function newGame({ packId, print }: From, questions: Questions, best: { points: number; counts: boolean }, random: () => number): Game | null {
  const queue = questions.map((_, i) => i);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [queue[i], queue[j]] = [queue[j]!, queue[i]!];
  }
  return show(questions, { packId, print, points: 0, best: best.points, counts: best.counts, total: queue.length, queue, missed: [] });
}

export function playGame(game: Game, questions: Questions, choice: number, sure: boolean): Omit<GameResult, 'tomorrow'> & { position: number; firstTry: boolean; known: boolean } {
  const q = pick(questions, game.queue[0]!, choice), correct = choice === q.answer, known = correct && sure;
  const { position, firstTry, queue, missed } = moveOn(game, known);
  const earned = firstTry ? pointsFor(correct, sure) : 0, points = game.points + earned; // after that, they have just seen the answer
  const next = show(questions, { packId: game.packId, print: game.print, points, best: game.best, counts: game.counts, total: game.total, queue, missed });
  return { correct, rightChoice: q.answer, explanation: q.explanation, earned, points, newBest: game.counts && points > game.best, comesBack: !known, next, position, firstTry, known };
}
