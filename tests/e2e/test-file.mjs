// The 10 KB transfer test pack as a file, for camera.mjs and for the test on real phones.
// To write the file into a folder: node tests/e2e/test-file.mjs <folder>
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodePack } from '../../src/packs/pack.ts';
import { makeTestPack } from '../../src/packs/testPack.ts';

export const testFile = () => ({
  name: 'transfer-test-10kb.studypack', mimeType: 'application/gzip', buffer: Buffer.from(encodePack(makeTestPack())),
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('Say which folder to write the file into.'); process.exit(1); }
  const { name, buffer } = testFile(), path = join(process.argv[2], name);
  writeFileSync(path, buffer);
  console.log(`${path} (${buffer.length} bytes)`);
}
