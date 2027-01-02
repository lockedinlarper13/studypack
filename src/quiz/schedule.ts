// When a missed question comes back on a later day: after 1 day, then 3, then 7. Then it is finished.
// These are calendar days, not 24 hours. A night's sleep is what matters, and a student who studied at 8 in the
// evening may study at 7 the next morning. Counting hours would tell them there is nothing to do.
const HOUR = 3_600_000, DAY = 24 * HOUR; // milliseconds
const WAITS = [1, 3, 7] as const; // days
const NEW_DAY = 4; // the hour a new day starts, so studying past midnight still belongs to the day before
export const LEAST = 6 * HOUR; // for someone who misses a question just before the new day starts

export interface Missed { stage: 0 | 1 | 2; due: number } // due is a time, as from Date.now()

function comeBack(stage: Missed['stage'], now: number): Missed {
  const d = new Date(now), today = d.getDate() - (d.getHours() < NEW_DAY ? 1 : 0);
  const due = new Date(d.getFullYear(), d.getMonth(), today + WAITS[stage], NEW_DAY).getTime();
  return { stage, due: Math.max(due, now + LEAST) };
}

// Further away than its wait can be, so the phone's clock was wrong. The extra day is for a clock that was only put
// right by some hours.
const isImpossible = (m: Missed, now: number) => m.due > now + (WAITS[m.stage] + 1) * DAY;

// After a wrong clock, ask now, not in a year.
export function isDue(m: Missed, now: number): boolean {
  return m.due <= now || isImpossible(m, now);
}

// Null means there is nothing to bring back.
export function afterAnswer(prev: Missed | null, right: boolean, now: number): Missed | null {
  if (!right) return comeBack(0, now);
  if (!prev || !isDue(prev, now)) return prev; // right too early does not show it was remembered
  if (isImpossible(prev, now)) return comeBack(prev.stage, now); // nobody knows how long they waited, so wait again
  if (prev.stage === 2) return null;
  return comeBack(prev.stage === 0 ? 1 : 2, now);
}
