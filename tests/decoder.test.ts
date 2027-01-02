import { createRequire } from 'node:module';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { makeFrames } from '../src/share/transfer.ts';

// The real QR reader worker, with stand-ins for the phone's built-in reader.
const QR = createRequire(import.meta.url)('qrcode') as { create(data: object[], options: object): { modules: { size: number; get(row: number, column: number): number } } };
type Frame = { data: Uint8ClampedArray; width: number; height: number };
type Reply = { text: string | null; reader: string };
let codes: string[] = [], frames: Frame[] = [], replies: Reply[] = [];
const blank: Frame = { data: new Uint8ClampedArray(200 * 200 * 4).fill(255), width: 200, height: 200 };

const draw = (text: string, scale = 4): Frame => {
  const { modules } = QR.create([{ data: text, mode: 'alphanumeric' }], { errorCorrectionLevel: 'L' }), width = (modules.size + 8) * scale, data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const row = Math.floor(y / scale) - 4, column = Math.floor(x / scale) - 4;
    if (row >= 0 && column >= 0 && row < modules.size && column < modules.size && modules.get(row, column)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return { data, width, height: width };
};
const textIn = (frame: Frame) => codes[frames.indexOf(frame)];

async function worker(detect?: (frame: Frame) => string | undefined) {
  const looked = vi.fn(async (frame: Frame) => { const rawValue = detect!(frame); return rawValue ? [{ rawValue }] : []; });
  const self = { postMessage: (m: Reply) => replies.push(m) } as { postMessage: (m: Reply) => void; onmessage?: (e: { data: Frame }) => Promise<void>; BarcodeDetector?: unknown };
  if (detect) self.BarcodeDetector = class { static getSupportedFormats = async () => ['qr_code']; detect = looked; };
  vi.stubGlobal('self', self); vi.resetModules(); await import('../src/share/decoder.worker.ts');
  return async (frame: Frame) => { await self.onmessage!({ data: frame }); return replies.at(-1)!; };
}

beforeAll(async () => { codes = (await makeFrames(Uint8Array.from({ length: 1500 }, (_, i) => (i * i * 7 + i) & 255), 400)).chunks.slice(0, 3); frames = codes.map((c) => draw(c)); });
beforeEach(() => { replies = []; });

it('reads with jsQR where the phone has no reader of its own', async () => {
  const read = await worker();
  for (const [i, frame] of frames.entries()) expect(await read(frame)).toEqual({ text: codes[i], reader: 'jsQR' });
});

// Android lists the reader even while the part of Google Play that does the reading is not on the phone. Then it finds nothing, with no error.
it('reads with jsQR while the built-in reader finds nothing', async () => {
  const read = await worker(() => undefined);
  for (const [i, frame] of frames.entries()) expect(await read(frame)).toEqual({ text: codes[i], reader: 'jsQR' });
});

it('uses the built-in reader alone once it has read a code', async () => {
  const read = await worker(textIn);
  expect(await read(frames[0]!)).toEqual({ text: codes[0], reader: 'built-in' });
  expect(await read(blank)).toEqual({ text: null, reader: 'built-in' });
});

it('changes to the built-in reader when that starts to work', async () => {
  let there = false; const read = await worker((frame) => there ? textIn(frame) : undefined);
  expect((await read(frames[0]!)).reader).toBe('jsQR'); there = true;
  expect(await read(frames[1]!)).toEqual({ text: codes[1], reader: 'built-in' });
});

it('reads with jsQR after the built-in reader breaks', async () => {
  const read = await worker(() => { throw new Error('broken'); });
  expect(await read(frames[0]!)).toEqual({ text: codes[0], reader: 'jsQR' });
});
