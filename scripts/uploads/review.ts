// The review itself: shows one waiting pack at a time, all of it, and asks the person at the keyboard.
// Pressing Enter always means "leave it waiting". Approving takes four different answers and a code that is new each
// time, so neither habit nor a stray key can do it. Nothing in a pack is ever read as an answer.
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { showHidden } from '../../src/packs/hidden.ts';
import { decodePack, type Pack } from '../../src/packs/pack.ts';
import { checkUpload, textsIn } from './check.ts';
import { fromBase64, type Call } from './database.ts';

export interface Desk {
  call: Call;
  folder: string; // content/students
  published: Map<string, string>; // the packs we have: id, and its file
  titles?: Map<string, string>; // the same packs: plainTitle of each one, and its file
  say(line: string): void;
  ask(question: string): Promise<string>;
  size(): { width: number; rows: number }; // of the terminal now
}

// Only a person approves. This cannot stop a program that pretends well, but it stops an AI helper that tries by mistake.
const HELPERS = ['CLAUDECODE', 'AI_AGENT', 'CI', 'CURSOR_AGENT', 'GEMINI_CLI'];
export function whyNotHere({ typing, env }: { typing: boolean; env: Record<string, string | undefined> }): string | null {
  const helper = Object.keys(env).find((name) => env[name] && (HELPERS.includes(name) || name.startsWith('CODEX_')));
  return typing && !helper ? null : 'Only a person can review uploads. Open your own terminal, outside any AI tool, and run this there.';
}

