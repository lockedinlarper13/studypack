import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkAnswer, needsChoices } from '../src/quiz/check';
import { PackSchema } from '../src/packs/pack';

const ask = (right: string, others: string[] = [], prompt = 'What is it?') => ({ prompt, choices: [...others, right], answer: others.length, explanation: '', reviewed: false });
const look = (typed: string, right: string, others: string[] = [], { language = 'en', prompt = 'What is it?' } = {}) => checkAnswer(typed, ask(right, others, prompt), language);
const check = (...a: Parameters<typeof look>) => look(...a).verdict;
const packs = readdirSync('content').filter((f) => f.endsWith('.json')).map((f) => PackSchema.parse(JSON.parse(readFileSync(`content/${f}`, 'utf8'))));

// typed, right answer, wrong choices, question, language. A fresh helper found these by attacking the code.
type Case = readonly [typed: string, right: string, others: string[], prompt: string, language?: string];
const verdicts = (cases: readonly Case[]) => cases.map(([typed, right, others, prompt, language = 'en']) => `${typed} for ${right}: ${check(typed, right, others, { prompt, language })}`);
const all = (cases: readonly Case[], verdict: string) => cases.map(([typed, right]) => `${typed} for ${right}: ${verdict}`);

describe('never right unless every part is there', () => {
  it.each<[string, Case[]]>([
    ['what follows a number is not always a unit', [
      ['2', '2x', ['8x', '15x'], 'Simplify 5x − 3x.'], ['2', '2m', ['8m'], 'Simplify 5m − 3m.'], ['5', '5V', ['6V'], 'Simplify 7V − 2V.'], ['2', '2mg', ['8mg'], 'Simplify 5mg − 3mg.'], ['5', '5 + x', ['6x'], 'Simplify 2 + x + 3.'], ['5', 'y = 5x', ['y = x + 5'], 'Which line goes through (1, 5)?'],
      ['6', '6π', ['9π'], 'A circle has an area of 9π. What is its circumference?'], ['3', '3 fifths', ['2 fifths'], 'What is 1 fifth + 2 fifths?'], ['3.5', '3.5 million', ['2 million'], 'City A has 2 million people and city B has 1.5 million. How many live in both?'],
      ['6', '6 N to the right', ['14 N to the right'], 'It is pushed with 10 N to the right and 4 N to the left.'], ['6 N', '6 N to the right', ['14 N to the right'], 'What is the net force?'], ['20', '20 m east', ['80 m east'], 'It goes 50 m east, then 30 m west.'],
      ['4', '4 °C below zero', ['3 °C below zero'], 'It was 1 °C below zero and got 3 °C colder.'], ['4 °C', '4 °C below zero', ['3 °C below zero'], 'How cold is it?'], ['356', '356 BC', ['323 BC'], 'He died in 323 BC. When was he born?'], ['5', '5 or more', ['3 or more'], 'How many?'],
    ]],
    ['"how many" may ask for more than its first word', [
      ['12 cm', '12', ['7'], 'How many cm² is the area of a rectangle 3 cm by 4 cm?'], ['12 m', '12', ['7'], 'How many metres squared is the floor?'], ['12 metros', '12', ['7'], '¿Cuántos metros cuadrados tiene el piso?', 'es'], ['12 mètres', '12', ['7'], 'Combien de mètres carrés ?', 'fr'],
      ['12 metri', '12', ['7'], 'Quanti metri quadrati misura?', 'it'], ['5 m', '5', ['18'], 'How many m/s is 18 km/h?'], ['36 km', '36', ['10'], 'How many km/h is 10 m/s?'], ['36 kilometres', '36', ['10'], 'How many kilometres per hour is 10 m/s?'], ['36 kilómetros', '36', ['10'], '¿Cuántos kilómetros por hora son 10 m/s?', 'es'],
      ['24 boxes', '24', ['10'], 'It writes down how many boxes it sells. It sells 4 boxes of 6 pens. How many pens is that?'], ['12', '12 cm', ['7 cm'], 'How many cm² is it?'],
    ]],
    ['a unit in the question is not always the unit of the answer', [
      ['5', '5 A', ['20 A'], 'A 10 V battery is connected in a circuit with a 2 ohm resistor. What is the current?'], ['3', '3 cm', ['9 cm'], 'A square has an area of 9 cm². How long is each side?'], ['3', '3 metros', ['9 metros'], 'Un cuadrado tiene un área de 9 metros cuadrados. ¿Cuánto mide cada lado?', 'es'],
      ['5', '5 m/s', ['50 m/s'], 'What is the speed in m/s? Include the unit in your answer.'], ['2', '2 bar', ['3 bar'], 'A bar magnet is under water. What is the pressure?'], ['15', '15 m', ['20 m'], 'How far does it go in 3 s at 5 metres per second?'],
    ]],
    ['a raised or lowered letter is not a plain one', [
      ['2n', '2ⁿ', ['n²'], 'How many subsets are there?'], ['2x', '2ˣ', ['x²'], 'Which function doubles?'], ['3n', '3ⁿ', ['n³'], 'What is the nth term?'], ['XBXb', 'XᴮXᵇ', ['XᴮY'], 'What is the genotype?'], ['log28', 'log₂8', ['8'], 'Write it as a logarithm.'], ['10 2', '10₂', ['2'], 'Write 2 in binary.'], ['xn', 'xₙ', ['n'], 'Name the term.'],
    ]],
    ['capitals can be the whole point', [
      ['my dog is called rex', 'My dog is called Rex.', ['My dog are called Rex.'], 'Correct this sentence: my dog is called rex'], ['sie', 'Sie', ['du'], "What is the polite word for 'you' in German?"], ['aabb', 'AaBb', ['AB'], 'AABB is crossed with aabb.'], ['AABB', 'AaBb', ['AB'], 'AABB is crossed with aabb.'],
      ['aabb', 'AABB', ['AB'], 'Which has only strong genes?'], ['MyVariableName', 'myVariableName', ['my_variable_name'], 'Write it in camel case.'], ['paris', 'Paris', ['London'], 'Which word needs a capital in "i went to paris"?'], ['I like tea', 'I like tea.', ['I like tea?'], 'What is missing in "I like tea"?'],
    ]],
    ['capitals in a unit can make another unit', [
      ['8 MB', '8 Mb', ['1 Mb'], 'Write 1 megabyte in megabits.'], ['100 MBps', '100 Mbps', ['8 Mbps'], 'How fast is it?'], ['8 KB', '8 Kb', ['1 Kb'], 'How big is it?'], ['5 mm', '5 mM', ['1 mM'], 'How strong is it?'], ['20 nm', '20 Nm', ['5 Nm'], 'How much?'], ['250 cal', '250 Cal', ['1 Cal'], 'How much?'], ['1013 Mbar', '1013 mbar', ['1 mbar'], 'How much?'], ['5 k', '5 K', ['1 K'], 'How cold?'], ['2 Cl', '2 cl', ['3 cl'], 'How much?'],
    ]],
    ['capitals follow the pack’s own language', [['ihnen', 'Ihnen', ['euch'], 'Ich helfe ...', 'de'], ['der hund', 'Der Hund', ['Die Hund'], 'Wie heißt das Tier?', 'de'], ['sinir', 'SINIR', ['DUVAR'], 'x', 'tr'], ['MBps', 'Mbps', ['MHz'], 'Which unit is used for the speed of a connection?'], ['MBPS', 'Mbps', ['MHz'], 'Which unit is used for the speed of a connection?']]],
    ['a decade is not in seconds', [['5', '5 s', ['50 s'], 'In the 1990s a sprinter ran 50 m at 10 m/s. How long did it take?']]],
    ['a mark that is the answer', [['11', '"11"', ['2', 'an error'], 'In JavaScript, what is "1" + "1"?'], ['"11"', '11', ['2'], 'What is 5 + 6 in JavaScript?'], ['-', '—', ['!'], 'What does a long dash look like?'], ['"', '”', ['!'], 'Which mark closes a quotation?']]],
    ['a dot is not a cross', [['a × b', 'a · b', ['a + b'], 'Write the dot product.']]],
    ['a number read another way in some countries that share the language', [['2375', '2.375', ['19'], '¿Cuánto es 19/8?', 'es'], ['1500 kg', '1.500 kg', ['15 kg'], 'Konbyen li peze?', 'ht'], ['1500 kg', '1,500 kg', ['15 kg'], 'Konbyen li peze?', 'ht']]],
    ['far too long to read', [['gravity' + ' '.repeat(2000) + 'no, friction', 'gravity', ['friction'], 'What pulls you down?']]],
  ])('%s', (_, cases) => { expect(verdicts(cases)).toEqual(all(cases, 'unsure')); });
  it('still says right when the unit asked for is written in full', () => {
    const cases: Case[] = [['12 m²', '12', ['7'], 'How many metres squared is the floor?'], ['12 m²', '12', ['7'], 'How many square metres is the floor?'], ['12 cm²', '12', ['7'], 'How many cm² is it?'], ['5 m/s', '5', ['18'], 'How many m/s is 18 km/h?'], ['3', '3 fifths', ['2 fifths'], 'How many fifths are left?'], ['5', '5 m/s', ['50 m/s'], 'What is the speed in m/s?'], ['5', '5 apples', ['4 apples'], 'How many apples are left?']];
    expect(verdicts(cases)).toEqual(all(cases, 'right'));
  });
});

