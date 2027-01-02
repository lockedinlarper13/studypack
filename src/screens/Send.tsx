import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { getPackFile, makeFrames, playlist, type Outgoing, type PackSummary } from '../engine';
import { direction } from './show';
import { formatSize, messageFor, useText } from '../text';

const SPEEDS = {
  fast: { label: 'send.normal', chunk: 400, fps: 8 },
  slow: { label: 'send.slow', chunk: 200, fps: 3 },
} as const;
type Speed = keyof typeof SPEEDS;

export function Send({ pack }: { pack: PackSummary }) {
  const t = useText();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fileData, setFileData] = useState<Awaited<ReturnType<typeof getPackFile>>>();
  const [speed, setSpeed] = useState<Speed>('fast');
  const [playing, setPlaying] = useState(false);
  const [out, setOut] = useState<Outgoing | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getPackFile(pack.id).then(data => live && setFileData(data), (e: Error) => live && setError(messageFor(e)));
    return () => { live = false; };
  }, [pack.id]);

  useEffect(() => {
    if (!fileData) return;
    let live = true;
    setOut(null);
    makeFrames(fileData.bytes, SPEEDS[speed].chunk).then((o) => live && setOut(o), (e: Error) => live && setError(messageFor(e)));
    return () => { live = false; };
  }, [fileData, speed]);

  useEffect(() => {
    if (!playing || !out) return;
    const frames = playlist(out);
    const draw = () => {
      if (!canvas.current) return;
      QRCode.toCanvas(canvas.current, [{ data: frames.next().value, mode: 'alphanumeric' }], { errorCorrectionLevel: 'L', margin: 4, width: 900 },
        (e) => { if (e) { setPlaying(false); setError(t('send.noDraw')); } });
      canvas.current.style.width = canvas.current.style.height = '';
    };
    draw();
    const timer = setInterval(draw, 1000 / SPEEDS[speed].fps);
    let lock: WakeLockSentinel | undefined, ended = false;
    // Keeps the screen on. The browser stops that when they look at another app, so ask again when they are back.
    const stayOn = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (ended) void l.release(); else lock = l; }).catch(() => {}); };
    stayOn(); document.addEventListener('visibilitychange', stayOn);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', stayOn); ended = true; void lock?.release(); };
  }, [playing, out, speed]);

  // The steps above the code disappear when it starts, so it can land partly outside the screen. Then nothing arrives.
  useEffect(() => { if (playing) canvas.current?.scrollIntoView({ block: 'center' }); }, [playing]);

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
    <h1>{t('send.heading')}</h1>
    <p><strong lang={pack.language} dir={direction(pack.language)}>{pack.title}</strong></p>
    {!playing && <ol className="steps">
      <li>{t('send.step1')}</li>
      <li>{t('send.step2')}</li>
      <li>{t('send.step3')}</li>
    </ol>}
    {!playing && <p className="warn" role="note"><strong>{t('send.flash')}</strong> {t('send.flashWhy')}</p>}
    {playing && <p>{t('send.hold')}</p>}
    {/* Pause comes straight after the code, so that it is on the screen with it. */}
    <canvas ref={canvas} className="code" hidden={!playing} role="img" aria-label={t('send.codeLabel')} />
    <button className="main" disabled={!playing && !out} onClick={() => setPlaying(!playing)}>{t(playing ? 'send.pause' : 'send.start')}</button>
    <fieldset><legend>{t('send.speed')}</legend>
      {(Object.keys(SPEEDS) as Speed[]).map((s) => <label key={s}><input type="radio" name="speed" checked={s === speed} onChange={() => setSpeed(s)} /> {t(SPEEDS[s].label)}</label>)}
    </fieldset>
    <button disabled={!fileData} onClick={() => void shareFile()}>{t('send.file')}</button>
    <p className="fine">{out ? t('send.pieces', { size: formatSize(pack.size), n: out.chunks.length }) : formatSize(pack.size)}</p>
    <p className="fine">{t('send.address', { address: location.origin + location.pathname })}</p>
    {error && <p role="alert" className="bad">{error}</p>}
  </section>;
}
