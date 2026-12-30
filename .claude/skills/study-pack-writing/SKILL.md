---
name: study-pack-writing
description: "Use when writing, translating, correcting or reviewing a study pack for this app: lessons, quiz questions, wrong answers, explanations, sources, or any JSON file in content/."
---

# Writing study packs

A pack is one short lesson and a quiz, saved as JSON in `content/`. The reader may be on an old phone, reading in
a second language, with no teacher and no internet to look anything up. The pack has to be right and clear
on its own.

## Before writing

Ask the team for anything missing: subject, one thing the student should be able to do afterwards, age range,
language, and **the sources to use**. Do not start from memory. If there is no source, ask for one.

## Steps

1. Read the sources. List the facts the lesson needs, each with where it came from.
2. Write the lesson from that list only.
3. Write the questions from the lesson only.
4. Run the checker and fix what it finds.
5. Give the team the review list below. Leave every `"reviewed"` as `false`.

## Lesson

- 3 to 6 sections. Each has one idea, a heading that says what it teaches, and a worked example.
- Sentences of 20 words or fewer. Explain a new word the first time it appears.
- Use blank lines between steps. The app shows plain text only: no Markdown, links or pictures.
- Examples should make sense anywhere. Avoid local money, sports, holidays, foods and school systems unless the
  lesson is about them. Use metric units, and names from more than one part of the world.

## Questions

- 5 to 10 a pack. Each tests something the lesson taught, not a tiny detail.
- Three choices is usually enough: one right answer and two believable wrong ones. Add a fourth only if it is
  just as believable.
- Build each wrong answer from a real mistake, such as forgetting to carry, or mixing up two similar words. A
  silly answer teaches nothing.
- Keep choices alike in length and style. The right answer must not stand out.
- Spread the right answer across positions. The app shows choices in the order written.
- Do not use "all of the above", "none of the above", trick wording, or "which is NOT".
- The explanation says why the right answer is right and, when it helps, why the tempting one is wrong. It
  must make sense to someone who just got it wrong.

## Format

`src/packs/pack.ts` is the real definition. `content/sample-sums.json` is a working example.

- `id`: lowercase letters, numbers and hyphens. Never reuse one for a different pack.
- `language`: a standard code such as `en`, `es`, `pt-BR` or `ar`. One language per pack.
- `edition`: 1 for a new pack. Add 1 for every correction after release.
- `answer`: counts from 0, so the first choice is 0.
- `sources`: enough for a person to find each one, such as title, author and page or address.

## Check it

```
node .claude/skills/study-pack-writing/scripts/check-pack.ts content/your-pack.json
```

Problems must be fixed. Warnings need a look: fix them, or be able to say why not. The checker cannot tell
whether a fact is true.

## Translating

Translate the meaning, not word by word, and give the translation its own `id` ending in the language, such as
`cells-es`. Someone who reads that language well has to review it. If nobody on the team does, say so and do
not present it as finished.

## Review list for people

Give this to the reviewer with the pack:

1. Open each source. Does it exist, and does it say this?
2. Answer every question without looking. Is exactly one choice right?
3. Does each explanation make sense on its own?
4. Would a student in another country understand the examples?
5. Only then change that question's `"reviewed"` to `true`.

## Never

- Invent a fact, number, quote or source.
- Set `"reviewed"` to `true`. Only a person does that.
- Copy text from a textbook or website. Write it fresh and list the source.

## Why these rules

Three choices: Rodriguez (2005), a review of 27 studies, found three options work best in most settings. The
advice on wording and believable wrong answers follows Haladyna, Downing and Rodriguez (2002).