describe('never wrong when a teacher might accept it', () => {
  it.each<[string, Case[]]>([
    ['the pack’s number is partly in words', [
      ['3/4', '3 quarters', ['1 quarter', '2 quarters'], 'How much is left?'], ['2.5', '2 and a half', ['2', '3'], 'What is 5 divided by 2?'], ['2 1/2', '2 and a half', ['2', '3'], 'What is 5 divided by 2?'], ['2,5', '2 y medio', ['2', '3'], '¿Cuánto es 5 entre 2?', 'es'], ['1,000,000', '1 million', ['1 billion'], 'What is a thousand thousands?'],
      ['8,000,000,000', '8 billion', ['1 billion'], 'How many people live on Earth?'], ['5,00,000', '5 lakh', ['5 crore'], 'What is ten times 50,000?', 'hi'], ['10000', '1万', ['1千'], '一千的十倍是多少？', 'zh'], ['24', '4!', ['4', '16'], 'In how many orders?'], ['18.85', '6π', ['9π'], 'What is the circumference?'], ['1,80', '1m80', ['1m60'], 'Combien mesure Paul ?', 'fr'], ['90', '1h30', ['1h15'], 'Combien de temps ?', 'fr'], ['6', '5 or more', ['3 or more'], 'How many portions?'],
    ]],
    ['the pack’s number is not exact', [['29 days', 'About 30 days', ['About 7 days', 'About 15 days'], 'About how long is it until the next new moon?'], ['71%', 'About 70%', ['About 50%'], 'How much of the Earth is water?'], ['6371 km', 'About 6,400 km', ['About 3,000 km'], 'How far?'], ['6371 km', '6,400 km', ['3,000 km'], 'How far?'], ['6371', '6400', ['3000'], 'How many km is it to the centre of the Earth?']]],
    ['rounded, or worked out with another π', [['12.57 cm', '12.56 cm', ['25.12 cm'], 'What is its circumference?'], ['78.57', '78.5', ['15.7'], 'What is its area?'], ['66.6%', '66.7%', ['33.3%'], 'What percent?'], ['0.66', '2/3', ['1/3'], 'What is left?'], ['0.29', '0.285', ['0.5'], 'What is it?'], ['1.01', '1.005', ['2'], 'What is it?'], ['-3', '-2.5', ['2'], 'What is it?'], ['3', '2.5', ['4'], 'What is it?']]],
    ['a fraction for a percentage', [['1/3', '33.3%', ['50%'], 'What is the chance?'], ['0.33', '33.3%', ['50%'], 'What percent is it?'], ['1/6', '16.7%', ['50%'], 'What is the chance?'], ['0.25', '25%', ['0.25%'], 'What percent is 1 of 4?']]],
    ['dates', [['15/8', '15 August', ['26 January'], "When is India's Independence Day?"], ['25/4', '25 aprile', ['2 giugno'], 'Quando?', 'it'], ['1869', 'The 1860s', ['The 1960s'], 'When did the Suez Canal open?'], ['1869', '19th century', ['20th century'], 'When did it open?']]],
    ['the question uses two units', [['3.5', '3500 m', ['350 m'], 'Ana walks 2 km and then 1500 m. How far does she walk?'], ['90', '1.5 hours', ['2 hours'], 'It lasts 30 minutes more than 1 hour. How long is it?'], ['50 N', '49 N', ['5 N'], 'What is the weight of a 5 kg mass?']]],
    ['another unit, not typed', [['365', '1 year', ['1 day'], 'How long does the Earth take?'], ['212', '100 °C', ['0 °C'], 'When does water boil?'], ['18', '6 pm', ['6 am'], 'When?'], ['10', '5 pairs', ['2 pairs'], 'How many shoes?']]],
  ])('%s', (_, cases) => { expect(verdicts(cases)).toEqual(all(cases, 'unsure')); });
  it('an answer that is only a mark, with a space after it', () => {
    const cases: Case[] = [['? ', '?', ['!', '.'], 'Which mark ends a question?'], ['？', '?', ['!', '.'], 'Which mark ends a question?'], [' .', '.', ['!', '?'], 'Which mark ends a sentence?'], ['...', '…', ['!', '?'], 'Which mark shows a pause?']];
    expect(verdicts(cases)).toEqual(all(cases, 'right'));
  });
  it('still says wrong for a plain number that is clearly another one', () => {
    const cases: Case[] = [['1915', '1914', ['1939'], 'When did the war start?'], ['18', '17', ['16'], 'What is 9 + 8?'], ['45 N', '39.2 N', ['4 N'], 'How strong is it?'], ['15 days', 'About 30 days', ['About 15 days'], 'How long?'], ['0.8', '0.6', ['0.4'], 'What is it?'], ['30', '27 kg', ['60 kg'], 'What is 30% of 90 kg?']];
    expect(verdicts(cases)).toEqual(all(cases, 'wrong'));
  });
});

