// Splits a file into small frames (one QR code each) and puts them back together.
//
// Frame: marker 'S' | version | transfer id (4) | index (2) | total (2) | data
// Index 0xFFFF is the header frame: file size (4) + SHA-256 (32).
import { fromBase45, toBase45 } from './base45';

export const MAX_FILE_BYTES = 200_000;
const MARK = 0x53, VERSION = 1, HEAD = 10, HEADER_INDEX = 0xffff;
const MAX_CHUNKS = 4000, HEADER_EVERY = 8;

export async function sha256(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', b as BufferSource));
}

export interface Outgoing { header: string; chunks: string[] }

export async function makeFrames(
  file: Uint8Array, chunkSize: number,
  id = crypto.getRandomValues(new Uint32Array(1))[0]!,
): Promise<Outgoing> {
  if (!file.length || file.length > MAX_FILE_BYTES) throw new Error('This pack is too big to send by camera.');
  const total = Math.ceil(file.length / chunkSize);
  if (total > MAX_CHUNKS) throw new Error('Too many chunks.');
  const frame = (index: number, data: Uint8Array) => {
    const f = new Uint8Array(HEAD + data.length), v = new DataView(f.buffer);
    f[0] = MARK; f[1] = VERSION;
    v.setUint32(2, id); v.setUint16(6, index); v.setUint16(8, total);
    f.set(data, HEAD);
    return toBase45(f);
  };
  const h = new Uint8Array(36);
  new DataView(h.buffer).setUint32(0, file.length);
  h.set(await sha256(file), 4);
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

export type AddResult = 'new' | 'duplicate' | 'ignored';

export class Receiver {
  private id: number | null = null;
  private size = 0;
  private hash: Uint8Array | null = null;
  private chunks = new Map<number, Uint8Array>();
  total = 0;

  get received() { return this.chunks.size; }
  get complete() { return this.hash !== null && this.total > 0 && this.chunks.size === this.total; }

  add(text: string): AddResult {
    const f = fromBase45(text);
    if (!f || f.length <= HEAD || f[0] !== MARK || f[1] !== VERSION) return 'ignored';
    const v = new DataView(f.buffer), id = v.getUint32(2), index = v.getUint16(6), total = v.getUint16(8);
    if (total < 1 || total > MAX_CHUNKS) return 'ignored';
    if (this.id !== null && (id !== this.id || total !== this.total)) return 'ignored';
    const data = f.slice(HEAD);
    if (index === HEADER_INDEX) {
      if (data.length !== 36) return 'ignored';
      const size = new DataView(data.buffer).getUint32(0);
      if (size < 1 || size > MAX_FILE_BYTES) return 'ignored';
      if (this.hash) return 'duplicate';
      this.size = size; this.hash = data.slice(4);
    } else {
      if (index >= total) return 'ignored';
      if (this.chunks.has(index)) return 'duplicate';
      this.chunks.set(index, data);
    }
    this.id = id; this.total = total;
    return 'new';
  }

  // Throws if what arrived is not exactly what was sent.
  async file(): Promise<Uint8Array> {
    if (!this.complete) throw new Error('The transfer is not finished.');
    const parts = Array.from({ length: this.total }, (_, i) => this.chunks.get(i)!);
    if (parts.reduce((n, p) => n + p.length, 0) !== this.size) throw new Error('The pack arrived damaged. Try again.');
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    const got = await sha256(out);
    if (got.some((b, i) => b !== this.hash![i])) throw new Error('The pack arrived damaged. Try again.');
    return out;
  }
}
