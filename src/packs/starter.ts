// The pack that comes with the app, so a new student never sees an empty list.
// These are the same bytes as the library's copy, so downloading that one too keeps one copy.
import percentages from '../../content/percentages.json';
import { bestLanguage } from '../language';
import { encodePack, PackSchema } from './pack';

// Every translation is saved with the app, so this works offline too. Only the one needed is opened.
const translated = import.meta.glob<{ default: unknown }>('../../content/*/percentages.json');
const fileOf = new Map(Object.keys(translated).map((path) => [path.split('/').at(-2)!, path]));

export async function starterPack(language: string): Promise<Uint8Array> {
  const code = bestLanguage(['en', ...fileOf.keys()], language), open = translated[fileOf.get(code ?? 'en') ?? ''];
  const file = await open?.().catch(() => undefined); // if it cannot be read, English is better than nothing
  return encodePack(PackSchema.parse(file?.default ?? percentages));
}