describe('numbers', () => {
  it.each([
    // typed, right answer, verdict. The question names no unit.
    ['39.2 N', '39.2 N', 'right'], ['39.2 newtons', '39.2 N', 'right'], ['39.2n', '39.2 N', 'right'], ['39.20 N', '39.2 N', 'unsure'], ['39,2 N', '39.2 N', 'right'], ['about 39.2 N', '39.2 N', 'unsure'], ['39.24 N', '39.2 N', 'unsure'],
    ['40 N', '39.2 N', 'unsure'], ['13.8 N', '39.2 N', 'wrong'], ['13.8', '39.2 N', 'unsure'], ['39 N', '39.2 N', 'unsure'], ['39.2 kg', '39.2 N', 'unsure'], ['39.2', '39.2 N', 'unsure'],
    ['2 m/s2', '2 m/s²', 'right'], ['2 m/s^2', '2 m/s²', 'right'], ['2 metres per second squared', '2 m/s²', 'right'], ['3 m/s²', '2 m/s²', 'wrong'], ['2 m/s', '2 m/s²', 'unsure'],
    ['9', 'x = 9', 'right'], ['x=9', 'x = 9', 'right'], ['X = 9.', 'x = 9', 'right'], ['x = 8', 'x = 9', 'wrong'], ['y = 9', 'x = 9', 'unsure'],
    ['5x+4=39', '5x + 4 = 39', 'right'], ['4x + 5 = 39', '5x + 4 = 39', 'unsure'],
    ['30 days', 'About 30 days', 'right'], ['29.5 days', 'About 30 days', 'unsure'], ['15 days', 'About 30 days', 'unsure'],
    ['60 seconds', '1 minute', 'unsure'], ['1 min', '1 minute', 'right'], ['one minute', '1 minute', 'unsure'], ['2 minutes', '1 minute', 'wrong'], ['60', '1 minute', 'unsure'], ['24', '1 day', 'unsure'],
    ['72 percent', '72%', 'right'], ['72 per cent', '72%', 'right'], ['٧٢٪', '72%', 'right'], ['0.72', '72%', 'unsure'], ['1/4', '25%', 'unsure'],
    ['.5', '0.5', 'right'], ['½', '1/2', 'right'], ['1½', '1 1/2', 'right'], ['-5', '−5', 'right'], ['5', '−5', 'unsure'], ['- 5', '−5', 'right'], ['- 5', '5', 'unsure'], ['-6', '−5', 'wrong'], ['-5', '5 N', 'unsure'],
    ['1000', '1,000', 'right'], ['1 000', '1,000', 'right'], ["1'000", '1,000', 'right'], ['1,00,000', '100,000', 'right'], ['1.000', '1,000', 'unsure'], ['10³', '10^3', 'right'], ['103', '10³', 'unsure'],
  ] as const)('%s for %s is %s', (typed, right, verdict) => { expect(check(typed, right)).toBe(verdict); });

  it.each([
    // Several answers at once
    ['18% 28% 72%', '72%'], ['28 72', '72'], ['72% or 28%', '72%'], ['72% not 28%', '72%'], ['3 45', '345'], ['3, 45', '345'], ['3:45', '345'], ['7 2%', '72%'], ['1.2.3', '123'], ['3,4,5', '345'], ['0 345', '345'], ['50 N left right', '50 N to the right'],
    // The right number with another meaning
    ['a 25% decrease', '25%'], ['25% less', '25%'], ['not 25%', '25%'], ['less than 25%', '25%'], ['5', 'Less than 5'], ['$5', '5 dollars'], ['Add 7x', 'Add 7'], ['50 N', '50 N to the right'], ['50 N to the left', '50 N to the right'],
    // Another unit that looks the same
    ['5 ms', '5 m'], ['5 mW', '5 MW'], ['5 M', '5 m'], ['5 m', '5 min'], ['5 kgs2', '5 kg'],
    // Not the form that may have been asked for
    ['2/4', '1/2'], ['0.5', '1/2'], ['1/2', '0.5'], ['3/2', '1 1/2'], ['3.5', '3.50'], ['3rd', '3'], ['3e8', '3'],
  ] as const)('never calls %s right for %s', (typed, right) => { expect(check(typed, right)).toBe('unsure'); });

  it.each([
    ['4.5 x 10^3', '4.5 × 10³', 'right'], ['4.5 × 10^2', '4.5 × 10³', 'unsure'], ['3x', '3', 'unsure'],
    ['minus 3', '−3', 'right'], ['negative 3', '−3', 'right'], ['menos 3', '−3', 'right'], ['minus 3', '3', 'unsure'], ['10 minus 3', '-3', 'unsure'],
    ['6 square metres', '6 m²', 'right'], ['6 sq m', '6 m²', 'right'], ['6 cubic metres', '6 m²', 'unsure'], ['6 cubic centimetres', '6 cm³', 'right'], ['6 metres squared', '6 m²', 'right'], ['6 metres', '6 m²', 'unsure'],
  ] as const)('%s for %s is %s', (typed, right, verdict) => { expect(check(typed, right)).toBe(verdict); });
  it.each([['x ≠ 9', 'x = 9'], ['x ≮ 9', 'x < 9'], ['x > 9', 'x = 9'], ['≥9', '9'], ['±9', '9']])('never calls %s right for %s', (typed, right) => { expect(check(typed, right)).toBe('unsure'); });

  it('accepts a number without its unit only if the question names the unit', () => {
    expect(check('27', '27 kg', ['60 kg'], { prompt: 'What is 30% of 90 kg?' })).toBe('right');
    expect(check('27', '27 kg', ['60 kg'], { prompt: 'What is 30% of 90 kilograms?' })).toBe('right');
    expect(check('72', '72%', ['28%'], { prompt: 'What percentage did he get right?' })).toBe('right');
    expect(check('0.72', '72%', ['28%'], { prompt: 'What percentage did he get right?' })).toBe('unsure');
    expect(check('270', '27 kg', ['60 kg'], { prompt: 'What is 30% of 90 kg?' })).toBe('wrong');
    expect(check('27', '27 kg', ['60 kg'], { prompt: 'What does it weigh?' })).toBe('unsure');
    expect(check('60', '27 kg', ['60 kg'], { prompt: 'What does it weigh?' })).toBe('unsure');
    expect(check('60 kg', '27 kg', ['60 kg'], { prompt: 'What does it weigh?' })).toBe('wrong');
  });
  it('accepts the thing that was counted', () => {
    const pencils = { prompt: 'Sam has 9 pencils and finds 8 more. How many pencils does Sam have?' };
    expect([check('17 pencils', '17', ['16'], pencils), check('18 pencils', '17', ['16'], pencils), check('17 apples', '17', ['16'], pencils)]).toEqual(['right', 'wrong', 'unsure']);
    expect(check('5 boys', '5', ['4'], { prompt: 'How many more girls than boys are there?' })).toBe('unsure');
    expect(check('17 libros', '17', ['16'], { language: 'es', prompt: '¿Cuántos libros tiene?' })).toBe('right');
  });
  it('asks the student when a number fits more than one choice', () => {
    expect(check('50', '50 N to the right', ['50 N to the left'])).toBe('unsure');
    expect(check('50 N to the left', '50 N to the right', ['50 N to the left'])).toBe('wrong');
  });
  it('asks the student when a number means two things in two countries', () => {
    expect(check('1.000', '1000', ['1'], { language: 'es' })).toBe('unsure');
    expect(check('1.000', '1', ['1000'], { language: 'en' })).toBe('unsure');
    expect(check('1.000', '1000', ['100'], { language: 'es' })).toBe('right');
    expect(check('2,5 kg', '2.5 kg', [], { language: 'it' })).toBe('right');
    expect(check('1,000', '1', [], { language: 'en' })).toBe('unsure');
  });
  it('asks when the pack’s own number can be read two ways, unless it is typed the same', () => {
    for (const [right, language] of [['1,500 m', 'es'], ['1.500 m', 'en'], ['12.125 m', 'en'], ['1.500 m', 'hi']] as const) {
      const number = right.split(' ')[0]!, plain = number.replace(/[.,]/, ''), decimal = String(Number(number.replace(',', '.')));
      expect([right, ...[plain, decimal, number.replace(/[.,]/, (m) => (m === ',' ? '.' : ','))].map((n) => check(`${n} m`, right, ['15 m'], { language }))]).toEqual([right, 'unsure', number === '12.125' ? 'right' : 'unsure', 'unsure']);
      expect(check(right.toUpperCase().replace('M', 'm'), right, ['15 m'], { language })).toBe('right');
    }
    expect(check('1.5', '1,5', [], { language: 'en' })).toBe('unsure'); // the pack may mean 1 and 5
    expect([check('1500 m', '1,500 m'), check('1500 m', '1.500 m', [], { language: 'it' }), check('1500 m', '1.500 m', [], { language: 'es' }), check('1.5 m', '1,500 m'), check('9 m', '1,500 m', [], { language: 'es' })]).toEqual(['right', 'right', 'unsure', 'unsure', 'wrong']); // Spain and Mexico write it differently
  });
  it('says wrong for the opposite sign only when that is one of the choices', () => {
    expect([check('5', '−5', ['5', '3']), check('5', '−5', ['3']), check('-5', '5', ['−5']), check('-5', '5', ['3'])]).toEqual(['wrong', 'unsure', 'wrong', 'unsure']);
  });
  describe('never drops a sign that could change the answer', () => {
    const PAIRS: [string, string[]][] = [
      ['5:4', ['54', '5 4', '5.4', '5/4', '5-4']], ['5', ['5!', '(5)', '5?', '5:', '5;', '-(5)', '#5', '5²', '√5', '5″', "5'", '5*', '|5|', '[5]', '5…', '5_', '5, ']], ['5!', ['5']], ['(2, 3)', ['2 3', '2,3', '23', '2.3']], ['(5)', ['5']],
      ['x²', ['x2', 'x₂', '2x']], ['x₂', ['x²', 'x^2']], ['101₂', ['1012', '101', '101²']], ['1012', ['101₂']], ['5²', ['52', '5 2', '25']], ['10⁻³', ['10-3', '10³', '103', '10 3']], ['5°', ['5']], ['f(2)', ['f2', 'f 2']], ['3 × 4', ['34', '3 4', '3x4y']],
      ['1 1/2', ['11/2', '1/2', '1.5', '1 2']], ['3-6', ['36', '3 6', '-6']], ['12:30', ['1230', '12.30', '12 30']], ['9007199254740993', ['9007199254740992']], ['1.10', ['1.1']], ['1.1', ['1.10']], ['7', ['007', '07', '7.0', '+7', '=7', '7=', '≈7', '7+', '7-', '%7', '7/1', '7 7']],
    ];
    it.each(PAIRS)('%s', (right, typed) => { expect(typed.filter((x) => check(x, right, ['99', '98']) === 'right')).toEqual([]); });
  });
  it.each([
    ['5 ms', '5 m s'], ['5 m s', '5 ms'], ['5 mN', '5 m N'], ['5 s', '5 S'], ['5 S', '5 s'], ['5 Pa', '5 pA'], ['5 g', '5 G'], ['5 K', '5 k'], ['5 MHz', '5 mhz'], ['5 mg', '5 Mg'], ['5 °C', '5 C'], ['5 m²', '5 m'], ['5 m²', '5 m³'], ['5 m²', '5 m 2'], ['5 m/s', '5 s/m'],
    ['12', '12 s'], ['12', '12 seconds'], ['12', '12%'], ['12', '12 cm'], ['5 m', '5 ms'], ['5 pen', '5 pence'], ['5 m', '5 m long and 3'],
  ])('%s is not the same as %s', (right, typed) => { expect(check(typed, right, ['99'])).toBe('unsure'); });
  it.each([['5 km', '5 KM'], ['27 kg', '27 KG'], ['5 N', '5 n'], ['5 N m', '5 Nm'], ['5 m/s', '5 m / s'], ['5 m/s', '5 m per s'], ['5 kPa', '5 kpa'], ['5 metres', '5 Metres'], ['5 m²', '5 m^2'], ['5 apples', '5 apple']])('%s is the same as %s', (right, typed) => { expect(check(typed, right, ['99'])).toBe('right'); });
  it('counts only the thing the question asks for', () => {
    const each = { prompt: 'Four friends share 20 pens. How many pens does each one get?' }, hours = { prompt: 'How many hours are there in 2 days?' };
    expect(['5 pens', '5 pen', '5 friends', '5 one', '5 pens each', '4 pens'].map((x) => check(x, '5', ['4'], each))).toEqual(['right', 'right', 'unsure', 'unsure', 'unsure', 'wrong']);
    expect(['48 hours', '48 h', '48 days', '2 days', '24 hours'].map((x) => check(x, '48', ['24'], hours))).toEqual(['right', 'right', 'unsure', 'unsure', 'wrong']);
  });
  it('takes a unit as named only when the question uses it as a unit', () => {
    const named = (typed: string, right: string, prompt: string) => check(typed, right, ['99 A'], { prompt });
    expect(named('5', '5 A', 'What is the current in a circuit with 10 V across 2 ohms?')).toBe('unsure');
    expect(named('5', '5 s', 'How long does the second race take?')).toBe('unsure');
    expect(named('5', '5 m', "What's the length? I'm not sure.")).toBe('unsure');
    expect(named('5', '5 m', 'How far, at 5 m/s for 1 s?')).toBe('unsure');
    expect(named('5', '5 m/s', 'How fast is it, in m/s?')).toBe('right');
    expect(named('5', '5 m', 'How far is it, in metres?')).toBe('right');
    expect(named('200', '200 cm', 'How many cm are there in 2 m?')).toBe('right');
  });
  it('asks when what was typed also fits a wrong choice', () => {
    expect(check('9', 'x = 9', ['y = 9'])).toBe('unsure');
    expect(check('50', '50 kg', ['50 N'], { prompt: 'What is the mass in kg?' })).toBe('unsure');
    expect(check('50 newtons', '50 N', ['50 kg'])).toBe('right');
  });
  it('reads the digits of other scripts', () => {
    expect(check('١٣', '13', [], { language: 'ar' })).toBe('right');
    expect(check('13', '१३', [], { language: 'hi' })).toBe('right');
    expect(check('３９．２', '39.2', [], { language: 'zh' })).toBe('right');
    expect(check('٣٩٫٢', '39.2', [], { language: 'ar' })).toBe('right');
    expect(check('١٤', '13', [], { language: 'ar' })).toBe('wrong');
  });
});

