// The language the student chose. It is kept outside the database, so the app knows it before it shows anything.
const KEY = 'language';
let memory: string | null = null; // used when the browser blocks storage, so the choice lasts until the app closes

// Such as en, pt-BR, es-419 or zh-Hans. Nothing longer, because a pack's code could then carry someone's name.
export const LANGUAGE = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/;

// Null until the student has chosen.
export function getLanguage(): string | null {
  try { memory = localStorage.getItem(KEY) ?? memory; } catch { /* blocked */ }
  return memory && LANGUAGE.test(memory) ? memory : null;
}

export function rememberLanguage(code: string): void {
  if (!LANGUAGE.test(code)) throw new Error('Choose a language.');
  memory = code;
  try { localStorage.setItem(KEY, code); } catch { /* blocked or full */ }
}

// The chosen language, or the phone's own until they choose.
export const languageNow = () => getLanguage() ?? navigator.language ?? 'en';

// Which of these codes fits best: the very same one, then the language on its own, then any variety of it.
export function bestLanguage(codes: string[], wanted: string): string | undefined {
  const exact = wanted.toLowerCase(), base = (code: string) => code.toLowerCase().split('-')[0];
  return codes.find((c) => c.toLowerCase() === exact) ?? codes.find((c) => c.toLowerCase() === base(exact)) ?? codes.find((c) => base(c) === base(exact));
}
