import { useEffect, useRef, useState } from 'react';
import { Receiver, savePack, type StoredPack } from '../engine';
import { direction, phoneTestRow, useHere } from './show';
import { formatSize, messageFor, useText } from '../text';

const SIDE = 640; // pixels handed to the QR reader
const TEST_PACK = 'transfer-test-10kb'; // for our own tests with real phones: docs/laptop-iphone-test.md

interface Done { pack: StoredPack; seconds: number; reader: string }

export function Receive({ onSaved, onOpen }: { onSaved: (here: boolean, id: string) => void; onOpen: (id: string) => void }) {
  const t = useText(), here = useHere();
  const video = useRef<HTMLVideoElement>(null), picker = useRef<HTMLInputElement>(null);
  const [on, setOn] = useState(false);
  const [count, setCount] = useState({ got: 0, total: 0 });
  const [note, setNote] = useState<'look' | 'going' | 'again' | 'lost'>('look');
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!on) return;
    let live = true, timer = 0, lost = 0, first = 0, stream: MediaStream | undefined;
    const rx = new Receiver();
    const worker = new Worker(new URL('../share/decoder.worker.ts', import.meta.url), { type: 'module' });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const stop = () => { live = false; clearTimeout(timer); clearTimeout(lost); worker.terminate(); stream?.getTracks().forEach((t) => t.stop()); };
    const fail = (m: string) => { stop(); setError(m); setOn(false); };

    const grab = () => {
      const v = video.current;
      if (!live) return;
      if (!v || v.readyState < 2 || !v.videoWidth) { timer = window.setTimeout(grab, 50); return; }
      const s = Math.min(v.videoWidth, v.videoHeight);
      ctx.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, SIDE, SIDE);
      worker.postMessage(ctx.getImageData(0, 0, SIDE, SIDE));
    };
    worker.onerror = () => fail(t('receive.reader'));
    worker.onmessage = async (e: MessageEvent<{ text: string | null; reader: string }>) => {
      if (!live) return;
      const before = rx.received, result = e.data.text ? rx.add(e.data.text) : 'ignored';
      if (result !== 'ignored') {
        clearTimeout(lost);
        lost = window.setTimeout(() => setNote('lost'), 4000);
        setNote((now) => (now === 'again' ? now : 'going'));
      }
      if (result === 'restarted') { first = 0; if (before > 1) setNote('again'); }
      if (result === 'new' || result === 'restarted') {
        first ||= performance.now();
        setCount({ got: rx.received, total: rx.total });
        if (rx.complete) {
          const seconds = (performance.now() - first) / 1000;
          stop();
          try { setDone({ pack: await savePack(await rx.file(), 'camera'), seconds, reader: e.data.reader }); }
          catch (x) { setError(messageFor(x)); }
          setOn(false);
          return;
        }
      }
      timer = window.setTimeout(grab, 15);
    };

    if (!navigator.mediaDevices) { fail(t('receive.https')); return stop; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(async (s) => {
        stream = s;
        if (!live || !video.current) { s.getTracks().forEach((t) => t.stop()); return; }
        s.getVideoTracks()[0]?.addEventListener('ended', () => { if (live) fail(t('receive.cameraStopped')); }); // such as another app taking the camera
        video.current.srcObject = s;
        await video.current.play();
        grab();
      }).catch((e: Error) => { if (live) fail(t(e.name === 'NotAllowedError' ? 'receive.denied' : 'receive.noCamera')); });
    return stop;
  }, [on]);

  const start = () => { setDone(null); setError(''); setCount({ got: 0, total: 0 }); setNote('look'); setOn(true); };
  const openFile = async (f?: File) => {
    if (!f) return;
    setError('');
    if (f.size > 200_000) { setError(t('receive.tooBig')); return; }
    try {
      const { id } = await savePack(new Uint8Array(await f.arrayBuffer()), 'file'); onSaved(here.current, id);
    } catch (e) { setError(messageFor(e)); }
  };
  const seconds = done ? Math.round(done.seconds * 10) / 10 : 0;

  const [before, after] = t('receive.got', { title: '\n' }).split('\n'); // the title goes between them, in its own language and direction

  return <section>
    <h1>{t('home.receive')}</h1>
    {!on && !done && <p>{t('receive.how')}</p>}
    {on && <><div className="view"><video ref={video} muted playsInline /></div>
      <progress max={count.total || 1} value={count.got} aria-label={t('receive.piecesLabel')} />
      {count.total > 0 && <p><strong>{t('receive.pieces', { n: count.got, total: count.total })}</strong></p>}
      <p role="status">{t(`receive.${note}`)}</p></>}
    {done && <div className="ok" role="status"><strong>{before}<bdi lang={done.pack.language} dir={direction(done.pack.language)}>{done.pack.title}</bdi>{after}</strong>
      <p>{t('receive.whole', { size: formatSize(done.pack.bytes.length), seconds })}</p>
      {done.pack.label && <p>{done.pack.label}</p>}
      {done.pack.id === TEST_PACK && <code>{phoneTestRow(done.pack.bytes.length, seconds, done.reader)}</code>}</div>}
    {error && <p role="alert" className="bad">{error}</p>}
    {done && <button className="main" onClick={() => onOpen(done.pack.id)}>{t('receive.open')}</button>}
    <button className={done ? '' : 'main'} onClick={on ? () => setOn(false) : start}>{t(on ? 'receive.stop' : done ? 'receive.another' : 'receive.camera')}</button>
    {/* The browser writes on its own file button, in its own language, so that one is hidden and ours opens it. */}
    {!on && <div className="file"><p id="file-words">{t('receive.file')}</p>
      <button aria-describedby="file-words" onClick={() => picker.current?.click()}>{t('receive.choose')}</button>
      <input ref={picker} type="file" hidden aria-label={t('receive.file')} onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} /></div>}
  </section>;
}
