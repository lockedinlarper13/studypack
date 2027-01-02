// Shows the packs students have sent, one at a time, for one of us to approve or refuse.
// Use: npm run review. If somebody filled the queue with junk, refuse many at once: npm run review -- refuse-all.
// It needs SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local, which Git ignores.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { database } from './uploads/database.ts';
import { plainTitle, refuseMany, review, whyNotHere } from './uploads/review.ts';

const stop = (why: string): never => { console.error(why); process.exit(1); };
const root = join(import.meta.dirname, '..');

const problem = whyNotHere({ typing: Boolean(process.stdin.isTTY && process.stdout.isTTY), env: process.env });
if (problem) stop(problem);
const [job] = process.argv.slice(2);
if (job && job !== 'refuse-all') stop('Use: npm run review, or npm run review -- refuse-all');
try { process.loadEnvFile(join(root, '.env.local')); } catch { /* the check below says what is missing */ }
const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) stop('Put SUPABASE_URL and SUPABASE_SECRET_KEY in the file .env.local. Never put the secret key anywhere else.');
if (!/^sb_secret_[\w-]+$/.test(key!)) stop('SUPABASE_SECRET_KEY in .env.local is not a secret key. It starts with sb_secret_ and has no spaces.');

// Every pack we have: by id, so a report can name its file, and by title, so the review can say that a new one has the same.
const content = join(root, 'content'), published = new Map<string, string>(), titles = new Map<string, string>();
for (const file of readdirSync(content, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.json'))) {
  const { id, title } = JSON.parse(readFileSync(join(content, file), 'utf8')) as { id?: string; title?: string };
  if (id) published.set(id, `content/${file}`);
  if (id && title) titles.set(plainTitle(title), `content/${file}`);
}

const keyboard = createInterface({ input: process.stdin, output: process.stdout });
try {
  await (job ? refuseMany : review)({
    call: database(url!, key!), folder: join(content, 'students'), published, titles, say: (line) => console.log(line),
    ask: (question) => keyboard.question(question), size: () => ({ width: process.stdout.columns || 80, rows: process.stdout.rows || 24 }),
  });
} catch (e) { console.error((e as Error).message); process.exitCode = 1; } finally { keyboard.close(); }
