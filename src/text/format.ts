// Writes sizes, dates and lists for a screen. Use these with useText, so they change with the language.
import { place, Problem, t } from './words.ts';

// 1536 gives "1.5 KB", or "1,5 KB".
export function formatSize(bytes: number): string {
  return t('size.kb', { size: new Intl.NumberFormat(place(), { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(bytes / 1024) });
}

// The day and the time, such as savedAt.
export const formatDate = (time: number) => new Intl.DateTimeFormat(place(), { dateStyle: 'medium', timeStyle: 'short' }).format(time);

// A language in its own words, such as "Español" for es.
export function languageName(code: string): string {
  try { const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code; return name[0]!.toLocaleUpperCase(code) + name.slice(1); }
  catch { return code; } // an older phone
}

// The name of a language, in the student's own: 'en' gives "English", or "inglés" for someone who reads Spanish.
export function formatLanguage(code: string): string {
  try { return new Intl.DisplayNames([place()], { type: 'language' }).of(code) ?? code; } catch { return code; } // a code nobody knows
}

// The name of a country, in the student's language. The browser knows them, but not the parts of a country, such as England.
export function formatCountry(code: string | undefined, english: string): string {
  if (code === 'GB-ENG') return t('class.england');
  try { return (code && new Intl.DisplayNames([place()], { type: 'region', fallback: 'none' }).of(code)) || english; } catch { return english; }
}

// Words from a pack, such as `missed`, so give the pack's language. The comma is the one that language puts between the
// first two of many: "a, b, c", or "a、b、c" in Chinese. There is no "and", because these are not a sentence.
export function formatList(words: string[], packLanguage: string): string {
  let comma = ', ';
  try { comma = new Intl.ListFormat(packLanguage).formatToParts(['a', 'b', 'c', 'd'])[1]!.value; } catch { /* a code nobody knows */ }
  return words.join(comma);
}

// What to show when something fails. Our own errors are in the student's language. Anything else, such as an error from
// the browser, is in English or in the phone's language, and would mean nothing to them.
export const messageFor = (e: unknown): string => (e instanceof Problem ? e.message : t('error.unexpected'));
