import { useRef, useState, type PointerEvent } from 'react';
import type { PackSummary } from '../engine';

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
  onRead: (pack: PackSummary) => void;
  onSend: (pack: PackSummary) => void;
  onDelete: (id: string) => Promise<void>;
  onError: (e: Error) => void;
};

export function SavedPacks({ packs, onRead, onSend, onDelete, onError }: Props) {
  const [prefs, setPrefs] = useState(readPreferences);
  const [warning, setWarning] = useState('');
  const [editing, setEditing] = useState<PackSummary>();
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; card: HTMLElement } | undefined>(undefined);
  const byId = new Map(packs.map(pack => [pack.id, pack]));
  const favorites = prefs.favorites.filter(id => byId.has(id));
  const regular = packs.filter(pack => !favorites.includes(pack.id));

  function save(next: Preferences) {
    setPrefs(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setWarning('');
    } catch {
      setWarning('This browser couldn’t save your favorites and nicknames. Changes will last until you leave this page.');
    }
  }

  function move(e: PointerEvent) {
    const active = drag.current;
    if (!active) return;
    const { card, x, y } = active;
    card.style.transform = `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
    const edge = Math.min(60, innerHeight / 8);
    if (e.clientY < edge || e.clientY > innerHeight - edge)
      window.scrollBy(0, e.clientY < edge ? -18 : 18);
  }

  function finish(e: PointerEvent, drop: boolean) {
    const active = drag.current;
    if (!active) return;
    drag.current = undefined;
    active.card.style.removeProperty('transform');
    active.card.classList.remove('dragging');
    if (!drop) return;
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-favorite]');
    const index = favorites.indexOf(target?.dataset.favorite ?? '');
    if (index < 0 || active.id === favorites[index]) return;
    const order = favorites.filter(id => id !== active.id);
    order.splice(index, 0, active.id);
    save({ ...prefs, favorites: order });
  }

  function card(p: PackSummary) {
    const starred = favorites.includes(p.id);
    const nickname = Object.prototype.hasOwnProperty.call(prefs.names, p.id) ? prefs.names[p.id] : undefined;
    const title = nickname || p.title;
    return <li key={p.id} data-favorite={starred ? p.id : undefined}>
      <div className="pack-tools">
        {starred && favorites.length > 1 && <span className="grip" title="Drag to reorder favorites"
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            const card = e.currentTarget.closest('li')!;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: p.id, x: e.clientX, y: e.clientY, card };
            card.classList.add('dragging');
          }} onPointerMove={move} onPointerUp={e => finish(e, true)}
          onLostPointerCapture={e => finish(e, false)}>⠿</span>}
        <button className="rename" aria-label={`Rename ${title}`} onClick={() => {
          setEditing(p);
          dialog.current?.showModal();
        }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" />
          </svg>
        </button>
        <button className="star" aria-label={`Favorite ${title}`} aria-pressed={starred}
          onClick={() => save({...prefs, favorites: starred ? favorites.filter(id => id !== p.id) : [...favorites, p.id]})}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" fill={starred ? '#ffca42' : 'none'}>
            <path d="M12 2l3 6.4 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3L7 14.4l-5-5 7-1z" />
          </svg>
        </button>
      </div>
      <button className="open" aria-label={`Open ${title}`} onClick={() => onRead(p)}>
        <strong dir="auto" lang={p.language}>
          {nickname ? <span className="pack-title">
            <span>{nickname}</span>
            <span dir="auto">{p.title}</span>
          </span> : p.title}
        </strong>
        <small>{p.subject} · {p.level} · {p.questions} questions · {(p.size/1024).toFixed(1)} KB</small>
        {p.sameIdAsAnother && <small>Edition {p.edition} · Saved {new Date(p.savedAt).toLocaleString()}</small>}
      </button>
      <button onClick={() => onSend(p)}>Pass on</button>
      <button className="delete" aria-label={`Delete ${title}`} onClick={async () => {
        if (!confirm(`Delete “${title}” and its list of missed questions from this device?`)) return;
        try {
          await onDelete(p.id);
          const names = { ...prefs.names };
          delete names[p.id];
          save({ names, favorites: favorites.filter(id => id !== p.id) });
        } catch (e) { onError(e as Error); }
      }}>Delete</button>
    </li>;
  }

  return <>
    {warning && <p role="alert" className="warn">{warning}</p>}
    {!!favorites.length && <>
      <h3>Favorites</h3>
      <ul>{favorites.map(id => card(byId.get(id)!))}</ul>
      {!!regular.length && <h3>Other packs</h3>}
    </>}
    {!!regular.length && <ul>{regular.map(card)}</ul>}
    <dialog ref={dialog} aria-labelledby="rename-heading" onClose={() => setEditing(undefined)}>
      {editing && <form method="dialog" onSubmit={e => {
        const name = String(new FormData(e.currentTarget).get('nickname')).trim();
        const names = { ...prefs.names, [editing.id]: name };
        if (!name || name === editing.title) delete names[editing.id];
        save({ ...prefs, names });
      }}>
        <h2 id="rename-heading">Rename pack</h2>
        <p>Original title · <bdi>{editing.title}</bdi></p>
        <label>Nickname on this device<input autoFocus name="nickname" maxLength={120}
          defaultValue={Object.prototype.hasOwnProperty.call(prefs.names, editing.id) ? prefs.names[editing.id] : ''} /></label>
        <p>Leave blank to use the original title.</p>
        <button className="main">Save</button>
        <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
      </form>}
    </dialog>
  </>;
}
