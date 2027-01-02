// @vitest-environment node
// Runs the table's SQL in a real Postgres (PGlite). It has one connection, so it cannot show two uploads at the very
// same moment. The lock in receive_upload is for that, and only a real project can test it.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { checkUpload } from '../scripts/uploads/check';
import { fromBase64, toBase64, type Call } from '../scripts/uploads/database';
import { refuseMany } from '../scripts/uploads/review';
import { packFromDraft } from '../src/packs/make';

let db: PGlite;
const folder = 'supabase/migrations';
const sql = readdirSync(folder).sort().map((f) => readFileSync(`${folder}/${f}`, 'utf8')).join('\n');
// What Supabase sets up before our SQL runs. It gives everyone rights to each new table and function, so we must take them away.
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;
beforeEach(async () => {
  db = await PGlite.create();
  await db.exec(SUPABASE); await db.exec(sql);
  return () => db.close();
});

// Calls a function as the program does, or as someone else.
const as = async (role: string, query: string, values: unknown[] = []) => {
  await db.exec(`set role ${role}`);
  try { return (await db.query<Record<string, unknown>>(query, values)).rows; } finally { await db.exec('reset role'); }
};
const call: Call = async (name, values = {}) => {
  const names = Object.keys(values), rows = await as('service_role', `select * from public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join()})`, Object.values(values));
  return name.startsWith('waiting') ? rows : rows[0]![name];
};
const bytes = (n: number, size = 100) => new Uint8Array(size).fill(7).map((b, i) => (i < 4 ? n >> (i * 8) : b));
const send = (n: number, size?: number) => call('receive_upload', { pack_base64: toBase64(bytes(n, size)) });
const waiting = () => call('waiting_uploads') as Promise<{ fingerprint: string; received: string }[]>;
const open = async (print: string) => { const text = await call('open_upload', { print }) as string | null; return text === null ? null : fromBase64(text); };
const older = (by: string) => db.exec(`update public.uploads set received = received - interval '${by}'`);
const count = async () => (await db.query<{ n: number }>('select count(*)::int as n from public.uploads')).rows[0]!.n;

describe('sending a pack', () => {
  it('keeps it exactly, under the same fingerprint the program works out', async () => {
    const pack = await packFromDraft({ title: 'क्‍ष cells', subject: 'S', lesson: [{ heading: 'H', body: 'अ '.repeat(3000) }], questions: [] }, 'hi');
    expect(await call('receive_upload', { pack_base64: toBase64(pack) })).toBe('saved');
    const [row] = await waiting();
    expect(await open(row!.fingerprint)).toEqual(pack);
    expect(Object.keys(row!)).toEqual(['fingerprint', 'received']); // 200 whole packs would be 14 MB
    expect(row!.fingerprint).toBe((await checkUpload(pack)).fingerprint);
  });
  it('knows a pack it already has, even after a decision', async () => {
    expect([await send(1), await send(1)]).toEqual(['saved', 'known']);
    await call('decide_upload', { print: (await waiting())[0]!.fingerprint, decision: 'refused' });
    expect(await send(1)).toBe('known');
    expect(await count()).toBe(1);
  });
  it('takes 30 in an hour and no more, even when 100 are sent together', async () => {
    const said = await Promise.all(Array.from({ length: 100 }, (_, i) => as('service_role', 'select public.receive_upload($1) as r', [toBase64(bytes(i))]).then(([row]) => row!.r)));
    expect([said.filter((r) => r === 'saved').length, said.filter((r) => r === 'busy').length]).toEqual([30, 70]);
    await older('59 minutes'); expect(await send(500)).toBe('busy');
    await older('2 minutes'); expect(await send(500)).toBe('saved');
  });
  it('still counts packs that were decided within the hour', async () => {
    for (let i = 0; i < 30; i++) await send(i);
    for (const { fingerprint } of await waiting()) await call('decide_upload', { print: fingerprint, decision: 'refused' });
    expect(await send(99)).toBe('busy');
  });
  it('takes 200 waiting and no more, until one is decided', async () => {
    for (let i = 0; i < 200; i++) { if (i % 30 === 0) await older('2 hours'); expect(await send(i)).toBe('saved'); }
    await older('2 hours');
    expect([await send(900), await count()]).toEqual(['full', 200]);
    await call('decide_upload', { print: (await waiting())[0]!.fingerprint, decision: 'approved' });
    expect([await send(900), await send(901)]).toEqual(['saved', 'full']);
  });
  it('deletes what waited 30 days, when a pack arrives and when someone reviews', async () => {
    await send(1); await older('29 days'); expect((await waiting()).length).toBe(1);
    await older('2 days'); expect(await send(2)).toBe('saved'); expect(await count()).toBe(1);
    await older('31 days'); expect(await waiting()).toEqual([]); expect(await count()).toBe(0);
  });
  it('keeps the fingerprint of a decided pack for good, so it cannot be sent again a month later', async () => {
    await send(1); await call('decide_upload', { print: (await waiting())[0]!.fingerprint, decision: 'refused' });
    await older('90 days'); expect(await send(1)).toBe('known');
  });
  it('refuses more than 50 KB, nothing, and text that is not base64', async () => {
    expect(await send(1, 51_200)).toBe('saved');
    await expect(send(2, 51_201)).rejects.toThrow(/check constraint/);
    for (const bad of ['', 'not base64!', '%%%', null]) await expect(call('receive_upload', { pack_base64: bad })).rejects.toThrow();
    expect(await count()).toBe(1);
  });
});

