import jsQR from 'jsqr';

// Uses the phone's built-in QR reader where there is one that works, otherwise jsQR.
// Android lists the reader even while the part of Google Play that does the reading is not on the phone. Then it finds nothing,
// for ever and with no error. So until it has read one code, jsQR looks at the same picture too.
type Detector = { detect(i: ImageData): Promise<{ rawValue: string }[]> };
const Native = (self as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
let native: Detector | null = null, works = false;
const ready = (async () => {
  try { if (Native && (await Native.getSupportedFormats()).includes('qr_code')) native = new Native({ formats: ['qr_code'] }); } catch { /* jsQR */ }
})();

self.onmessage = async (e: MessageEvent<ImageData>) => {
  await ready;
  let text: string | null = null;
  if (native) {
    try { text = (await native.detect(e.data))[0]?.rawValue ?? null; if (text) works = true; } catch { native = null; works = false; }
  }
  if (!works) text = jsQR(e.data.data, e.data.width, e.data.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  self.postMessage({ text, reader: works ? 'built-in' : 'jsQR' });
};