describe('words', () => {
  it.each([
    ['gravity', 'Gravity'], ['  GRAVITY. ', 'Gravity'], ['“gravity”', 'Gravity'], ['“yes”', '"Yes"'], ['-', '−'], ['html', 'HTML'], ['nasa', 'NASA'], ['yes', 'Yes'], ['sun', 'The Sun'], ['İSTANBUL', 'İstanbul'], ['empty cart', 'The empty cart'], ['It’s gravity', "It's gravity"], ['प्रकाश संश्लेषण', 'प्रकाश संश्लेषण'], ['光合作用', '光合作用。'],
    ['الجاذبية', 'الجاذِبيّة'], ['фотосинтез', 'Фотосинтез'], ['Fotosi\u0301ntesis', 'Fotosíntesis'], ['\u200fالجاذبية\u200e', 'الجاذبية'], ['dna', 'DNA'], ['CO2', 'CO₂'],
  ])('%s is the same as %s', (typed, right) => { expect(check(typed, right)).toBe('right'); });

  it.each([
    ['photosinthesis', 'Photosynthesis'], ['nitrite', 'nitrate'], ['causal', 'casual'], ['waning gibbous', 'Waxing gibbous'], ['banana', 'Gravity'], ['not gravity', 'Gravity'], ['gravity and friction', 'Gravity'], ['की', 'कि'], ['植物不能进行光合作用', '植物能进行光合作用'],
    ['the person’s body stops moving forward', "The person's body keeps moving forward"], ['test yourself again', 'Test yourself again on another day'], ['12', 'Gravity'],
    // An accent, a space, a comma or a small word can make another word
    ['ano', 'año'], ['papa', 'papá'], ['schon', 'schön'], ['ma', 'má'], ['ان', 'إن'], ['كُتِبَ', 'كَتَبَ'], ['now here', 'nowhere'], ['few people', 'A few people'], ['Lets eat Grandma', 'Let’s eat, Grandma'], ['Gravity?', 'Gravity'], ['C', 'C++'], ['>=', '>'], ['CO', 'Co'], ['co', 'CO'], ['co2', 'CO2'], ['h2o', 'H2O'],
  ])('leaves %s for %s to the student', (typed, right) => { expect(check(typed, right, ['Friction', 'Tension in a rope'])).toBe('unsure'); });
  it('an answer that is only a sign can be typed', () => {
    expect([check(' < ', '<', ['>', '=']), check(' > ', '<', ['>', '='])]).toEqual(['right', 'wrong']);
  });

  it('says wrong only for exactly one of the wrong choices', () => {
    expect(check('Friction', 'Gravity', ['Friction'])).toBe('wrong');
    expect(check('fricton', 'Gravity', ['Friction'])).toBe('unsure');
  });
  it('points out the words the student did not use, and not the small ones', () => {
    const missed = (typed: string, right: string, others: string[] = [], language = 'en') => look(typed, right, others, { language }).missed;
    const bus = ['The bus pushes the person forward', "The person's weight gets bigger"];
    expect(missed('it stops', "The person's body keeps moving forward", bus)).toEqual(['body', 'keeps', 'moving']);
    expect(missed('the body is still moving', "The person's body keeps moving forward", bus)).toEqual(['keeps']);
    expect(missed('oxigen', 'Carbon dioxide and water', ['Oxygen and water', 'Oxygen and carbon dioxide'])).toEqual(['Carbon', 'dioxide', 'water']); // every word is also in a wrong choice
    expect(missed('carbon dioxid, waters', 'Carbon dioxide and water')).toEqual([]); // a slip or a plural still counts as used
    expect(missed('nitrite', 'nitrate')).toEqual(['nitrate']);
    expect(missed('more atoms', 'Because it has more matter in it')).toEqual(['matter']);
    expect(missed('forty in each hundred', '40 out of every 100')).toEqual([]);
    expect(missed('x', 'Porque tiene más materia', [], 'es')).toEqual(['tiene', 'materia']);
    expect(missed('x', 'क्योंकि इसमें अधिक पदार्थ है', [], 'hi')).not.toContain('क्योंकि');
    expect(missed('x', 'La planta absorbe dióxido de carbono', [], 'es')).toEqual(['planta', 'absorbe', 'dióxido', 'carbono']);
    expect(missed('水', '二氧化碳和水', [], 'zh').join('')).toContain('二氧化碳');
    expect(missed('x', 'one1 '.repeat(3) + 'alpha bravo charlie delta echoes foxtrot golfing hotels').length).toBe(5); // no more than 5
    expect(missed('gravity', 'Gravity')).toEqual([]);
    expect(missed('12 N', '39.2 N')).toEqual([]); // a number has no key words
    expect([missed('oxygène', 'L’oxygène', [], 'fr'), missed('acqua', "L'acqua", [], 'it'), missed('جاذبية', 'الجاذبية', [], 'ar')]).toEqual([[], [], []]); // the article is not a word they missed
    expect(missed('azote', "L'oxygène", [], 'fr')).toEqual(['oxygène']);
    expect([missed('1 h 30 min', '1 hour 30 minutes'), missed('3×10^8 m/s', '3 × 10⁸ metres per second')]).toEqual([[], []]); // short names of units count
    expect(missed('water', 'Carbon dioxide and water', ['Carbon dioxide and oxygen'])).toEqual(['Carbon', 'dioxide']);
    expect([missed('soluble', 'Not soluble'), missed('blue light', 'Red light'), missed('RNA', 'DNA')]).toEqual([['Not'], ['Red'], ['DNA']]); // a short word can turn the meaning round
    expect(missed('40 N', 'It pushes you back with 40 N')).toEqual(['pushes', 'back']);
    expect(missed('x', 'Water and more water')).toEqual(['Water']);
    expect(missed('x', 'Weil die Pflanze nicht genug Wasser bekommt', [], 'de')).toEqual(['Pflanze', 'genug', 'Wasser', 'bekommt']);
    expect(missed('x'.repeat(3_000_000), 'Gravity')).toEqual(['Gravity']);
  });
  it('takes an empty answer as "I don’t know"', () => {
    for (const typed of ['', '  \n', '?', '...']) expect(look(typed, 'Gravity')).toEqual({ verdict: 'wrong', missed: [] });
  });
});

  it('never says right when two choices are typed at once', () => {
    let tried = 0;
    for (const p of packs) for (const q of p.questions.filter((x) => !needsChoices(x))) for (const other of q.choices.filter((_, i) => i !== q.answer)) {
      const right = q.choices[q.answer]!;
      for (const typed of [`${right} ${other}`, `${other} ${right}`, `${right}, ${other}`, `${right} or ${other}`, `${right}/${other}`, `not ${right}`]) {
        tried++;
        expect(checkAnswer(typed, q, p.language).verdict, `${typed} for ${right}`).not.toBe('right');
      }
    }
    expect(tried).toBeGreaterThan(500);
  });
