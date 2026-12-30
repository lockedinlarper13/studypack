// Checks study packs before a person reviews them. It cannot tell whether a fact is true.
// Use: node .claude/skills/study-pack-writing/scripts/check-pack.ts content/your-pack.json
import { readFileSync } from 'node:fs';
import { encodePack, PackSchema } from '../../../../src/packs/pack.ts';

const files = process.argv.slice(2);
if (!files.length) { console.log('Name at least one pack file.'); process.exit(1); }

for (const file of files) {
  const problems: string[] = [], warnings: string[] = [];
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { problems.push(`Could not read this file: ${(e as Error).message}`); }
  const result = PackSchema.safeParse(raw);
  if (raw !== undefined && !result.success) for (const i of result.error.issues) problems.push(`${i.path.join('.') || 'pack'}: ${i.message}`);

  if (result.success) {
    const p = result.data, n = p.questions.length, kb = encodePack(p).length / 1024;
    if (kb > 50) problems.push(`${kb.toFixed(1)} KB compressed. The limit is 50 KB.`);
    else if (kb > 15) warnings.push(`${kb.toFixed(1)} KB compressed. Aim for 15 KB so the camera transfer stays quick.`);
    if (!p.sources.length) problems.push('No sources listed.');
    if (n < 5) warnings.push(`Only ${n} questions. Aim for 5 to 10.`);

    const prompts = new Set<string>(), positions = new Map<number, number>();
    let longest = 0;
    p.questions.forEach((q, i) => {
      const name = `Question ${i + 1}`, choices = q.choices.map((c) => c.trim().toLowerCase());
      if (prompts.has(q.prompt.trim().toLowerCase())) problems.push(`${name} repeats an earlier question.`);
      prompts.add(q.prompt.trim().toLowerCase());
      if (new Set(choices).size < choices.length) problems.push(`${name} has the same choice twice.`);
      if (choices.some((c) => /^(all|none|both) of (the above|these)/.test(c))) warnings.push(`${name} uses "all" or "none of the above".`);
      if (/\b(NOT|EXCEPT)\b/.test(q.prompt)) warnings.push(`${name} asks what is NOT true. Ask it the other way round.`);
      positions.set(q.answer, (positions.get(q.answer) ?? 0) + 1);
      const others = q.choices.filter((_, c) => c !== q.answer).map((c) => c.length);
      if (q.choices[q.answer]!.length > 1.4 * Math.max(...others) && q.choices[q.answer]!.length > 12) longest++;
    });
    if (n >= 5 && Math.max(...positions.values()) > n * 0.6) warnings.push('Most right answers are in the same position. Spread them out.');
    if (n >= 3 && longest > n / 3) warnings.push(`The right answer is clearly the longest in ${longest} of ${n} questions, which gives it away.`);

    // Counting words only works for languages that put spaces between them.
    if (!/^(zh|ja|th|lo|km|my)\b/.test(p.language)) {
      const text = [...p.lesson.map((s) => s.body), ...p.questions.flatMap((q) => [q.prompt, q.explanation])];
      const long = text.flatMap((t) => t.split(/(?<=[.!?؟।])\s+|\n+/)).filter((s) => s.split(/\s+/).length > 25);
      if (long.length) warnings.push(`Sentences over 25 words: ${long.length}. First: "${long[0]!.slice(0, 80)}…"`);
    }
    const unreviewed = p.questions.filter((q) => !q.reviewed).length;
    console.log(`\n${file}: ${p.title}, ${kb.toFixed(1)} KB, ${n} questions, ${unreviewed} still need a person to check them`);
  } else console.log(`\n${file}`);

  for (const m of problems) console.log(`  PROBLEM  ${m}`);
  for (const m of warnings) console.log(`  WARNING  ${m}`);
  if (!problems.length && !warnings.length) console.log('  No problems found.');
  if (problems.length) process.exitCode = 1;
}
