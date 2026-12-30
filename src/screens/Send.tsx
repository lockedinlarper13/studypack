import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { getPackFile, makeFrames, playlist, type Outgoing, type PackSummary } from '../engine';

const SPEEDS = {
  fast: { label: 'Normal', chunk: 400, fps: 8 },
  slow: { label: 'Slow, for older phones', chunk: 200, fps: 3 },
} as const;
type Speed = keyof typeof SPEEDS;

export function Send({ pack }: { pack: PackSummary }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fileData, setFileData] = useState<Awaited<ReturnType<typeof getPackFile>>>();
  const [speed, setSpeed] = useState<Speed>('fast');
  const [playing, setPlaying] = useState(false);
  const [out, setOut] = useState<Outgoing | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getPackFile(pack.id).then(data => live && setFileData(data), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [pack.id]);

  useEffect(() => {
    if (!fileData) return;
    let live = true;
    setOut(null);
    makeFrames(fileData.bytes, SPEEDS[speed].chunk).then((o) => live && setOut(o), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [fileData, speed]);

  useEffect(() => {
    if (!playing || !out) return;
    const frames = playlist(out);
    const draw = () => {
      if (!canvas.current) return;
      QRCode.toCanvas(canvas.current, [{ data: frames.next().value, mode: 'alphanumeric' }], { errorCorrectionLevel: 'L', margin: 4, width: 900 },
        (e) => { if (e) { setPlaying(false); setError('Could not draw the code.'); } });
      canvas.current.style.width = canvas.current.style.height = '';
    };
    draw();
    const timer = setInterval(draw, 1000 / SPEEDS[speed].fps);
    let lock: WakeLockSentinel | undefined, ended = false;
    navigator.wakeLock?.request('screen').then((l) => { if (ended) void l.release(); else lock = l; }).catch(() => {});
    return () => { clearInterval(timer); ended = true; void lock?.release(); };
  }, [playing, out, speed]);

  const shareFile = async () => {
    if (!fileData) return;
    const file = new File([fileData.bytes as BlobPart], fileData.fileName, { type: 'application/gzip' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: pack.title });
    } catch (e) { if ((e as Error).name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  return <section>
    <h1>Pass on “{pack.title}”</h1>
    {!playing && <p className="warn" role="note"><strong>The code flashes quickly.</strong> Don’t use it if flashing images affect you or anyone nearby. Send the file instead.</p>}
    <canvas ref={canvas} className="code" hidden={!playing} role="img" aria-label="Moving QR code for the other phone to scan" />
    {playing && <p>Hold the other phone so the whole code fits in its frame. Turn brightness up.</p>}
    <button className="main" disabled={!playing && !out} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Start showing the code'}</button>
    <fieldset><legend>Speed</legend>
      {(Object.keys(SPEEDS) as Speed[]).map((s) => <label key={s}><input type="radio" name="speed" checked={s === speed} onChange={() => setSpeed(s)} /> {SPEEDS[s].label}</label>)}
    </fieldset>
    <button disabled={!fileData} onClick={() => void shareFile()}>Send as a file</button>
    <p className="fine">{(pack.size / 1024).toFixed(1)} KB in {out?.chunks.length ?? '…'} pieces</p>
    {error && <p role="alert" className="bad">{error}</p>}
  </section>;
}
