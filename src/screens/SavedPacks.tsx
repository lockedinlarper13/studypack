import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { openPack, TEST_PACK, type PackSummary } from '../engine';
import { formatDate, formatSize, useText } from '../text';
import { arrowStep, direction } from './show';

type Preferences = { favorites: string[]; names: Record<string, string> };
const storageKey = 'studypack.device.preferences.v1';
const empty: Preferences = { favorites: [], names: {} };

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (!Array.isArray(saved?.favorites) || !saved.names || typeof saved.names !== 'object') return empty;
    return {
      favorites: [...new Set<string>(saved.favorites.filter((id: unknown) => typeof id === 'string'))],
      names: Object.fromEntries(Object.entries(saved.names).filter((entry): entry is [string, string] => typeof entry[1] === 'string')),
    };
  } catch { return empty; }
}

type Props = {
  packs: PackSummary[];
  fresh: string; // the id of a pack that just arrived
  onRead: (pack: PackSummary, quiz?: 'all' | 'due') => void;
  onSend: (pack: PackSummary) => void;
  onDelete: (id: string) => Promise<void>;
  onError: (e: Error) => void;
};

export function SavedPacks({ packs, fresh, onRead, onSend, onDelete, onError }: Props) {
  const t = useText();
  const [prefs, setPrefs] = useState(readPreferences);
  const [unsaved, setUnsaved] = useState(false);
  const [said, setSaid] = useState(''); // where a moved favorite is now, for screen readers
  const [editing, setEditing] = useState<PackSummary>();
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; card: HTMLElement; moved: boolean } | undefined>(undefined);
  const dragged = useRef(false); // the last press was a drag, so the click that follows it is not a tap
  const focusNext = useRef('');
  const byId = new Map(packs.map(pack => [pack.id, pack]));
  const favorites = prefs.favorites.filter(id => byId.has(id));
  const unknown = prefs.favorites.filter(id => !byId.has(id)); // saved in another window, so this one has not seen them yet
  const regular = packs.filter(pack => !favorites.includes(pack.id));

  // A starred or moved card is drawn again somewhere else, so the button that was used would lose the focus.
  useEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus(); // this also scrolls to where the card went
    focusNext.current = '';
  });
  // Another window of the app can change these too.
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (e.key === storageKey) setPrefs(readPreferences()); };
    addEventListener('storage', changed);
    return () => removeEventListener('storage', changed);
  }, []);

  function save(next: Preferences) {
    setPrefs(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }

  // The starter pack changes with the language until it is opened. A favorite or a nickname makes it theirs, like opening it.
  const keep = (id: string) => void openPack(id).catch(() => {});

  function place(id: string, to: number) {
    const order = favorites.filter(other => other !== id);
    order.splice(to, 0, id);
    save({ ...prefs, favorites: [...order, ...unknown] });
    setSaid(t('saved.place', { n: to + 1, total: order.length }));
  }

  // Everything dragging does, without dragging: the arrow keys, or a tap to go one place earlier.
  function step(id: string, by: number) {
    const count = favorites.length, from = favorites.indexOf(id);
    focusNext.current = `grip-${id}`;
    place(id, (from + by + count) % count);
  }

  function arrow(e: KeyboardEvent, id: string) {
    const by = arrowStep(e.key), to = favorites.indexOf(id) + by;
    if (!by) return;
    e.preventDefault();
    if (to >= 0 && to < favorites.length) step(id, by);
  }

  function move(e: PointerEvent) {
    const active = drag.current;
    if (!active) return;
    const { card, x, y } = active;
    if (Math.hypot(e.clientX - x, e.clientY - y + scrollY) > 6) active.moved = true;
    if (!active.moved) return;
    const edge = Math.min(60, innerHeight / 8);
    if (e.clientY < edge || e.clientY > innerHeight - edge)
      window.scrollBy(0, e.clientY < edge ? -18 : 18);
    card.style.transform = `translate(${e.clientX - x}px, ${e.clientY + scrollY - y}px)`; // stays under the finger while the page scrolls
  }

  function finish(e: PointerEvent, drop: boolean) {
    const active = drag.current;
    if (!active) return;
    drag.current = undefined;
    active.card.style.removeProperty('transform');
    active.card.classList.remove('dragging');
    dragged.current = active.moved;
    if (!drop || !active.moved) return;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-favorite]');
    const index = favorites.indexOf(target?.dataset.favorite ?? '');
    if (index < 0 || active.id === favorites[index]) return;
    place(active.id, index);
  }

  function card(p: PackSummary) {
    const starred = favorites.includes(p.id);
    const nickname = Object.prototype.hasOwnProperty.call(prefs.names, p.id) ? prefs.names[p.id] : undefined;
    const title = nickname || p.title;
    return <li key={p.id} data-favorite={starred ? p.id : undefined}>
      <div className="pack-tools">
        {starred && favorites.length > 1 && <button className="grip" id={`grip-${p.id}`} title={t('saved.moveHint')}
          aria-label={t(favorites[0] === p.id ? 'saved.toEnd' : 'saved.earlier', { title })}
          onKeyDown={e => arrow(e, p.id)} onClick={e => { if (!e.detail || !dragged.current) step(p.id, -1); }}
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            const card = e.currentTarget.closest('li')!;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragged.current = false;
            drag.current = { id: p.id, x: e.clientX, y: e.clientY + scrollY, card, moved: false };
            card.classList.add('dragging');
          }} onPointerMove={move} onPointerUp={e => finish(e, true)}
          onLostPointerCapture={e => finish(e, false)}>⠿</button>}
        <button className="rename" aria-label={t('saved.rename', { title })} onClick={() => {
          setEditing(p);
          dialog.current?.showModal();
        }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" />
          </svg>
        </button>
        <button className="star" id={`star-${p.id}`} aria-label={t('saved.favorite', { title })} aria-pressed={starred}
          onClick={() => {
            focusNext.current = `star-${p.id}`;
            save({...prefs, favorites: starred ? prefs.favorites.filter(id => id !== p.id) : [...prefs.favorites, p.id]});
            if (!starred) keep(p.id);
          }}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" fill={starred ? '#ffca42' : 'none'}>
            <path d="M12 2l3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3L7 14.4l-5-5 7-1z" />
          </svg>
        </button>
      </div>
      <button className="open" aria-label={t('library.openOf', { title })} aria-describedby={`${nickname ? `title-${p.id} ` : ''}about-${p.id}`} onClick={() => onRead(p)}>
        <strong>
          {nickname ? <span className="pack-title">
            <span dir="auto">{nickname}</span>
            <span id={`title-${p.id}`} lang={p.language} dir={direction(p.language)}>{p.title}</span>
          </span> : <span lang={p.language} dir={direction(p.language)}>{p.title}</span>}
        </strong>
        <span id={`about-${p.id}`}>
          {p.id === fresh && <small className="here"><b><span aria-hidden="true">✓ </span>{t('saved.new')}</b></small>}
          <small>{p.id === TEST_PACK && `${t('home.testPack')} · `}<bdi>{p.subject}</bdi> · <bdi>{p.level}</bdi> · {t('saved.questions', { n: p.questions })} · {formatSize(p.size)}</small>
          {p.sameIdAsAnother && <small>{t('saved.edition', { n: p.edition, date: formatDate(p.savedAt) })}</small>}
          {p.olderVersion && <small>{t('saved.older')}</small>}
          {p.label && <small>{p.label}</small>}
        </span>
      </button>
      {p.due > 0 ? <button aria-label={t('saved.tryAgainOf', { n: p.due, title })} onClick={() => onRead(p, 'due')}>{t('saved.tryAgain', { n: p.due })}</button>
        : p.questions > 0 && <button aria-label={t('home.quizOf', { title })} onClick={() => onRead(p, 'all')}>{t('home.quiz')}</button>}
      <button aria-label={t('home.shareOf', { title })} onClick={() => onSend(p)}>
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7" />
        </svg>{t('home.share')}</button>
      <button className="delete" aria-label={t('saved.deleteOf', { title })} onClick={async () => {
        if (!confirm(t('saved.deleteAsk', { title }))) return;
        try {
          await onDelete(p.id);
          const names = { ...prefs.names };
          delete names[p.id];
          save({ names, favorites: prefs.favorites.filter(id => id !== p.id) });
        } catch (e) { onError(e as Error); }
      }}>{t('saved.delete')}</button>
    </li>;
  }

  return <>
    {unsaved && <p role="alert" className="warn">{t('saved.unsaved')}</p>}
    <p className="said" role="status">{said}</p>
    {!!favorites.length && <>
      <h3>{t('saved.favorites')}</h3>
      <ul>{favorites.map(id => card(byId.get(id)!))}</ul>
      {!!regular.length && <h3>{t('saved.others')}</h3>}
    </>}
    {!!regular.length && <ul>{regular.map(card)}</ul>}
    <dialog ref={dialog} aria-labelledby="rename-heading" onClose={() => setEditing(undefined)}>
      {editing && <form method="dialog" onSubmit={e => {
        const name = String(new FormData(e.currentTarget).get('nickname')).trim().replace(/^[^\p{L}\p{N}\p{P}\p{S}]+$/u, ''); // nothing to see is no name
        const names = { ...prefs.names, [editing.id]: name };
        if (!name || name === editing.title) delete names[editing.id];
        save({ ...prefs, names });
        if (names[editing.id]) keep(editing.id);
      }}>
        <h2 id="rename-heading">{t('saved.renameTitle')}</h2>
        <p>{t('saved.original')} · <bdi lang={editing.language}>{editing.title}</bdi></p>
        <label>{t('saved.nickname')}<input autoFocus name="nickname" dir="auto" maxLength={120}
          defaultValue={Object.prototype.hasOwnProperty.call(prefs.names, editing.id) ? prefs.names[editing.id] : ''} /></label>
        <p>{t('saved.blank')}</p>
        <button className="main">{t('saved.save')}</button>
        <button type="button" onClick={() => dialog.current?.close()}>{t('saved.cancel')}</button>
      </form>}
    </dialog>
  </>;
}
