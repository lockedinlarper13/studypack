// Starts the upload program on Supabase, which runs Deno. `npm run build:uploads` makes one file from this.
import { database, toBase64 } from './database.ts';
import { answer, type Store } from './program.ts';
import { publishedPacks } from './published.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (request: Request) => Promise<Response>): void };

const need = (name: string) => Deno.env.get(name) || (() => { throw new Error(`${name} is not set.`); })();
const site = need('SITE'); // our website's address, such as https://example.org, with no / at the end
const packs = need('PACK_LIST'); // the address of packs/index.json on our website
const call = database(need('SUPABASE_URL'), JSON.parse(need('SUPABASE_SECRET_KEYS')).default); // Supabase sets these two

function oneOf<T extends string>(said: unknown, answers: readonly T[]): T {
  return answers.find((a) => a === said) ?? (() => { throw new Error('The database gave an unknown answer.'); })();
}
const store: Store = {
  receive: async (pack) => oneOf(await call('receive_upload', { pack_base64: toBase64(pack) }), ['saved', 'known', 'full', 'busy']),
  isPublished: publishedPacks(packs),
  report: async (about, why) => oneOf(await call('receive_report', { about, why }), ['saved', 'busy']),
};
Deno.serve((request) => answer(request, store, site));
