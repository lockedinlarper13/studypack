// When a missed question comes back on a later day: after 1 day, then 3, then 7. Then it is finished.
const DAY = 86_400_000; // milliseconds
const WAITS = [1 * DAY, 3 * DAY, 7 * DAY] as const;

export interface Missed { stage: 0 | 1 | 2; due: number } // due is a time, as from Date.now()

// No wait is over 7 days, so a later time means the phone's clock was wrong. Ask now, not in a year.
export function isDue(m: Missed, now: number): boolean {
  return m.due <= now || m.due > now + WAITS[2];
}

// Null means there is nothing to bring back.
export function afterAnswer(prev: Missed | null, right: boolean, now: number): Missed | null {
  if (!right) return { stage: 0, due: now + WAITS[0] };
  if (!prev || !isDue(prev, now)) return prev; // right too early does not show it was remembered
  if (prev.stage === 2) return null;
  const stage = prev.stage === 0 ? 1 : 2;
  return { stage, due: now + WAITS[stage] };
}
