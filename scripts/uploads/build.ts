// Puts the upload program and everything it needs into one file, so Supabase runs exactly what we tested.
import { join } from 'node:path';
import { build } from 'vite';

const root = join(import.meta.dirname, '../..');
export const buildProgram = (outDir = join(root, 'supabase/functions/submit-pack')) => build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  build: { outDir, emptyOutDir: true, minify: false, target: 'es2023', lib: { entry: join(root, 'scripts/uploads/serve.ts'), formats: ['es'], fileName: () => 'index.js' }, rolldownOptions: { output: { codeSplitting: false } } },
});
if (process.argv[1] === import.meta.filename) { await buildProgram(); console.log('Upload program: supabase/functions/submit-pack/index.js'); }
