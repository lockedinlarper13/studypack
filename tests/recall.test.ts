import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RecallRound } from '../src/engine';
import type { Pack } from '../src/packs/pack';
import { checkAnswer } from '../src/quiz/check';
import { newRecall, playRecall, wordsLeft } from '../src/quiz/recall';

const q = (prompt: string, choices = ['one', 'two', 'three']) => ({ prompt, choices, answer: 1, explanation: `Why ${prompt}`, reviewed: false });
const questions: Pack['questions'] = [q('A?'), q('Which of these is B?'), q('C?'), q('D is true.', ['True', 'False']), q('E?')];
const start = (positions = [0, 1, 2, 3, 4]) => newRecall({ packId: 'p', print: 'x' }, questions, positions)!;

describe('active recall', () => {
  it('shows a question and the count, and nothing that gives the answer away', () => {
    expect(start()).toEqual({ packId: 'p', print: 'x', question: { prompt: 'A?' }, done: 0, total: 3, rightFirstTry: 0, leftOut: 2, queue: [0, 2, 4], missed: [] });
  });
  it('leaves out questions that need their choices, and says how many', () => {
    expect(start([1, 2, 3])).toMatchObject({ question: { prompt: 'C?' }, total: 1, leftOut: 2 });
  });
  it('is nothing when every question needs its choices', () => {
    expect(newRecall({ packId: 'p', print: 'x' }, questions, [1, 3])).toBeNull();
    expect(newRecall({ packId: 'p', print: 'x' }, questions, [])).toBeNull();
  });
  it('asks a missed question again at the end, and counts only first tries', () => {
    let round: RecallRound | null = start(), last!: ReturnType<typeof playRecall>;
    const asked: string[] = [];
    for (const said of ['no', 'yes', 'yes', 'partly', 'yes'] as const) { asked.push(round!.question.prompt); last = playRecall(round!, questions, said); round = last.next; }
    expect([asked.join(' '), last.rightFirstTry, last.next, last.position, last.firstTry]).toEqual(['A? C? E? A? A?', 2, null, 0, false]);
    expect(last).not.toHaveProperty('leftOut');
  });
  it('brings a question back after "partly", as after "not yet"', () => {
    expect(playRecall(start(), questions, 'partly')).toMatchObject({ verdict: 'partly', rightFirstTry: 0, next: { missed: [0], queue: [2, 4, 0] } });
    expect(playRecall(start(), questions, 'no')).toMatchObject({ verdict: 'wrong', next: { missed: [0] } });
    expect(playRecall(start(), questions, 'yes')).toMatchObject({ verdict: 'right', next: { missed: [] } });
  });
  it('keeps the number left out for the whole round', () => { expect(playRecall(start(), questions, 'yes').next).toMatchObject({ leftOut: 2, done: 1, total: 3 }); });
});

// The list of missing words cannot show numbers. When a number is missing, a list without it would say the wrong thing.
describe('the words of the right answer that the student did not use', () => {
  const list = (typed: string, answer: string, language: string, prompt = 'What does 40% mean?') =>
    wordsLeft(typed, answer, checkAnswer(typed, { prompt, choices: ['x', answer, 'y'], answer: 1, explanation: '', reviewed: true }, language).missed);

  it.each([
    ['en', 'some parts of a hundred', '40 equal parts out of 100', '40 parts of 100', ['equal']],
    ['es', 'algunos de cien', '40 de cada 100', '40 de 100', ['cada']],
    ['it', 'alcuni su cento', '40 su ogni 100', '40 su 100', ['ogni']],
    ['hi', 'सौ में से कुछ', 'हर 100 में से 40', '100 में से 40', ['हर']],
  ])('%s: it is hidden when a number is missing, and shown when only words are', (language, noNumber, answer, noWord, words) => {
    expect(list(noNumber, answer, language)).toEqual([]);
    expect(list(noWord, answer, language)).toEqual(words);
  });
  it('knows a number in other digits, and a formula in small letters', () => {
    expect(list('१०० में से ४०', 'हर 100 में से 40', 'hi')).toEqual(['हर']);
    expect(wordsLeft('40 من 100', '٤٠ من كل ١٠٠', ['كل'])).toEqual(['كل']);
    expect(wordsLeft('h2o', 'Clean H2O', ['Clean'])).toEqual(['Clean']);
    expect(wordsLeft('wet', 'Clean H2O', ['Clean'])).toEqual([]);
  });
  it('is hidden when the numbers are swapped, or one of two is wrong', () => {
    expect(list('100 of 40', '40 out of every 100', 'en')).toEqual([]);
    expect(list('40 of 10', '40 out of every 100', 'en')).toEqual([]);
  });
  it('stays as it was when the right answer has no numbers', () => {
    expect(wordsLeft('the gas', 'Carbon dioxide', ['Carbon', 'dioxide'])).toEqual(['Carbon', 'dioxide']);
    expect(wordsLeft('2 gases', 'Carbon dioxide', ['Carbon', 'dioxide'])).toEqual(['Carbon', 'dioxide']);
  });
  it('never leaves a number out, in any question of any pack we ship', () => {
    const packs = readdirSync('content', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json') && !f.includes('curricula'));
    let withNumbers = 0;
    for (const f of packs) for (const q of (JSON.parse(readFileSync(`content/${f}`, 'utf8')) as Pack).questions ?? []) {
      const answer = q.choices[q.answer]!;
      if (!/\p{N}/u.test(answer)) continue;
      withNumbers++;
      expect(list(answer.replace(/\p{N}/gu, ''), answer, f.split('/').length > 1 ? f.split('/')[0]! : 'en', q.prompt), `${f}: ${answer}`).toEqual([]);
    }
    expect(withNumbers).toBeGreaterThan(20);
  });
});
