import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { keepTogether } from '../src/text/together';

// A space that a line cannot break at is written _ here, so that it can be seen.
const shown = (text: string) => keepTogether(text).replaceAll('\u00a0', '_');

describe('a number stays with its unit', () => {
  test.each([
    ['The current is 0.4 A here.', 'The current is 0.4_A here.'],
    ['4 kg, 25 cm and 3 km.', '4_kg, 25_cm and 3_km.'],
    ['It moves at 5 m/s.', 'It moves at 5_m/s.'],
    ['It speeds up by 10 m/s² (or 10 N/kg)', 'It speeds up by 10_m/s² (or 10_N/kg)'],
    ['60 km/h', '60_km/h'],
    ['Water at 25 °C or 40 %', 'Water at 25_°C or 40_%'],
    ['Son 2,5 kg y el 40 %.', 'Son 2,5_kg y el 40_%.'],
    ['धारा 0.4 A है और भार 20 N है।', 'धारा 0.4_A है और भार 20_N है।'],
    ['भार २० N है', 'भार २०_N है'],
  ])('%s', (text, together) => { expect(shown(text)).toBe(together); });
});

describe('two numbers stay with the sign between them', () => {
  test.each([
    ['The ratio is 3 : 6 now', 'The ratio is 3_:_6 now'],
    ['अनुपात 1 : 1 है', 'अनुपात 1_:_1 है'],
    ['Mix 4 : 9 : 2.', 'Mix 4_:_9_:_2.'],
    ['Then 12 ÷ 4 = 3', 'Then 12_÷_4 = 3'],
    ['So 10 − 3 = 7', 'So 10_−_3 = 7'],
    ['15 N − 5 N = 10 N', '15_N_−_5_N = 10_N'],
    ['5 + −3', '5_+_−3'],
  ])('%s', (text, together) => { expect(shown(text)).toBe(together); });

  test('a long sum can still break, but only after a sign, because "− 3" on a new line looks like a number below zero', () => {
    expect(shown('1 + 2 + 3 + 4 = 10')).toBe('1_+_2_+ 3_+_4 = 10');
    expect(shown('10 − 3 − 2 = 5')).toBe('10_−_3_− 2 = 5');
    expect(shown('Solve 3x − 5 = 10')).toBe('Solve 3x_− 5 = 10');
    expect(shown('force × distance')).toBe('force_× distance');
    expect(shown('It is −3 today')).toBe('It is −3 today');
  });
});

describe('ordinary words are left alone', () => {
  test.each([
    'There are 5 metres and 3 hens.', 'Take 10 grams in 5 minutes.', '25 लीटर पानी', 'Son 5 y 3 o 4.', 'Sono 5 e 3 a testa.',
    'Question 3: why?', 'x = 7', 'Is it 5 Ncert books', '5\nkg', '',
  ])('%s', (text) => { expect(keepTogether(text)).toBe(text); });
});

test('in every real lesson, only spaces change, and no piece is too long for a small screen', () => {
  const files = readdirSync('content', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json') && !f.startsWith('curricula'));
  const texts = files.flatMap((f) => {
    const { title, lesson, questions } = JSON.parse(readFileSync(`content/${f}`, 'utf8'));
    return [title, ...lesson.flatMap((s: { heading: string; body: string }) => [s.heading, s.body]), ...questions.flatMap((q: { prompt: string; explanation: string; choices: string[] }) => [q.prompt, q.explanation, ...q.choices])] as string[];
  });
  expect(files.length).toBeGreaterThan(30);
  for (const text of texts) expect(keepTogether(text).replaceAll('\u00a0', ' ')).toBe(text.replaceAll('\u00a0', ' '));
  const longest = texts.flatMap((text) => keepTogether(text).split(/[ \n]/)).filter((piece) => piece.includes('\u00a0')).sort((a, b) => b.length - a.length)[0];
  expect(longest?.length).toBeLessThanOrEqual(24);
});

test('a received pack cannot freeze the app with a very long number', () => {
  const start = performance.now();
  for (const text of ['1'.repeat(200_000), `1 + ${','.repeat(200_000)}`, '1 + '.repeat(50_000), '1 : '.repeat(50_000), `1${' '.repeat(200_000)}`, '1 k'.repeat(60_000)]) keepTogether(text);
  expect(performance.now() - start).toBeLessThan(1000); // about 20 ms on a laptop, when the time grows with the length, and not with its square
});