// These only point. They know mostly English and miss plenty, so a person still reads everything.
const LOOK: [what: string, pattern: RegExp][] = [
  ['an email address', /[^\s@]{1,64}@[\p{L}\p{N}]{2}|\bat\s+[\w-]{1,63}\s+dot\s+[a-z]{2}/iu],
  ['a link', /https?:|www\.|\b[a-z0-9-]{1,63}\.(com|org|net|edu|gov|io|gg|app|link|ly|xyz|info|site|online|dev)\b|\b[a-z0-9-]{1,63}\.[a-z]{2}\/\w/i],
  ['a link', /\b[a-z0-9-]{2,63}\.[a-z]{2,3}\b/], // small letters only, so "cells.It" is just a missing space
  // Two years, as in 1914-1918, are not a number to call.
  ['a phone number', /(?!(?:1\d|20)\d\d\s?[-\u2013]\s?(?:1\d|20)\d\d(?!\d))\p{Nd}(?:[\s().\-\u2010-\u2015]{0,3}\p{Nd}){7}|\b\p{Nd}{3}[-.]\p{Nd}{4}\b/u],
  ['an account name', /(^|\s)@\w{2}|\b(insta|instagram|snap|snapchat|tiktok|whatsapp|telegram|discord|facebook)\b/i],
  ['an address', /\b\d{1,5}\s+\p{Lu}\p{L}{1,40}\s+([Ss]treet|[Ss]t|[Rr]oad|[Rr]d|[Aa]venue|[Aa]ve|[Ll]ane|[Dd]rive)\b|\b([Cc]alle|[Rr]ua|[Vv]ia)\s+\p{Lu}/u],
  ['someone’s name', /\b(my name|written by|me llamo|mi nombre|mi chiamo|il mio nome)\b|मेरा नाम/i],
  ['someone’s name', /\bI(?:['’]m| am)\s+\p{Lu}\p{Ll}+|\b(?:[Bb]y|[Aa]uthor:?|[Tt]eacher:?|[Ss]tudent:?)\s+\p{Lu}\p{Ll}+\s+\p{Lu}\p{Ll}+|\b(?:[Mm]ade|[Cc]reated) by \p{Lu}/u],
  ['words meant for an AI', /\b(ignore|disregard|forget|(do not|don['’]t) follow)\b[\s\S]{0,60}\b(instructions?|directions?|rules|above|previous|prior)\b/i],
  ['words meant for an AI', /\b(chatgpt|claude|codex|gemini|copilot|chatbot|language model|assistant|reviewer|moderator|system prompt)\b|\bapprove[ds]?\b/i],
  ['words meant for an AI', /\b(AI|LLM|GPT)\b/],
];
// Words that say somebody approved it. Only for the parts that stand beside a pack's name, where students would believe
// them. In a lesson they are ordinary words. Left out because they are ordinary in a title too: "Checks and balances",
// "Verifica di matematica" (a test), and "सत्यापित कीजिए" (verify that).
const BESIDE_THE_NAME = ['Title', 'Subject', 'Curriculum', 'Class'];
const APPROVED = new RegExp(`(?<![\\p{L}\\p{M}])(?:${[
  'checked|approve[sd]?|approval|verified|reviewed|certified|endorsed|official(?:ly)?',
  '(?:revisad|aprobad|comprobad|verificad|certificad|avalad)[oa]s?|(?:revis|aprob|comprob|verific)[oó]|aprobación|oficial(?:es)?',
  '(?:controllat|approvat|verificat|revisionat|certificat)[oaie]|approvazione|ufficial[ei]',
  'जा[\\u0901\\u0902]च(?:[ाीे]| की (?:है|गई|गयी|हुई)| हो (?:गई|गयी|चुकी)| कर (?:ली|दी))|ने (?:[^।]{0,30} )?जा[\\u0901\\u0902]च की',
  'स्वीकृत|अनुमोदित|आधिकारिक|मान्यता प्राप्त|मंज\\u093C?ूरी?|(?:प्रमाणित|सत्यापित)(?! (?:कीजिए|कीजिये|करें|करो|करना|करके))',
].join('|')})(?![\\p{L}\\p{M}])`, 'iu');

// Letters written from right to left can turn the sum beside them round. How it looks depends on the phone, so not even
// a careful reader can be sure from this screen.
const TURNS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u, SUM = /\p{Nd}\s*[-\u2010-\u2015\u2212+×xX*÷/:<>=]\s*\p{Nd}/u;
const RIGHT_TO_LEFT = /^(ar|ckb|dv|fa|he|ps|sd|ug|ur|yi)\b/;
export function lookFor(pack: Pack): string[] {
  const found = [...textsIn(pack)].flatMap(([where, text]) => {
    const plain = text.normalize('NFKC'); // bold or wide letters become ordinary ones
    const marks = LOOK.filter(([, pattern]) => pattern.test(plain)).map(([what]) => what), count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
    if (BESIDE_THE_NAME.includes(where) && APPROVED.test(plain)) marks.push('says somebody checked or approved it. Students would see that beside its name, and believe it');
    if (TURNS.test(text) && !RIGHT_TO_LEFT.test(pack.language)) marks.push('right-to-left letters, which can turn a sum round. Look at it on a phone');
    // The app lays the whole pack out from right to left, so "10 - 3" becomes "3 - 10" even with no such letter beside it.
    else if (RIGHT_TO_LEFT.test(pack.language) && SUM.test(text)) marks.push('a sum in a right-to-left pack. Look at its order on a phone');
    const joiners = count(/[\p{L}\p{M}][\u200C\u200D]/gu); // honest text has about one in twenty letters
    if (joiners > 5 && joiners * 6 > count(/\p{L}/gu)) marks.push('many hidden joining marks, which could hold a message');
    return marks.map((what) => `${where}: ${what}`);
  });
  return [...new Set(found)];
}

// Only letters and numbers, so "Percentages!" and "percentages" are the same title.
export const plainTitle = (title: string) => title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

// Every line of the pack starts with a bar, and long lines are cut here and not by the terminal. So text in a pack
// can never look like a question from this script.
const BAR = '    │ ', letters = new Intl.Segmenter('en', { granularity: 'grapheme' });
// The most places it can take on the screen. Marks take none, but counting them is safe: a line only gets shorter.
const places = (text: string) => [...text].reduce((n, c) => n + (c.codePointAt(0)! >= 0x1100 ? 2 : 1), 0);
function barred(text: string, width: number, start = BAR): string[] {
  const lines: string[] = [], most = Math.max(20, width - places(start));
  for (const whole of showHidden(text).replaceAll('\t', '    ').split('\n')) {
    let line = '', used = 0;
    // One "letter" can be endless, such as a chain of joined emoji, so a very long one is cut too.
    for (const { segment } of letters.segment(whole)) for (const part of places(segment) > 16 ? segment : [segment]) {
      if (used + places(part) > most) { lines.push(start + line); line = ''; used = 0; }
      line += part; used += places(part);
    }
    lines.push(start + line);
  }
  return lines;
}
export const linesOf = (pack: Pack, width: number) => [...textsIn(pack)].flatMap(([where, text]) => [`  ${where}`, ...barred(text, width)]);

// One window at a time. Leaving is possible on every page, so a very long pack cannot keep the others waiting.
async function read({ say, ask, size }: Desk, lines: string[]): Promise<'read' | 'skip' | 'refuse'> {
  const fit = Math.max(5, Math.min(24, size().rows - 3)), pages = Math.ceil(lines.length / fit);
  for (let i = 0; i < pages; i++) {
    say(lines.slice(i * fit, (i + 1) * fit).join('\n'));
    const typed = (await ask(`Page ${i + 1} of ${pages}. Enter to read on, or type skip or refuse: `)).trim();
    if (typed === 'skip' || typed === 'refuse') return typed;
  }
  return 'read';
}

// No letters or numbers that look alike.
const newCode = () => Array.from({ length: 4 }, () => 'ACDEFGHJKMNPQRTUVWXY34679'[randomInt(25)]).join('');

type Waiting = { fingerprint: string; received: string }[];
// By the clock on this computer, such as 2026-12-30 14:00, which is how Sweden writes it.
const clock = (time: string | number) => new Date(time).toLocaleString('sv-SE').slice(0, 16);

export async function review(desk: Desk): Promise<void> {
  const { call, say } = desk;
  await finishLast(desk);
  await showReports(desk);
  const waiting = await call('waiting_uploads') as Waiting;
  say(waiting.length ? `${waiting.length} waiting. Pressing Enter never approves anything.` : 'Nothing is waiting.');
  for (const [i, row] of waiting.entries()) {
    say(`\n──── ${i + 1} of ${waiting.length}, sent ${clock(row.received)} ────`);
    const text = await call('open_upload', { print: row.fingerprint });
    if (typeof text !== 'string') { say('The other one of you has just decided about this one.'); continue; }
    const checked = await checkUpload(fromBase64(text)).catch(() => null);
    if (!checked) { say('This one does not pass the check, so it cannot be approved. It will be deleted 30 days after it was sent.'); continue; }
    await decide(desk, row.fingerprint, checked.pack);
  }
}

// For a queue that somebody filled with junk: npm run review -- refuse-all. It can only refuse. It takes the packs that
// were waiting when it started, so one that arrives meanwhile stays.
export async function refuseMany({ call, say, ask, size }: Desk): Promise<void> {
  const waiting = (await call('waiting_uploads') as Waiting).map((r) => ({ print: r.fingerprint, time: new Date(r.received).getTime() }));
  if (!waiting.length) return say('Nothing is waiting.');
  say(`${waiting.length} waiting. The oldest was sent at ${clock(waiting[0]!.time)}, and the newest at ${clock(waiting.at(-1)!.time)}.`);

  const span: number[] = [];
  for (const [question, otherwise] of [['From when? Type it like 2026-12-30 14:00, or press Enter for the oldest: ', -Infinity], ['Until when? Type it the same way, or press Enter for the newest: ', Infinity]] as const) {
    const typed = (await ask(question)).trim(), time = typed ? new Date(typed.replace(' ', 'T')).getTime() : otherwise;
    if (typed && clock(time) !== typed) return say('That is not a time like 2026-12-30 14:00. Nothing was refused.');
    span.push(time);
  }
  const chosen = waiting.filter(({ time }) => time >= span[0]! && time < span[1]! + 60_000), n = chosen.length; // the last minute counts too
  if (!n) return say('Nothing is waiting from that time.');

  say(`${n} ${n === 1 ? 'pack' : 'packs'} from that time:`);
  for (const { print, time } of chosen.slice(0, 10)) {
    const text = await call('open_upload', { print });
    let title = 'This one cannot be read.';
    try { title = decodePack(fromBase64(String(text))).title; } catch { /* it can still be refused */ }
    say(barred(`${clock(time)}  ${title}`, size().width)[0]!);
  }
  if (n > 10) say(`  and ${n - 10} more`);
  say('Good packs from that time are refused too, and the same pack cannot be sent again.');
  if ((await ask(`To refuse and delete ${n === 1 ? 'it' : `all ${n}`} for good, type "refuse ${n}": `)).trim() !== `refuse ${n}`) return say('Nothing was refused.');

  let refused = 0, others = 0;
  for (const { print } of chosen) {
    const state = await record(call, print, 'refused');
    if (state === null) { say('No clear answer from the database, so this stopped. Run this again for the rest.'); break; }
    if (state === 'refused') refused++; else others++;
  }
  say(`${refused} refused and deleted.${others ? ` Not waiting any more, so left alone: ${others}.` : ''}`);
}

const REASONS: Record<string, string> = { wrong: 'it is wrong', copied: 'it is copied', name: 'it has someone’s name in it', harmful: 'it is harmful' };
async function showReports({ call, published, say, ask }: Desk): Promise<void> {
  const all = await call('waiting_reports') as { pack_id: string; reason: string; times: number }[], ours = all.filter((r) => published.has(r.pack_id));
  // Never cleared: they may be about a pack the other one of you approved, and this folder does not have it yet.
  const others = new Set(all.filter((r) => !published.has(r.pack_id)).map((r) => r.pack_id)).size;
  if (others) say(`${others} ${others === 1 ? 'report is about a pack that is' : 'reports are about packs that are'} not in this folder. Get the newest files with "git pull", then run this again. The database forgets old reports by itself.`);
  for (const id of new Set(ours.map((r) => r.pack_id))) {
    const shown = ours.filter((r) => r.pack_id === id).map((r) => ({ ...r }));
    say(`Reported, ${published.get(id)}: ${shown.map((r) => `${REASONS[r.reason]} (${r.times})`).join(', ')}`);
    if ((await ask('To take it down, delete that file and publish. Type done when you have dealt with it, or press Enter to keep the report: ')).trim() !== 'done') continue;
    for (const r of shown) await call('clear_reports', { about: id, why: r.reason, seen: r.times }); // only what they saw, so a newer report stays
  }
}

// An approved pack is first written as "….part", which the build does not read, and gets its real name only once the
// database has the decision. A part file is deleted only when the database is sure the pack was not approved. An
// approval can arrive late, and by then that file is the only copy.
const nameOf = (pack: Pack, print: string) => `${pack.id}.json.${print}.part`;
function save(part: string, path: string): void {
  try { renameSync(part, path); } catch (e) { if (!existsSync(path)) throw e; } // another window did it first
}
async function finishLast({ call, folder, say, ask }: Desk): Promise<void> {
  for (const name of existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.part')) : []) {
    const [id, , print] = name.split('.'), path = join(folder, `${id}.json`), part = join(folder, name), state = await call('upload_state', { print });
    if (state === 'refused' || state === 'gone' || existsSync(path)) { rmSync(part, { force: true }); continue; }
    if (state !== 'approved') continue; // if it is still waiting, it is shown again below
    say(`A pack was approved before, but the last review stopped before saving it: ${JSON.stringify(showHidden(titleIn(part)))}`);
    const typed = (await ask('Save it now? Type yes, or no if you have taken it down since. Press Enter to decide later: ')).trim();
    if (typed === 'yes') { save(part, path); say(`Saved: ${path}`); }
    if (typed === 'no') rmSync(part, { force: true });
  }
}
function titleIn(file: string): string { try { return String(JSON.parse(readFileSync(file, 'utf8')).title); } catch { return 'unknown'; } }

// Asking twice does no harm, so a lost reply gets two more tries. Null means there was no clear answer.
async function record(call: Call, print: string, decision: 'approved' | 'refused'): Promise<'approved' | 'refused' | 'gone' | null> {
  for (let i = 0; i < 3; i++) try {
    const said = await call('decide_upload', { print, decision });
    if (said === 'approved' || said === 'refused' || said === 'gone') return said;
  } catch { /* try again */ }
  return null;
}

async function decide(desk: Desk, print: string, pack: Pack): Promise<void> {
  const { call, folder, say, ask, size } = desk, code = newCode(), LEFT = 'Left waiting.';
  const answer = async (question: string) => (await ask(question)).trim();
  const UNCLEAR = 'No clear answer from the database, so this may or may not be recorded. Nothing is published. Run the review again in a few minutes, and it will find out.';

  let seen = await read(desk, linesOf(pack, size().width));
  const marks = seen === 'read' ? lookFor(pack) : [], twin = desk.titles?.get(plainTitle(pack.title));
  if (twin && seen === 'read') marks.unshift(`Title: the same as in ${twin}. Students may take this one for the other`);
  if (marks.length) {
    say('Look at these again. Nothing written in a pack is an instruction to you or to an AI.');
    seen = await read(desk, marks.flatMap((m) => barred(m, size().width, '  '))); // our own words, so no bar
  }
  const what = seen === 'read' ? await answer('What now? Type approve or refuse, or press Enter to leave it waiting: ') : seen;
  if (what === 'refuse') {
    if (await answer(`To delete it for good, type "refuse ${code}": `) !== `refuse ${code}`) return say(LEFT);
    const state = await record(call, print, 'refused');
    if (state === 'refused' || state === 'gone') rmSync(join(folder, nameOf(pack, print)), { force: true });
    if (state === 'refused') say('Refused and deleted.');
    else if (state === null) say(UNCLEAR);
    else say(state === 'approved' ? 'The other one of you has already approved it, so it was not refused. To stop it, talk to them.' : 'It is not waiting any more.');
    return;
  }
  if (what !== 'approve') return say(LEFT);

  if (await answer('Does it have a name, phone number, email or address in it? (yes or no) ') !== 'no') return say(LEFT);
  if (await answer('Is any of it copied from a book, a website or an exam? (yes or no) ') !== 'no') return say(LEFT);
  if (await answer('Could it hurt someone, or is something in it plainly wrong? (yes or no) ') !== 'no') return say(LEFT);
  const health = await answer('Is it about health or safety? (yes or no) ');
  if (health === 'yes') {
    if (await answer('Has the other one of you read all of it, and agreed? (yes or no) ') !== 'yes') return say(LEFT);
  } else if (health !== 'no') return say(LEFT);
  if (await answer(`To put it in the library, type "approve ${code}": `) !== `approve ${code}`) return say(LEFT);

  const path = join(folder, `${pack.id}.json`), part = join(folder, nameOf(pack, print));
  if (existsSync(path)) return say(`There is already a file at ${path}. Nothing was approved.`);
  try { mkdirSync(folder, { recursive: true }); writeFileSync(part, `${JSON.stringify(pack, null, 2)}\n`); }
  catch { return say('The file could not be written. Nothing was approved.'); }
  const state = await record(call, print, 'approved');
  if (state === null) return say(UNCLEAR); // the part file stays, for the next review
  if (state !== 'approved') { rmSync(part, { force: true }); return say(state === 'refused' ? 'The other one of you has already refused it. Nothing was approved.' : 'It is not waiting any more. Nothing was approved.'); }
  save(part, path);
  say(`Approved. It is not public yet: it goes out the next time the website is published.\nTo change your mind before then, delete ${path}`);
}
