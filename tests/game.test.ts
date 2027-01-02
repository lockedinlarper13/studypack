import { describe, expect, it } from 'vitest';
import type { Game } from '../src/engine';
import type { Pack } from '../src/packs/pack';
import { newGame, playGame } from '../src/quiz/game';

const RIGHT = 1, WRONG = 0, from = { packId: 'p', print: 'x' };
const many = (n: number): Pack['questions'] => Array.from({ length: n }, (_, i) => ({ prompt: `Q${i}`, choices: ['no', 'yes', 'maybe'], answer: 1, explanation: `Why ${i}`, reviewed: false }));
const ten = many(10), inOrder = () => 0.999999; // this "random" number leaves the order as it is
type Turn = [choice: number, sure: boolean];
const known: Turn = [RIGHT, true], lucky: Turn = [RIGHT, false], honest: Turn = [WRONG, false], surprised: Turn = [WRONG, true];
function playAll(turns: Turn[], questions = ten, best = 0, counts = true) {
  let game: Game | null = newGame(from, questions, { points: best, counts }, inOrder)!, last!: ReturnType<typeof playGame>;
  const asked: string[] = [], earned: number[] = [];
  for (const [choice, sure] of turns) { asked.push(game!.question.prompt + (game!.again ? ' again' : '')); last = playGame(game!, questions, choice, sure); earned.push(last.earned); game = last.next; }
  return { asked: asked.join(', '), earned, last };
}

describe('the game', () => {
  it('starts with no points, the most there is to earn, and the score to beat', () => {
    expect(newGame(from, ten, { points: 12, counts: true }, inOrder)).toEqual({ ...from, counts: true, question: { prompt: 'Q0', choices: ['no', 'yes', 'maybe'] }, again: false, points: 0, most: 30, best: 12, done: 0, total: 10, queue: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], missed: [] });
    expect(newGame(from, [], { points: 0, counts: true }, inOrder)).toBeNull();
  });
  it('asks every question, in a new order each time', () => {
    let n = 7; const random = () => (n = (n * 48271) % 2147483647) / 2147483647;
    const orders = Array.from({ length: 300 }, () => newGame(from, many(5), { points: 0, counts: true }, random)!.queue);
    for (const o of orders) expect([...o].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(orders.map(String)).size).toBeGreaterThan(80); // of 120 possible
    for (let i = 0; i < 5; i++) expect(orders.filter((o) => o[0] === i).length).toBeGreaterThan(30); // any question can come first
  });
  it('gives 3, 2, 1 or 0 points, for knowing the answer and for knowing how well you know it', () => {
    expect(playAll([known, lucky, honest, surprised])).toMatchObject({ earned: [3, 2, 1, 0], last: { points: 6, correct: false, rightChoice: 1, explanation: 'Why 3' } });
  });
  it('makes it pay to be honest: "sure" earns more only when it is right more than half the time', () => {
    const points = (sure: boolean, right: number) => right * playAll([[RIGHT, sure]]).earned[0]! + (1 - right) * playAll([[WRONG, sure]]).earned[0]!;
    for (const right of [0, 0.25, 0.33, 0.45]) expect(points(false, right)).toBeGreaterThan(points(true, right));
    for (const right of [0.55, 0.7, 0.9, 1]) expect(points(true, right)).toBeGreaterThan(points(false, right));
  });
  it('brings a question back until it is right and sure, and only the first time earns points', () => {
    const { asked, earned, last } = playAll([known, lucky, surprised, honest, known, lucky, known, known], many(4));
    expect([asked, earned]).toEqual(['Q0, Q1, Q2, Q3, Q1 again, Q2 again, Q3 again, Q2 again', [3, 2, 0, 1, 0, 0, 0, 0]]);
    expect(last).toMatchObject({ points: 6, next: null });
  });
  it('never stops a student early, however many they miss', () => {
    const { last } = playAll([...Array<Turn>(30).fill(surprised)]);
    expect(last.next).toMatchObject({ done: 0, total: 10, again: true });
  });
  it('says when the best score is beaten, and keeps the score to beat until the next game', () => {
    expect(playAll([known], ten, 3).last).toMatchObject({ points: 3, newBest: false }); // the same is not better
    expect(playAll([known, honest], ten, 3).last).toMatchObject({ points: 4, newBest: true, next: { best: 3 } });
    expect(playAll([known, honest, surprised], ten, 3).last).toMatchObject({ newBest: true });
    expect(playAll([surprised], ten, 0).last).toMatchObject({ newBest: false });
    expect(playAll([known, known], ten, 3, false).last).toMatchObject({ points: 6, newBest: false, next: { best: 3, counts: false } }); // for practice
  });
  it('refuses a choice that is not there, and changes nothing it is given', () => {
    const game = newGame(from, ten, { points: 0, counts: true }, inOrder)!, before = structuredClone(game);
    expect(() => playGame(game, ten, 3, true)).toThrow('That is not one of the choices.');
    playGame(game, ten, WRONG, true);
    expect(game).toEqual(before);
  });
  it('says what to save for later days: only right and sure counts as known', () => {
    expect([known, lucky, honest, surprised].map((turn) => playAll([turn]).last.known)).toEqual([true, false, false, false]);
    expect(playAll([surprised, known], many(1)).last).toMatchObject({ position: 0, firstTry: false, known: true });
  });
});
