import { useEffect, useRef, useState } from 'react';
import { Receiver } from '../share/transfer';
import { savePack, type StoredPack } from '../storage/db';

const SIDE = 640; // pixels handed to the QR reader

interface Done { pack: StoredPack; seconds: number; reader: string }

export function Receive({ onHome }: { onHome: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [count, setCount] = useState({ got: 0, total: 0 });
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!on) return;
    let live = true, timer = 0, first = 0, stream: MediaStream | undefined;
    const rx = new Receiver();
    const worker = new Worker(new URL('../share/decoder.worker.ts', import.meta.url), { type: 'module' });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const stop = () => { live = false; clearTimeout(timer); worker.terminate(); stream?.getTracks().forEach((t) => t.stop()); };
    const fail = (m: string) => { stop(); setError(m); setOn(false); };

    const grab = () => {
      const v = video.current;
      if (!live) return;
      if (!v || v.readyState < 2 || !v.videoWidth) { timer = window.setTimeout(grab, 50); return; }
      const s = Math.min(v.videoWidth, v.videoHeight);
      ctx.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, SIDE, SIDE);
      worker.postMessage(ctx.getImageData(0, 0, SIDE, SIDE));
    };
    worker.onerror = () => fail('The QR reader could not start.');
    worker.onmessage = async (e: MessageEvent<{ text: string | null; reader: string }>) => {
      if (!live) return;
      if (e.data.text && rx.add(e.data.text) === 'new') {
        first ||= performance.now();
        setCount({ got: rx.received, total: rx.total });
        if (rx.complete) {
          const seconds = (performance.now() - first) / 1000;
          stop();
          try { setDone({ pack: await savePack(await rx.file()), seconds, reader: e.data.reader }); }
          catch (x) { setError((x as Error).message); }
          setOn(false);
          return;
        }
      }
      timer = window.setTimeout(grab, 15);
    };

    if (!navigator.mediaDevices) { fail('The camera needs a secure (https) address.'); return stop; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(async (s) => {
        stream = s;
        if (!live || !video.current) { s.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = s;
        await video.current.play();
        grab();
      }).catch((e: Error) => { if (live) fail(e.name === 'NotAllowedError' ? 'Camera access is off. Allow it in your browser settings, then try again.' : 'Could not open the camera.'); });
    return stop;
  }, [on]);

  const start = () => { setDone(null); setError(''); setCount({ got: 0, total: 0 }); setOn(true); };
  const openFile = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      if (f.size > 200_000) throw new Error('That file is too big to be a study pack.');
      await savePack(new Uint8Array(await f.arrayBuffer())); onHome();
    } catch (e) { setError((e as Error).message); }
  };
  const row = done && `${new Date().toISOString().slice(0, 10)},SENDER,RECEIVER,${done.pack.bytes.length},${done.seconds.toFixed(1)},yes,${done.reader},LIGHTING`;

  return <section>
    <h1>Receive a pack</h1>
    {on && <><div className="view"><video ref={video} muted playsInline /></div>
      <progress max={count.total || 1} value={count.got} aria-label="Pieces received" />
      <p role="status">{count.total ? `${count.got} of ${count.total} pieces` : 'Point the camera at the moving code'}</p></>}
    {done && row && <div className="ok" role="status"><strong>Got “{done.pack.title}”</strong>
      <p>{(done.pack.bytes.length / 1024).toFixed(1)} KB in {done.seconds.toFixed(1)} seconds. Checked and saved.</p>
      <p className="fine">Row for docs/transfer-tests.csv:</p><code>{row}</code></div>}
    {error && <p role="alert" className="bad">{error}</p>}
    <button className="main" onClick={on ? () => setOn(false) : start}>{on ? 'Stop' : done ? 'Receive another' : 'Open the camera'}</button>
    {!on && <label className="file">Or open a pack file <input type="file" onChange={(e) => void openFile(e.target.files?.[0])} /></label>}
  </section>;
}
