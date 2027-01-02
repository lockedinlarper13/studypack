// The app's words, in the language the student chose. Screens use useText, in index.ts. The engine uses t and Problem.
import { bestLanguage, languageNow } from '../language.ts';
import { en } from './en.ts';

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
type English = typeof en;
export type Key = keyof English;
// What a translation file must have. A missing or misspelled key fails the type check.
export type Words = { [K in Key]: English[K] extends string ? string : Forms };

// The {names} in a word, so that a missing value fails the type check too.
type Names<S> = S extends `${string}{${infer N}}${infer Rest}` ? N | Names<Rest> : never;
type NamesOf<W> = W extends string ? Names<W> : 'n' | Names<W[keyof W]>;
export type Values<K extends Key> = [NamesOf<English[K]>] extends [never] ? [] : [Record<NamesOf<English[K]>, string | number>];

// Every language the app is in, by its own name. To add one, write its file and add a line here.
// Only the chosen one is loaded, but all of them are saved with the app, so changing works offline.
export const LANGUAGES: { code: string; name: string; load?: () => Promise<{ default: Partial<Words> }> }[] = [
  { code: 'en', name: 'English' }, // always here, for any word that is missing
  { code: 'es', name: 'Español', load: () => import('./es.ts') },
  { code: 'it', name: 'Italiano', load: () => import('./it.ts') },
  { code: 'hi', name: 'हिन्दी', load: () => import('./hi.ts') },
];
const RIGHT_TO_LEFT = /^(ar|fa|he|ur)\b/, RTL_LETTER = /[\u0590-\u08ff\ufb1d-\ufefc]/;

let language = 'en', words: Partial<Words> = {}, turn = 0;
// How the student writes numbers and dates. A phone in Mexican Spanish writes 1.5, and one in Spain writes 1,5.
export function place(): string {
  const phone = globalThis.navigator?.language ?? '';
  return phone.split('-')[0] === language ? phone : language;
}
const screens = new Set<() => void>();

export function t<K extends Key>(key: K, ...values: Values<K>): string {
  const word: string | Forms | undefined = words[key];
  return fill(word ?? en[key], word ? language : 'en', values[0] ?? {});
}
function fill(word: string | Forms, code: string, values: Record<string, string | number>): string {
  const text = typeof word === 'string' ? word : word[new Intl.PluralRules(code).select(Number(values.n))] ?? word.other;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => {
    const value = values[name];
    if (typeof value === 'number') return new Intl.NumberFormat(code === language ? place() : code).format(value);
    // Keeps a title in one direction from mixing up a sentence in the other.
    return value === undefined ? all : RTL_LETTER.test(value) || RIGHT_TO_LEFT.test(code) ? `\u2068${value}\u2069` : value;
  });
}

// A new t each time the words change, so a screen that uses it is drawn again.
let now = { t, language };
export const wordsNow = () => now;
export function onWords(changed: () => void): () => void {
  screens.add(changed);
  return () => { screens.delete(changed); };
}

// If a language cannot be opened, the words stay as they are.
export async function loadWords(wanted: string): Promise<void> {
  const mine = ++turn, code = bestLanguage(LANGUAGES.map((l) => l.code), wanted) ?? 'en', load = LANGUAGES.find((l) => l.code === code)!.load;
  const loaded = load ? await load().then((file) => file.default, () => null) : {};
  if (!loaded || mine !== turn) return; // it failed, or they chose again meanwhile
  words = loaded;
  language = code;
  now = { language, t: (key, ...values) => t(key, ...values) };
  const page = globalThis.document?.documentElement;
  if (page) { page.lang = code; page.dir = RIGHT_TO_LEFT.test(code) ? 'rtl' : 'ltr'; }
  for (const changed of screens) changed();
}

// Call this before the first screen, so nobody sees English first. A slow connection does not hold the app up for
// more than two seconds: it starts in English, and changes when the words arrive.
export function startWords(): Promise<unknown> {
  return Promise.race([loadWords(languageNow()), new Promise((done) => setTimeout(done, 2000))]);
}

// An error the student can read, in their language. `code` says which one it is, whatever the language.
export class Problem<K extends Key = Key> extends Error {
  readonly code: K;
  readonly values: Record<string, string | number>;
  constructor(code: K, ...values: Values<K>) {
    super(t(code, ...values));
    this.code = code;
    this.values = values[0] ?? {};
  }
}

// Packs and lists keep these in English, so a pack is the same on every phone. This finds the translation. Anything it
// does not know stays as it is.
const LABELS = ['label.student', 'label.ai', 'label.aiTranslated', 'label.anyLevel'] as const;
export function translateLabel<L extends string | null>(label: L): L | string {
  const key = LABELS.find((k) => en[k] === label);
  return key ? t(key) : label;
}
