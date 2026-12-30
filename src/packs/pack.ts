import { Gunzip, gzipSync, strFromU8, strToU8 } from 'fflate';
import { z } from 'zod';

const text = (max: number) => z.string().min(1).max(max);

export const PackSchema = z.object({
  formatVersion: z.literal(2),
  id: z.string().regex(/^[a-z0-9-]{1,64}$/),
  title: text(120),
  language: z.string().max(35).regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/), // such as en, pt-BR, ar
  subject: text(60),
  level: text(40), // such as "Ages 14 to 16"
  edition: z.number().int().min(1).max(999), // only shown, never trusted
  lesson: z.array(z.object({ heading: text(120), body: text(20_000) })).min(1).max(40),
  questions: z.array(z.object({
    prompt: text(1000),
    choices: z.array(text(400)).min(2).max(6),
    answer: z.number().int().min(0),
    explanation: text(2000),
    reviewed: z.boolean(),
  }).refine((q) => q.answer < q.choices.length)).max(100),
  sources: z.array(text(500)).max(30),
});
export type Pack = z.infer<typeof PackSchema>;

// The release leaves out questions that no person has checked yet.
// Simple sums for trying the app. For now it is on every phone, with its questions, until the real library is online.
export const TEST_PACK = 'sample-sums';

export function forRelease(p: Pack): Pack {
  return { ...p, questions: p.questions.filter((q) => q.reviewed) };
}

export const MAX_UNPACKED_BYTES = 1_000_000;

export function encodePack(p: Pack): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(PackSchema.parse(p))), { level: 9, mtime: 0 });
}

// Packs come from other people's phones, so nothing here is trusted. Unzipping
// happens in small steps and stops at the cap, so a tiny file cannot fill memory.
export function decodePack(bytes: Uint8Array): Pack {
  try {
    const parts: Uint8Array[] = [];
    let size = 0, ended = false;
    const gz = new Gunzip((part, final) => {
      size += part.length;
      if (size > MAX_UNPACKED_BYTES) throw new Error('too big');
      parts.push(part);
      if (final) ended = true;
    });
    for (let i = 0; i < bytes.length; i += 256) gz.push(bytes.subarray(i, i + 256), i + 256 >= bytes.length);
    if (!ended) throw new Error('cut short');
    const all = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return PackSchema.parse(JSON.parse(strFromU8(all)));
  } catch {
    throw new Error('That is not a valid study pack.');
  }
}
