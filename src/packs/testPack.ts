import type { Pack } from './pack';

// Random-looking filler that barely compresses, so the file really is about 10 KB.
// This is for measuring transfers. It is not a lesson.
export function makeTestPack(): Pack {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let seed = 2026, s = '';
  for (let i = 0; i < 13_300; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    s += letters[seed >>> 26];
  }
  return {
    formatVersion: 2, id: 'transfer-test-10kb', title: '10 KB transfer test', language: 'en',
    subject: 'Testing', level: 'For testing', edition: 1, lesson: [{ heading: 'Filler', body: s }], questions: [], sources: ['Generated filler, not study content'],
  };
}