it('tapping a choice always gets a clear answer, for every question in our packs', () => {
  let n = 0;
  for (const p of packs) for (const q of p.questions) for (const [i, choice] of q.choices.entries()) { expect([choice, checkAnswer(choice, q, p.language).verdict]).toEqual([choice, i === q.answer ? 'right' : 'wrong']); n++; }
  expect(n).toBeGreaterThan(200);
});
it('tapping a choice is clear even when two choices look alike', () => {
  for (const [right, wrong] of [['5 MW', '5 mW'], ['año', 'ano'], ['x²', 'x2'], ['The cell', 'Cell'], ['1,000', '1000.0']] as const) {
    expect([check(right, right, [wrong]), check(wrong, right, [wrong])]).toEqual(['right', 'wrong']);
  }
});

describe('questions that make no sense without their choices', () => {
  const needs = (prompt: string, choices = ['a b', 'c d', 'e f']) => needsChoices({ prompt, choices, answer: 0, explanation: '', reviewed: false });
  it.each([
    'Which of these forces can act without touch?', 'Which of the following is a mammal?', 'Choose the best answer from the list below.', 'Which one is a mammal?', 'Which is a prime number?', 'Which statement is true?', 'Which plan will help her?',
    '¿Cuál de estos es un mamífero?', '¿Cuál de las siguientes opciones es correcta?', 'Lequel de ces animaux est un mammifère ?', 'Parmi ces animaux, lequel vole ?', 'Quale di questi è un mammifero?', 'Quale delle seguenti frasi è vera?',
    'Qual destes é um mamífero?', 'Qual das seguintes frases é verdadeira?', 'Welches dieser Tiere ist ein Säugetier?', 'Welche der folgenden Aussagen ist richtig?', 'निम्नलिखित में से कौन सा स्तनधारी है?', 'इनमें से कौन सा सही है?', 'أي من هذه الحيوانات من الثدييات؟', 'أيّ مما يلي صحيح؟', '下列哪个是哺乳动物？', '以下哪一项是正确的？',
  ])('%s', (prompt) => { expect(needs(prompt)).toBe(true); });
  it.each([
    'What is 9 + 4?', 'Solve 4x = 36.', 'Which number makes x + 9 = 15 true?', 'Which force pushes you forward?', 'What does the Moon do in the days that follow?', 'Why do these two forces not cancel out?', 'What is chlorophyll for?',
    '¿Cuánto es 9 + 4?', '¿Cuál es la capital de Francia?', 'Quelle est la capitale de la France ?', 'Qual é a capital do Brasil?', 'Qual è la capitale della Francia?', 'भारत की राजधानी क्या है?', 'ما هي عاصمة مصر؟', '中国的首都是哪里？',
  ])('but not: %s', (prompt) => { expect(needs(prompt)).toBe(false); });
  it('a question with two choices is a guess between them, in any language', () => { expect(needs('8 + 6 is the same as 10 + 4.', ['True', 'False'])).toBe(true); });
  it('but not one whose choices only use the same words', () => {
    for (const last of ['Both of them act on the book', 'When you first see steam above the water', 'All of the water is gone']) expect(needs('Why is that?', ['a b', 'c d', last])).toBe(false);
  });
  it('so is one whose choices point at each other', () => {
    for (const last of ['All of the above', 'None of these', 'None of the above answers', 'Both A and B', 'Neither of them', 'Todas las anteriores', 'Aucune de ces réponses', '以上都是']) expect(needs('What is it?', ['a b', 'c d', last])).toBe(true);
  });
});