describe('deciding', () => {
  it('works once, and forgets the pack', async () => {
    await send(1);
    const print = (await waiting())[0]!.fingerprint;
    // Asking again gives the same answer, so a lost reply does no harm. The first decision stands.
    expect([await call('decide_upload', { print, decision: 'approved' }), await call('decide_upload', { print, decision: 'approved' }), await call('decide_upload', { print, decision: 'refused' })]).toEqual(['approved', 'approved', 'approved']);
    expect((await db.query('select state, pack from public.uploads')).rows).toEqual([{ state: 'approved', pack: null }]);
    expect([await waiting(), await open(print), await call('upload_state', { print })]).toEqual([[], null, 'approved']);
  });
  it('refuses many at once, and leaves alone a pack that is already approved', async () => {
    for (const n of [1, 2, 3]) await send(n);
    await call('decide_upload', { print: (await waiting())[0]!.fingerprint, decision: 'approved' });
    await refuseMany({ call, folder: '', published: new Map(), say: () => {}, ask: async (question) => (question.includes('"refuse 2"') ? 'refuse 2' : ''), size: () => ({ width: 80, rows: 24 }) });
    expect((await db.query('select state, pack from public.uploads order by state')).rows).toEqual(['approved', 'refused', 'refused'].map((state) => ({ state, pack: null })));
  });
  it('needs a real decision about a real pack', async () => {
    await send(1);
    const print = (await waiting())[0]!.fingerprint;
    for (const decision of ['waiting', 'yes', '', null]) await expect(call('decide_upload', { print, decision })).rejects.toThrow('unknown decision');
    for (const other of ['', null, "x' or '1'='1"]) expect(await call('decide_upload', { print: other, decision: 'approved' })).toBe('gone');
    expect([(await waiting()).length, await call('upload_state', { print }), await call('upload_state', { print: 'x' })]).toEqual([1, 'waiting', 'gone']);
  });
  it('shows the oldest first', async () => {
    for (const n of [1, 2, 3]) await send(n);
    const [a, b, c] = (await waiting()).map((r) => r.fingerprint);
    for (const [print, days] of [[a, 1], [b, 3], [c, 2]]) await db.query('update public.uploads set received = now() - $2 * interval \'1 day\' where fingerprint = $1', [print, days]);
    expect((await waiting()).map((r) => r.fingerprint)).toEqual([b, c, a]);
  });
});

