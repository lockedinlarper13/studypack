// The small program at a public address. It takes a pack, checks it, and puts it where only we can read it.
// Anyone can send anything here, so it answers in fixed sentences and never repeats what it was sent.
import { z } from 'zod';
import { MAX_PACK_BYTES } from '../../src/packs/pack.ts';
import { checkUpload, Refused, TOO_BIG } from './check.ts';

export const REASONS = ['wrong', 'copied', 'name', 'harmful'] as const; // "name": it has someone's name in it
const Report = z.strictObject({ id: z.string().regex(/^[a-z0-9-]{1,64}$/), reason: z.enum(REASONS) });

export interface Store {
  receive(pack: Uint8Array): Promise<'saved' | 'known' | 'full' | 'busy'>; // the database counts, so two at once cannot pass a limit
  isPublished(id: string): Promise<boolean>;
  report(id: string, reason: (typeof REASONS)[number]): Promise<'saved' | 'busy'>;
}

const CLOSED = 'Uploads are closed right now. Your pack is still on your phone.';
const ANSWERS = {
  saved: [201, 'Sent. A person will decide if it can go in the public library. It might not be added.'],
  known: [409, 'That pack has already been sent.'],
  full: [503, CLOSED],
  busy: [429, 'Many packs are arriving right now. Try again in an hour. Your pack is still on your phone.'],
} as const;
const READ_FOR = 60_000; // ms. Long enough for 50 KB on a slow connection

// Stops at the limit instead of trusting the size the sender gave.
async function readBody(request: Request, most: number): Promise<Uint8Array | 'too big' | 'too slow'> {
  const reader = request.body?.getReader(), bytes = new Uint8Array(most);
  if (!reader) return new Uint8Array();
  let size = 0, timer: ReturnType<typeof setTimeout>;
  const late = new Promise<'too slow'>((done) => { timer = setTimeout(() => done('too slow'), READ_FOR); });
  try {
    for (;;) {
      const part = await Promise.race([reader.read(), late]);
      if (part === 'too slow') return part;
      if (part.done) return bytes.slice(0, size);
      if (size + part.value.length > most) return 'too big';
      bytes.set(part.value, size);
      size += part.value.length;
    }
  } finally { clearTimeout(timer!); void reader.cancel().catch(() => {}); }
}

export async function answer(request: Request, store: Store, site: string): Promise<Response> {
  const headers = {
    'access-control-allow-origin': site, vary: 'origin', 'access-control-allow-methods': 'POST',
    'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400',
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  };
  const say = (status: number, code: string, message: string) => Response.json({ code, message }, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return say(405, 'wrong-kind', 'This address only takes study packs.');

  // Neither kind can be sent by another website's page without the browser asking us first.
  const type = request.headers.get('content-type')?.split(';')[0]!.trim().toLowerCase();
  const isPack = type === 'application/octet-stream';
  if (!isPack && type !== 'application/json') return say(415, 'wrong-kind', 'This address only takes study packs.');

  try {
    const body = await readBody(request, isPack ? MAX_PACK_BYTES : 1000);
    if (body === 'too slow') return say(408, 'too-slow', 'The connection was too slow. Try again. Your pack is still on your phone.');
    if (body === 'too big') return isPack ? say(413, 'too-big', TOO_BIG) : say(413, 'bad-report', 'That report is not valid.');
    if (isPack) {
      const { bytes } = await checkUpload(body);
      const result = await store.receive(bytes), [status, message] = ANSWERS[result];
      return say(status, result, message);
    }
    const report = Report.safeParse(parse(body));
    if (!report.success) return say(400, 'bad-report', 'That report is not valid.');
    if (!await store.isPublished(report.data.id)) return say(404, 'unknown-pack', 'That pack is not in the public library, so there is nothing for us to take down.');
    if (await store.report(report.data.id, report.data.reason) === 'busy') return say(429, 'busy', 'Many reports are arriving right now. Try again in an hour.');
    return say(201, 'reported', 'Thank you. A person will look at this pack.');
  } catch (e) {
    if (e instanceof Refused) return say(400, e.code, e.message);
    console.error('Upload program:', e instanceof Error ? e.name : 'unknown'); // never what was sent
    return say(503, 'full', CLOSED);
  }
}

function parse(body: Uint8Array): unknown {
  try { return JSON.parse(new TextDecoder().decode(body)); } catch { return undefined; }
}
