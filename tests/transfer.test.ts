import { gzipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { decodePack, encodePack } from '../src/packs/pack';
import { makeTestPack } from '../src/packs/testPack';
import { fromBase45, toBase45 } from '../src/share/base45';
import { makeFrames, playlist, Receiver } from '../src/share/transfer';

const bytes = (n: number, k = 7) => Uint8Array.from({ length: n }, (_, i) => (i * i * k + i) & 255);
const feed = (r: Receiver, frames: string[]) => frames.map((f) => r.add(f));

describe('base45', () => {
  it('matches the RFC 9285 examples', () => {
    expect(toBase45(strToU8('AB'))).toBe('BB8');
    expect(toBase45(strToU8('Hello!!'))).toBe('%69 VD92EX0');
  });
  it('round trips every byte and odd lengths', () => {
    for (const n of [1, 2, 3, 255, 256]) expect(fromBase45(toBase45(bytes(n)))).toEqual(bytes(n));
  });
  it('rejects junk', () => { for (const s of ['a', 'abc', ':::', 'https://x.com']) expect(fromBase45(s)).toBeNull(); });
});

describe('transfer', () => {
  it('rebuilds a file from shuffled, repeated frames', async () => {
    const f = bytes(1001), o = await makeFrames(f, 400), r = new Receiver();
    feed(r, [...o.chunks].reverse()); expect(r.complete).toBe(false); // no header yet
    expect(feed(r, [o.chunks[0]!, o.header, o.header])).toEqual(['duplicate', 'new', 'duplicate']);
    expect(await r.file()).toEqual(f);
  });
  it('is not complete while a chunk is missing', async () => {
    const o = await makeFrames(bytes(1001), 400), r = new Receiver();
    feed(r, [o.header, ...o.chunks.slice(1)]);
    expect(r.complete).toBe(false); await expect(r.file()).rejects.toThrow('not finished');
  });
  it('is not disturbed by a few stray codes from another phone', async () => {
    const a = await makeFrames(bytes(1001), 400, 1), b = await makeFrames(bytes(1001, 9), 400, 2), r = new Receiver();
    feed(r, [a.header, a.chunks[0]!]);
    expect(feed(r, [b.header, b.chunks[0]!, b.chunks[1]!])).toEqual(['ignored', 'ignored', 'ignored']);
    expect(feed(r, Array(50).fill(b.chunks[1]))).toEqual(Array(50).fill('ignored')); // one still code, read again and again
    expect(r.add(a.chunks[1]!)).toBe('new'); expect(r.received).toBe(2);
    expect(feed(r, [b.chunks[2]!, a.chunks[2]!])).toEqual(['ignored', 'new']); // the count starts again after each code of our own
    expect(await r.file()).toEqual(bytes(1001));
  });
  it('starts again by itself when a new transfer keeps arriving', async () => {
    const slow = await makeFrames(bytes(4000), 200), fast = await makeFrames(bytes(4000), 400), r = new Receiver();
    feed(r, [slow.header, ...slow.chunks.slice(0, 5)]); expect(r.received).toBe(5);
    expect(feed(r, fast.chunks.slice(0, 4))).toEqual(['ignored', 'ignored', 'ignored', 'restarted']);
    expect([r.received, r.total]).toEqual([4, 10]); // the four codes that showed it was new also count
    feed(r, [fast.header, ...fast.chunks]); expect(await r.file()).toEqual(bytes(4000));
  });
  it('starts again for a tiny pack too, which has fewer than four codes', async () => {
    const a = await makeFrames(bytes(4000), 400), tiny = await makeFrames(bytes(90), 400), r = new Receiver();
    feed(r, [a.header, a.chunks[0]!]);
    expect(feed(r, [tiny.chunks[0]!, tiny.chunks[0]!, tiny.header])).toEqual(['ignored', 'ignored', 'restarted']);
    expect(await r.file()).toEqual(bytes(90));
  });
  it('goes on from where it was when the first transfer comes back', async () => {
    const a = await makeFrames(bytes(4000), 400), b = await makeFrames(bytes(4000, 9), 400), r = new Receiver();
    feed(r, [a.header, ...a.chunks.slice(0, 7)]); feed(r, b.chunks.slice(0, 5)); expect(r.received).toBe(5);
    feed(r, a.chunks.slice(4, 8)); expect(r.received).toBe(8);
  });
  it('carries on if the sender leaves and comes back, because the same file and speed give the same codes', async () => {
    const first = await makeFrames(bytes(1001), 400), again = await makeFrames(bytes(1001), 400), r = new Receiver();
    feed(r, [first.header, first.chunks[0]!, first.chunks[1]!]);
    expect(feed(r, again.chunks)).toEqual(['duplicate', 'duplicate', 'new']);
    expect(await r.file()).toEqual(bytes(1001));
  });
  it('refuses a damaged file', async () => {
    const a = await makeFrames(bytes(1001), 400, 1), b = await makeFrames(bytes(1001, 9), 400, 1), r = new Receiver();
    feed(r, [a.header, b.chunks[0]!, a.chunks[1]!, a.chunks[2]!]);
    await expect(r.file()).rejects.toThrow('damaged');
  });
  it('ignores ordinary QR codes and refuses oversized files', async () => {
    expect(feed(new Receiver(), ['https://example.com', 'HELLO', ''])).toEqual(['ignored', 'ignored', 'ignored']);
    await expect(makeFrames(new Uint8Array(200_001), 400)).rejects.toThrow('too big');
  });
  it('refuses a transfer that says it is too big or has too many pieces', async () => {
    // Someone else's phone can claim anything, so these are made by hand. index 0xFFFF is the header.
    const claim = (size: number, total: number, index = 0xffff) => {
      const f = new Uint8Array(46), v = new DataView(f.buffer);
      f[0] = 0x53; f[1] = 1; v.setUint32(2, 9); v.setUint16(6, index); v.setUint16(8, total); v.setUint32(10, size);
      return toBase45(f);
    };
    const add = (frame: string) => new Receiver().add(frame);
    expect([add(claim(200_000, 500)), add(claim(200_001, 500)), add(claim(0, 500))]).toEqual(['new', 'ignored', 'ignored']);
    expect([add(claim(9, 4000, 1)), add(claim(9, 4001, 1)), add(claim(9, 0, 1))]).toEqual(['new', 'ignored', 'ignored']);
    expect(add(claim(9, 5, 5))).toBe('ignored'); // piece 6 of 5
    await expect(makeFrames(new Uint8Array(4001), 1)).rejects.toThrow('Too many');
    await expect(makeFrames(new Uint8Array(0), 400)).rejects.toThrow();
  });
  it('arrives when a third of frames are missed', async () => {
    const f = encodePack(makeTestPack()), o = await makeFrames(f, 400), r = new Receiver();
    let s = 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    let n = 0;
    for (const x of playlist(o, rnd)) { if (rnd() > 1 / 3) r.add(x); if (r.complete || ++n > 1000) break; }
    expect(await r.file()).toEqual(f); expect(n).toBeLessThan(300);
  });
});

describe('packs', () => {
  it('test pack is about 10 KB and round trips', () => {
    const b = encodePack(makeTestPack());
    expect(b.length).toBeGreaterThan(9_500); expect(b.length).toBeLessThan(11_000);
    expect(decodePack(b)).toEqual(makeTestPack());
  });
  it('rejects junk, cut-short and wrong-shape files', () => {
    const good = encodePack(makeTestPack());
    for (const b of [bytes(50), good.slice(0, 5000), gzipSync(strToU8('{"a":1}'))])
      expect(() => decodePack(b)).toThrow('not a valid study pack');
  });
});
