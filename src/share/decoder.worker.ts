import jsQR from 'jsqr';

// Uses the phone's built-in QR reader where there is one, otherwise jsQR.
type Detector = { detect(i: ImageData): Promise<{ rawValue: string }[]> };
const Native = (self as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
let native: Detector | null = null;
const ready = (async () => {
  try { if (Native && (await Native.getSupportedFormats()).includes('qr_code')) native = new Native({ formats: ['qr_code'] }); } catch { /* jsQR */ }
})();

self.onmessage = async (e: MessageEvent<ImageData>) => {
  await ready;
  let text: string | null = null;
  if (native) {
    try { text = (await native.detect(e.data))[0]?.rawValue ?? null; } catch { native = null; }
  }
  if (!native) text = jsQR(e.data.data, e.data.width, e.data.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  self.postMessage({ text, reader: native ? 'built-in' : 'jsQR' });
};
