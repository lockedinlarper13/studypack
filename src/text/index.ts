// For the screens: const t = useText(); then t('home.title'). The words are in en.ts.
import { useSyncExternalStore } from 'react';
import { onWords, wordsNow } from './words';

export { formatCountry, formatDate, formatLanguage, formatList, formatSize, languageName, messageFor } from './format';
export { LANGUAGES, startWords, type Key } from './words';
export const shownLanguage = () => wordsNow().language; // the one the words are in now, such as 'es'
export const useText = () => useSyncExternalStore(onWords, wordsNow).t;
