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
  it('ignores a second sender', async () => {
    const a = await makeFrames(bytes(1001), 400, 1), b = await makeFrames(bytes(1001, 9), 400, 2), r = new Receiver();
    r.add(a.header); expect(feed(r, [b.header, ...b.chunks])).toEqual(Array(4).fill('ignored'));
    feed(r, a.chunks); expect(await r.file()).toEqual(bytes(1001));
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
  it('rejects junk, cut-short, wrong-shape and zip-bomb files', () => {
    const good = encodePack(makeTestPack());
    for (const b of [bytes(50), good.slice(0, 5000), gzipSync(strToU8('{"a":1}')), gzipSync(new Uint8Array(20_000_000))])
      expect(() => decodePack(b)).toThrow('not a valid study pack');
  });
});
