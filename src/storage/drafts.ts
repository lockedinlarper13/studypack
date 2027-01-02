// Unfinished packs a student is making. They stay on this phone and are never shared.
import { packFromDraft, type PackDraft } from '../packs/make';
import { db, keepStorage, reading, removing, savePack, saving, type StoredPack } from './db';
import { Problem } from '../text/words';

export interface SavedDraft { id: string; savedAt: number; draft: PackDraft }
export interface DraftSummary { id: string; title: string; language?: string; savedAt: number } // the title may be empty, and is in the pack's language

// Ask for this once, before the first save. Saving twice at the same moment then keeps one draft.
export function newDraftId(): string {
  return `draft-${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// Saves whatever is there, finished or not.
export async function saveDraft(id: string, draft: PackDraft): Promise<void> {
  await saving(db.drafts.put({ id, savedAt: Date.now(), draft }));
  keepStorage();
}

// Newest first.
export async function listDrafts(): Promise<DraftSummary[]> {
  const rows = await reading(db.drafts.orderBy('savedAt').reverse().toArray());
  return rows.map(({ id, savedAt, draft }) => ({ id, title: draft.title, language: draft.language, savedAt }));
}

export async function openDraft(id: string): Promise<PackDraft> {
  const row = await reading(db.drafts.get(id));
  if (!row) throw new Problem('error.draftGone');
  return row.draft;
}

export function deleteDraft(id: string): Promise<void> {
  return removing(db.drafts.delete(id));
}

// Keeps the draft if anything was typed after the pack was made from it.
async function removeMade(id: string, made: PackDraft): Promise<void> {
  await db.transaction('rw', db.drafts, async () => {
    if (JSON.stringify((await db.drafts.get(id))?.draft) === JSON.stringify(made)) await db.drafts.delete(id);
  });
}

// With a draft id, the draft is saved first and deleted last, so nothing typed is lost if something needs fixing.
export async function makePack(draft: PackDraft, phoneLanguage: string, draftId?: string): Promise<StoredPack> {
  if (draftId) await saveDraft(draftId, draft);
  const pack = await savePack(await packFromDraft(draft, phoneLanguage)); // not received from anyone, so the meter skips it
  if (draftId) await removeMade(draftId, draft).catch(() => {}); // the pack is saved, so a draft left behind does no harm
  return pack;
}