describe('reports', () => {
  it('are counted, and shown with the most reported first', async () => {
    for (const [about, why] of [['cells', 'wrong'], ['sums', 'copied'], ['sums', 'copied'], ['cells', 'name']]) await call('receive_report', { about, why });
    expect((await call('waiting_reports') as object[])).toMatchObject([{ pack_id: 'sums', reason: 'copied', times: 2 }, { pack_id: 'cells', reason: 'name', times: 1 }, { pack_id: 'cells', reason: 'wrong', times: 1 }]);
    await call('clear_reports', { about: 'sums', why: 'copied', seen: 1 }); // another one arrived since they looked
    await call('clear_reports', { about: 'cells', why: 'wrong', seen: 1 });
    expect(await call('waiting_reports')).toMatchObject([{ pack_id: 'cells', reason: 'name', times: 1 }, { pack_id: 'sums', times: 1 }]);
  });
  it('can be dealt with while someone keeps sending the same one: only the newer ones stay', async () => {
    const report = async (times: number) => { for (let i = 0; i < times; i++) await call('receive_report', { about: 'cells', why: 'wrong' }); }, done = (seen: number) => call('clear_reports', { about: 'cells', why: 'wrong', seen });
    await report(5); await report(1); await done(5);
    expect(await call('waiting_reports')).toMatchObject([{ pack_id: 'cells', times: 1 }]);
    await done(5); // the other one of us had seen the same five
    expect(await call('waiting_reports')).toMatchObject([{ pack_id: 'cells', times: 1 }]);
    await report(9); await done(5); // as many are left as were seen, and nobody has seen these
    expect(await call('waiting_reports')).toMatchObject([{ pack_id: 'cells', times: 5 }]);
    await done(5);
    expect(await call('waiting_reports')).toEqual([]);
  });
  it('take only a fixed reason and an id', async () => {
    for (const [about, why] of [['cells', 'Ana wrote it'], ['Ana Pérez', 'wrong'], ['x'.repeat(65), 'wrong'], [null, 'wrong'], ['cells', null]]) await expect(call('receive_report', { about, why })).rejects.toThrow();
    expect(await call('waiting_reports')).toEqual([]);
  });
  it('about one pack get through while someone reports many others falsely', async () => {
    for (let i = 0; i < 200; i++) for (const why of ['wrong', 'copied', 'name', 'harmful']) await call('receive_report', { about: `real-${i}`, why });
    expect(await call('receive_report', { about: 'cells', why: 'name' })).toBe('saved');
  });
  it('take 1,000 new ones in an hour, but always count one that is already there', async () => {
    const report = (about: string) => call('receive_report', { about, why: 'wrong' });
    await db.exec("insert into public.reports (pack_id, reason) select 'junk-' || n, 'wrong' from generate_series(1, 999) n");
    expect([await report('junk-1000'), await report('cells'), await report('junk-1')]).toEqual(['saved', 'busy', 'saved']);
    await db.exec("update public.reports set first = first - interval '61 minutes'");
    expect(await report('cells')).toBe('saved');
  });
  it('never keep more than 1,000, and push out the least useful one', async () => {
    await call('receive_report', { about: 'cells', why: 'harmful' }); await call('receive_report', { about: 'cells', why: 'harmful' });
    await db.exec("insert into public.reports (pack_id, reason, first, latest) select 'junk-' || n, 'wrong', now() - interval '2 hours', now() - n * interval '1 minute' from generate_series(1, 999) n");
    await db.exec("update public.reports set latest = now() - interval '20 days' where pack_id = 'cells'"); // the oldest, but reported twice
    expect(await call('receive_report', { about: 'one-more', why: 'wrong' })).toBe('saved');
    const all = (await call('waiting_reports') as { pack_id: string }[]).map((r) => r.pack_id);
    expect([all.length, all[0], all.includes('one-more'), all.includes('junk-999'), all.includes('junk-998')]).toEqual([1000, 'cells', true, false, true]);
  });
  it('are forgotten after 30 days', async () => {
    await call('receive_report', { about: 'old', why: 'wrong' });
    await db.exec("update public.reports set latest = latest - interval '31 days'");
    expect(await call('waiting_reports')).toEqual([]);
  });
});

describe('a stranger who goes straight to the database', () => {
  const FUNCTIONS = ["receive_upload('AAAA')", 'waiting_uploads()', "decide_upload('x', 'approved')", "receive_report('x', 'wrong')", 'waiting_reports()', "clear_reports('x', 'wrong', 1)", "open_upload('x')", "upload_state('x')"];
  it.each(['anon', 'authenticated'])('can do nothing at all, as %s', async (role) => {
    await send(1); await call('receive_report', { about: 'cells', why: 'wrong' });
    for (const table of ['uploads', 'reports']) for (const query of [
      `select * from public.${table}`, `select count(*) from public.${table}`, `insert into public.${table} default values`, `update public.${table} set ${table === 'uploads' ? "state = 'approved'" : 'times = 0'}`,
      `delete from public.${table}`, `truncate public.${table}`, `create trigger t after insert on public.${table} execute function public.waiting_uploads()`, `alter table public.${table} disable row level security`,
    ]) await expect(as(role, query), query).rejects.toThrow(/permission denied|must be owner/);
    for (const f of FUNCTIONS) await expect(as(role, `select * from public.${f}`), f).rejects.toThrow('permission denied for function');
    expect(await count()).toBe(1);
  });
  it('sees nothing even if someone gives the rights back by mistake', async () => {
    await send(1);
    await call('receive_report', { about: 'cells', why: 'wrong' });
    await db.exec('grant all on public.uploads, public.reports to anon');
    expect([await as('anon', 'select * from public.uploads'), await as('anon', 'select * from public.reports')]).toEqual([[], []]);
    await expect(as('anon', "insert into public.reports (pack_id, reason) values ('x', 'wrong')")).rejects.toThrow('row-level security');
    await expect(as('anon', "insert into public.uploads (fingerprint, pack) values ('x', 'x')")).rejects.toThrow('row-level security');
  });
  it('cannot use a function that somebody adds later, unless they say so', async () => {
    await db.exec("create function public.later() returns int language sql as 'select 1'");
    for (const role of ['anon', 'authenticated']) await expect(as(role, 'select public.later()'), role).rejects.toThrow('permission denied for function');
    expect(await call('later')).toBe(1);
  });
  it('is not helped by a function that runs with more rights than its caller', async () => {
    const { rows } = await db.query<{ name: string; ours: boolean; path: string[] }>("select proname as name, prosecdef as ours, proconfig as path from pg_proc where pronamespace = 'public'::regnamespace");
    expect(rows.length).toBe(FUNCTIONS.length);
    for (const f of rows) expect(f).toMatchObject({ ours: false, path: ['search_path=""'] });
  });
});
