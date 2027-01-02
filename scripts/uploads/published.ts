// Which packs are on our website now. Anyone can report a pack, so reports about packs that do not exist are stopped
// here: enough of them would push the real ones out of the table.
import { z } from 'zod';

const List = z.array(z.looseObject({ id: z.string() }));
const KEEP = 5 * 60_000; // ms

export function publishedPacks(list: string, get: typeof fetch = fetch, now: () => number = Date.now): (id: string) => Promise<boolean> {
  let ids: Set<string> | undefined, read = 0, reading: Promise<void> | undefined;
  const refresh = async () => {
    try {
      const reply = await get(list, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      if (!reply.ok) throw new Error(`${reply.status}`);
      ids = new Set(List.parse(await reply.json()).map((p) => p.id));
    } catch { /* the last copy is good enough, if there is one */ }
    if (!ids) throw new Error('The list of packs could not be read.');
    read = now();
  };
  return async (id) => {
    if (!ids || now() - read > KEEP) await (reading ??= refresh().finally(() => { reading = undefined; }));
    return ids!.has(id);
  };
}
