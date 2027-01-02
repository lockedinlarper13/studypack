import { describe, expect, it } from 'vitest';
import type { Round } from '../src/engine';
import type { Pack } from '../src/packs/pack';
import { newRound, play } from '../src/quiz/round';

// In every question here the right choice is number 1.
const questions: Pack['questions'] = ['A', 'B', 'C'].map((prompt) => (
  { prompt, choices: [`${prompt} wrong`, `${prompt} right`], answer: 1, explanation: `Why ${prompt}`, reviewed: true }));
const WRONG = 0, RIGHT = 1;
const start = (positions = [0, 1, 2]) => newRound({ packId: 'sums', print: 'x' }, questions, positions)!;

// Plays the choices in order. Returns the questions asked and the last result.
function playAll(choices: number[], positions?: number[]) {
  let round: Round | null = start(positions);
  const asked: string[] = [];
  let last!: ReturnType<typeof play>;
  for (const c of choices) {
    asked.push(round!.question.prompt);
    last = play(round!, questions, c);
    round = last.next;
  }
  return { asked: asked.join(''), last };
}

describe('starting a round', () => {
  it('shows the first question and the count, but not the answer', () => {
    const r = start();
    expect(r).toMatchObject({ packId: 'sums', done: 0, total: 3, rightFirstTry: 0 });
    expect(r.question).toEqual({ prompt: 'A', choices: ['A wrong', 'A right'] });
  });
  it('asks only the questions it is given', () => {
    expect(playAll([RIGHT, RIGHT], [0, 2])).toMatchObject({ asked: 'AC', last: { next: null, rightFirstTry: 2 } });
  });
  it('is nothing when there are no questions', () => {
    expect(newRound({ packId: 'sums', print: 'x' }, questions, [])).toBeNull();
    expect(newRound({ packId: 'sums', print: 'x' }, [], [])).toBeNull();
  });
});

describe('answering', () => {
  it('marks at once, with the right choice and the reason', () => {
    expect(play(start(), questions, RIGHT)).toMatchObject({ correct: true, rightChoice: 1, explanation: 'Why A' });
    expect(play(start(), questions, WRONG)).toMatchObject({ correct: false, rightChoice: 1, explanation: 'Why A' });
  });
  it('sends a miss to the end, and keeps asking until it is right', () => {
    const { asked, last } = playAll([WRONG, RIGHT, RIGHT, WRONG, WRONG, RIGHT]);
    expect(asked).toBe('ABCAAA');
    expect(last.next).toBeNull();
  });
  it('counts only first tries in the score', () => {
    expect(playAll([WRONG, RIGHT, RIGHT, RIGHT]).last).toMatchObject({ rightFirstTry: 2, next: null });
    expect(playAll([RIGHT, RIGHT, RIGHT]).last.rightFirstTry).toBe(3);
  });
  it('moves the count on only for a right answer', () => {
    expect(play(start(), questions, RIGHT).next).toMatchObject({ done: 1, total: 3, rightFirstTry: 1 });
    expect(play(start(), questions, WRONG).next).toMatchObject({ done: 0, total: 3, rightFirstTry: 0 });
  });
  it('says which question it was and whether it was a first try, for saving progress', () => {
    expect(playAll([WRONG], [2])).toMatchObject({ last: { position: 2, firstTry: true } });
    expect(playAll([WRONG, RIGHT], [2])).toMatchObject({ last: { position: 2, firstTry: false } });
  });
  it('gives the same result when the same round is played twice', () => {
    const r = start();
    const first = structuredClone(play(r, questions, WRONG));
    expect(play(r, questions, WRONG)).toEqual(first);
    expect(r).toEqual(start());
  });
  it('refuses a choice that does not exist, and the round can go on', () => {
    const r = start();
    for (const bad of [-1, 2, 0.5, NaN]) expect(() => play(r, questions, bad), String(bad)).toThrow('That is not one of the choices.');
    expect(play(r, questions, RIGHT).correct).toBe(true);
  });
});
