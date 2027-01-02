// Runs every browser test, one after another. A failure does not stop the rest, so that one run shows every problem there is.
// It still fails at the end, and then nothing is published.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TESTS = [
  'storage', 'engine', 'library', 'languages', 'text', 'journey', 'saved', 'rough', 'screens', 'start', 'parts',
  'true-offline', 'leaks', 'update', 'handover', 'class-and-make', 'find-and-make', 'uploads', 'no-uploads',
  'upload-screens', 'language-screen', 'place', 'modes', 'play', 'camera',
];
const failed = [];
for (const name of TESTS) {
  const began = Date.now(), { status } = spawnSync(process.execPath, [fileURLToPath(new URL(`./${name}.mjs`, import.meta.url))], { stdio: 'inherit' });
  console.log(`${status === 0 ? 'OK' : 'FAILED'}  ${name}, ${Math.round((Date.now() - began) / 1000)} s\n`);
  if (status !== 0) failed.push(name);
}
console.log(failed.length ? `${failed.length} of ${TESTS.length} browser tests failed: ${failed.join(', ')}` : `All ${TESTS.length} browser tests passed.`);
process.exit(failed.length ? 1 : 0);
