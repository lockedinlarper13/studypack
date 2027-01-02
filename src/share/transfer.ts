// Splits a file into small frames (one QR code each) and puts them back together.
//
// Frame: marker 'S' | version | transfer id (4) | index (2) | total (2) | data
// Index 0xFFFF is the header frame: file size (4) + SHA-256 (32).
import { fromBase45, toBase45 } from './base45.ts';
import { Problem } from '../text/words.ts';

export const MAX_FILE_BYTES = 200_000;
const MARK = 0x53, VERSION = 1, HEAD = 10, HEADER_INDEX = 0xffff;
const MAX_CHUNKS = 4000, HEADER_EVERY = 8;

export async function sha256(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource));
}

export interface Outgoing { header: string; chunks: string[] }

// The id comes from the file and the chunk size. So if the sender leaves and comes back, the codes are the
// same as before, and the other phone carries on where it was.
export async function makeFrames(file: Uint8Array, chunkSize: number, givenId?: number): Promise<Outgoing> {
  if (!file.length || file.length > MAX_FILE_BYTES) throw new Problem('error.tooBigForCamera');
  const total = Math.ceil(file.length / chunkSize);
  if (total > MAX_CHUNKS) throw new Error('Too many chunks.');
  const hash = await sha256(file), id = givenId ?? (new DataView(hash.buffer).getUint32(0) ^ chunkSize) >>> 0;
  const frame = (index: number, data: Uint8Array) => {
    const f = new Uint8Array(HEAD + data.length), v = new DataView(f.buffer);
    f[0] = MARK; f[1] = VERSION;
    v.setUint32(2, id); v.setUint16(6, index); v.setUint16(8, total);
    f.set(data, HEAD);
    return toBase45(f);
  };
  const h = new Uint8Array(36);
  new DataView(h.buffer).setUint32(0, file.length);
  h.set(hash, 4);
  return {
    header: frame(HEADER_INDEX, h),
    chunks: Array.from({ length: total }, (_, i) => frame(i, file.subarray(i * chunkSize, (i + 1) * chunkSize))),
  };
}

// Endless frames. Each loop is reshuffled: with a fixed order, a camera running
// in step with the screen could miss the same chunk every time round.
export function* playlist(o: Outgoing, random: () => number = Math.random): Generator<string, never> {
  let n = 0;
  for (;;) {
    const order = o.chunks.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (const i of order) {
      if (n++ % HEADER_EVERY === 0) yield o.header;
      yield o.chunks[i]!;
    }
  }
}

export type AddResult = 'new' | 'duplicate' | 'ignored' | 'restarted';

// One transfer, as far as it has arrived.
interface Incoming { key: string; total: number; size: number; hash: Uint8Array | null; chunks: Map<number, Uint8Array> }

// After this many different codes in a row from another transfer, the sender must have started a new one.
// Fewer than that could be a code from someone else's phone, passing in front of the camera.
const SURE = 4;

export class Receiver {
  private now: Incoming | null = null;
  private other: Incoming | null = null; // kept, so nothing is lost whichever of the two turns out to be right
  private inARow = 0;
  private last = '';

  get total() { return this.now?.total ?? 0; }
  get received() { return this.now?.chunks.size ?? 0; }
  get complete() { return !!this.now?.hash && this.now.chunks.size === this.now.total; }

  // 'restarted' means the sender began a different transfer, and this now follows that one.
  add(text: string): AddResult {
    const f = fromBase45(text);
    if (!f || f.length <= HEAD || f[0] !== MARK || f[1] !== VERSION) return 'ignored';
    const v = new DataView(f.buffer), index = v.getUint16(6), total = v.getUint16(8), data = f.slice(HEAD);
    if (total < 1 || total > MAX_CHUNKS) return 'ignored';
    const isHeader = index === HEADER_INDEX, size = isHeader && data.length === 36 ? new DataView(data.buffer).getUint32(0) : 0;
    if (isHeader ? size < 1 || size > MAX_FILE_BYTES : index >= total) return 'ignored';

    const put = (to: Incoming): AddResult => {
      if (isHeader ? to.hash : to.chunks.has(index)) return 'duplicate';
      if (isHeader) { to.size = size; to.hash = data.slice(4); } else to.chunks.set(index, data);
      return 'new';
    };
    const key = `${v.getUint32(2)}/${total}`, empty = (): Incoming => ({ key, total, size: 0, hash: null, chunks: new Map() });
    this.now ??= empty();
    if (this.now.key === key) { this.inARow = 0; return put(this.now); }

    if (this.other?.key !== key) { this.other = empty(); this.inARow = 0; this.last = ''; }
    put(this.other);
    if (text !== this.last) this.inARow++;
    this.last = text;
    if (this.inARow < Math.min(SURE, total + 1)) return 'ignored'; // a tiny pack has only its pieces and a header
    [this.now, this.other] = [this.other, this.now];
    this.inARow = 0;
    return 'restarted';
  }

  // Throws if what arrived is not exactly what was sent.
  async file(): Promise<Uint8Array> {
    if (!this.now || !this.complete) throw new Problem('error.notFinished');
    const { total, chunks, size, hash } = this.now, parts = Array.from({ length: total }, (_, i) => chunks.get(i)!);
    if (parts.reduce((n, p) => n + p.length, 0) !== size) throw new Problem('error.damaged');
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    const got = await sha256(out);
    if (got.some((b, i) => b !== hash![i])) throw new Problem('error.damaged');
    return out;
  }
}
