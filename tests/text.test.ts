import { afterEach, describe, expect, it, vi } from 'vitest';
import { packFromDraft } from '../src/packs/make';
import { en } from '../src/text/en';
import { formatCountry, formatDate, formatLanguage, formatList, formatSize, messageFor } from '../src/text/format';
import { LANGUAGES, loadWords, onWords, Problem, t, translateLabel, wordsNow } from '../src/text/words';

afterEach(() => loadWords('en'));

describe('the name of a country', () => {
  it('is in the student’s language, and in English if it cannot be', async () => {
    const names = () => [formatCountry('IN', 'India'), formatCountry('ES', 'Spain'), formatCountry('GB-ENG', 'England'), formatCountry(undefined, 'International'), formatCountry('QX', 'Somewhere'), formatCountry('nonsense', 'Somewhere')];
    const other = ['International', 'Somewhere', 'Somewhere'];
    expect(names()).toEqual(['India', 'Spain', 'England', ...other]);
    await loadWords('hi'); expect(names()).toEqual(['भारत', 'स्पेन', 'इंग्लैंड', ...other]);
    await loadWords('it'); expect(names()).toEqual(['India', 'Spagna', 'Inghilterra', ...other]);
    await loadWords('es'); expect(names()).toEqual(['India', 'España', 'Inglaterra', ...other]);
  });
});
type Word = string | Record<string, string>;
const forms = (w: Word) => (typeof w === 'string' ? [w] : Object.values(w));
const names = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();
const english = Object.entries(en) as [string, Word][];

describe('filling in words', () => {
  it('puts values in, and writes numbers the way the language does', async () => {
    expect(t('error.manySections', { max: 40, n: 1234 })).toContain('1,234');
    await loadWords('es');
    expect(t('error.manySections', { max: 40, n: 12345 })).toContain('12.345');
  });
  it('never treats a pack’s own words as instructions', () => {
    expect(t('error.tooLong', { what: '$& {max} {what}', max: 5, size: 6 })).toBe('$& {max} {what} is too long. The most is 5 characters, and this is 6.');
  });
  it('keeps right-to-left words in place inside a sentence', () => {
    expect(t('error.tooLong', { what: 'النص', max: 5, size: 6 })).toBe('\u2068النص\u2069 is too long. The most is 5 characters, and this is 6.');
  });
});

describe('changing language', () => {
  it('never changes what is saved: the same draft gives the same pack in every language', async () => {
    const draft = { title: 'T', subject: 'S', language: 'en', lesson: [{ heading: 'H', body: 'B' }], questions: [] }, packs = [];
    for (const { code } of LANGUAGES) { await loadWords(code); packs.push([...await packFromDraft(draft, code)].join()); }
    expect(new Set(packs).size).toBe(1);
    await loadWords('es');
    expect([translateLabel('Any level'), translateLabel('Year 9'), translateLabel(null)]).toEqual(['Cualquier nivel', 'Year 9', null]);
  });
  it('uses the closest language there is, and English when there is none', async () => {
    for (const [wanted, got] of [['es-MX', 'es'], ['es', 'es'], ['xx', 'en'], ['en-GB', 'en']] as const) { await loadWords(wanted); expect([wanted, wordsNow().language]).toEqual([wanted, got]); }
  });
  it('the last choice wins, however long each one takes', async () => {
    await Promise.all(['es', 'en', 'hi', 'es', 'it'].map(loadWords));
    expect(wordsNow().language).toBe('it');
  });
  it('tells the screens once for each change, and gives them a new t', async () => {
    const heard = vi.fn(), before = wordsNow().t, stop = onWords(heard);
    await loadWords('es'); expect(heard).toHaveBeenCalledTimes(1); expect(wordsNow().t).not.toBe(before);
    stop(); await loadWords('it'); expect(heard).toHaveBeenCalledTimes(1);
  });
  it('keeps the words it has if the new ones cannot be opened', async () => {
    await loadWords('es');
    const italian = LANGUAGES.find((l) => l.code === 'it')!, real = italian.load;
    italian.load = () => Promise.reject(new Error('offline'));
    try { await loadWords('it'); expect(wordsNow().language).toBe('es'); } finally { italian.load = real; }
  });
  it('shows the English words for one that is missing', async () => {
    const spanish = LANGUAGES.find((l) => l.code === 'es')!, real = spanish.load;
    spanish.load = () => Promise.resolve({ default: {} });
    try { await loadWords('es'); expect(t('error.packGone')).toBe(en['error.packGone']); } finally { spanish.load = real; }
  });
});

describe('numbers, dates and lists', () => {
  const phone = (language: string) => vi.stubGlobal('navigator', { language });
  afterEach(() => vi.unstubAllGlobals());
  const evening = new Date(2027, 0, 15, 20, 5).getTime();
  it('follow the app’s language, whatever language the phone is in', async () => {
    phone('en-US'); await loadWords('es');
    expect([formatSize(1536), formatSize(2048), formatSize(1536 * 1024)]).toEqual(['1,5 KB', '2,0 KB', '1536,0 KB']);
    expect(formatDate(evening)).toMatch(/^15 ene 2027, 20:05$/);
    await loadWords('hi'); expect(formatDate(evening)).toMatch(/जन/);
  });
  it('follow the student’s country when the phone is in the same language', async () => {
    phone('es-MX'); await loadWords('es');
    expect([formatSize(1536), t('error.manySections', { max: 40, n: 12345 })]).toEqual(['1.5 KB', expect.stringContaining('12,345')]);
    phone('en-GB'); await loadWords('en'); expect(formatDate(evening)).toMatch(/^15 Jan 2027, 20:05$/);
    phone('en-US'); expect(formatDate(evening)).toMatch(/^Jan 15, 2027, 8:05/);
  });
  it('name a language in the student’s own, and survive a strange language code', async () => {
    const names = [formatLanguage('en')];
    for (const code of ['es', 'it', 'hi']) { await loadWords(code); names.push(formatLanguage('en').normalize('NFC')); }
    expect([names, formatLanguage('x_y')]).toEqual([['English', 'inglés', 'inglese', 'अंग्रेज़ी'.normalize('NFC')], 'x_y']);
  });
  it('join words the way the pack’s language does, and survive a strange language code', () => {
    expect([formatList(['a', 'b', 'c'], 'en'), formatList(['ا', 'ب'], 'ar'), formatList(['a', 'b'], 'x_y')]).toEqual(['a, b, c', expect.not.stringContaining(','), 'a, b']);
    // These languages have no comma in a list of measurements, so the words ran together.
    expect([formatList(['植物', '养分', '光'], 'zh'), formatList(['植物', '光'], 'ja'), formatList(['свет', 'вода'], 'ru'), formatList(['ışık', 'su'], 'tr')]).toEqual(['植物、养分、光', '植物、光', 'свет, вода', 'ışık, su']);
  });
});

describe('errors', () => {
  it('that did not come from this app never show the browser’s own words', async () => {
    await loadWords('it');
    const own = new Problem('error.packGone');
    expect(messageFor(own)).toBe(own.message);
    for (const e of [new TypeError('Failed to fetch'), new DOMException('The operation was aborted.'), 'text', undefined]) expect(messageFor(e)).toMatch(/^Qualcosa è andato storto/);
  });
  it('have a code and values, and a message in the chosen language', async () => {
    const e = new Problem('error.fewChoices', { n: 3 });
    expect([e instanceof Error, e.code, e.values, e.message]).toEqual([true, 'error.fewChoices', { n: 3 }, 'Question 3 needs at least 2 choices.']);
    await loadWords('es');
    const draft = { title: 'x'.repeat(5000), subject: 'S', lesson: [], questions: [] };
    const said = await packFromDraft(draft, 'es').catch((x: Problem) => x) as Problem;
    expect([said.code, said.values.size]).toEqual(['error.tooLong', 5000]);
    expect(said.message).not.toMatch(/too long|The title/);
    expect(said.message).toContain('5000');
  });
  it('labels are translated, and one it does not know is left as it is', async () => {
    await loadWords('es');
    expect(translateLabel(en['label.student'])).not.toBe(en['label.student']);
    expect([translateLabel(null), translateLabel('Something else')]).toEqual([null, 'Something else']);
  });
});

describe.each(LANGUAGES.filter((l) => l.code !== 'en'))('$code', ({ code, load }) => {
  it('has every word, and nothing extra', async () => {
    const words = (await load!()).default as Record<string, Word>;
    expect({ missing: english.map(([k]) => k).filter((k) => !words[k]), extra: Object.keys(words).filter((k) => !(k in en)) }).toEqual({ missing: [], extra: [] });
  });
  it('uses the same values in each one', async () => {
    const words = (await load!()).default as Record<string, Word>;
    for (const [key, word] of english) for (const form of forms(words[key] ?? '')) {
      const want = names(forms(word).at(-1)!), got = names(form);
      expect([key, form, got === want || (typeof word !== 'string' && got === want.replace(/\{n\},?/, ''))]).toEqual([key, form, true]); // "one question" may leave {n} out
    }
  });
  it('has every plural form the language needs', async () => {
    const words = (await load!()).default as Record<string, Word>, rules = new Intl.PluralRules(code);
    const needed = [...new Set(Array.from({ length: 201 }, (_, n) => rules.select(n)))];
    for (const [key, word] of english) {
      expect([key, typeof words[key]]).toEqual([key, typeof word]);
      if (typeof word !== 'string') expect([key, needed.filter((f) => !(words[key] as Record<string, string>)[f])]).toEqual([key, []]);
    }
  });
  it('has nothing empty, and no whole sentence left in English', async () => {
    const words = (await load!()).default as Record<string, Word>;
    for (const [key, word] of english) for (const form of forms(words[key] ?? '-')) {
      expect([key, form.trim().length > 0 && form === form.trim()]).toEqual([key, true]);
      if (form.split(' ').length > 3) expect([key, forms(word).includes(form)]).toEqual([key, false]);
    }
  });
});
