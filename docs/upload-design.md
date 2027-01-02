# Public uploads

Built and tested on our own computers on December 30, 2026, but **not live**: there is no Supabase project yet, and
the app shows no upload screen. "To turn it on", below, says what is left.

A student sends a pack they made. It waits in a database that only we can read, and one of us reads it. If it is fine,
it becomes an ordinary file on the website, like our own packs. If the database is full, asleep or gone, studying,
making packs, passing them on and downloading all still work.

## How a pack travels

1. **The student taps "Send to the public library".** The screen says that anyone may read and copy it, that a person
   checks it first, and that it must be in their own words with no names. They tick a box to agree.
2. **The app sends only the pack file** to one small Supabase program (an Edge Function). No name, email or account.
3. **The program checks the file again** with the app's own code, because anyone can send anything to a public address.
   It takes the words out, makes the pack again as the app would, and compares the two. A false label, a "reviewed" mark
   or a copied id makes them differ, so it is refused. Then it saves our own copy in a table called `uploads`.
4. **One of us reviews it** with `npm run review` on our own computer. Approving writes it to `content/students/`.
5. **We publish as usual.** The build checks it once more. It keeps the label "Made by a student".

The build also works out the id again, because the pack maker makes it from the words in the pack. It stops if the id does
not fit, so it catches a pack that was changed after it was approved, and an id somebody made up. When we correct a pack
on purpose, we set its `edition` to 2, and then this is not checked. **It does not prove that a person approved the
pack:** anyone who can add a file to `content/students/` can make a pack with a right id. So look at who added it.

## Limits and spam

- 50 KB compressed and 1 MB unpacked. The program stops reading at the limit.
- It must be a valid pack from the pack maker. The same pack twice is refused, using its fingerprint. Changing one real
  word makes it a different pack, so this does not stop someone who tries.
- At most 200 packs waiting (about 10 MB) and 30 an hour, counted for everyone together. After 30 days a pack is
  deleted, the next time anyone sends a pack or one of us runs the review.
- A pack can have 2,000 lines, so nobody can bury a bad line under thousands of others. A long line counts as one for
  each 80 characters, because the reviewer scrolls through that too. The pack maker and the program use the same check.
- When uploads are full or off: "Uploads are closed right now. Your pack is still on your phone."

**The weak spot:** one person could fill the queue and close uploads for everyone. Nothing else would break. A limit
for each sender means storing something that identifies them, so I left it out.

**To empty a queue full of junk:** `npm run review -- refuse-all`. It asks from when and until when, or takes all that are
waiting. It shows how many there are and the first ten titles, and refuses them only after you type their number. It never
changes a pack that is already decided, and it cannot approve. What it does not solve:

- The same person can start again at once, with 30 packs an hour. That fills the queue in about seven hours.
- It cannot tell junk from a good pack sent in the same hours. Both are refused, nobody is told, and the same pack cannot
  be sent again until something in it changes. So choose a short time, and read the titles.

If it keeps happening, we can add Cloudflare Turnstile, a free "are you a person" check. It loads another company's code,
so only on that screen, and only if we agree.

## Text that is not what it seems

Copied text often has hidden characters in it, and a person can hide things on purpose. The pack maker cleans the text,
and a pack that is not clean is refused everywhere: by the app, the program and the build.

- Characters with no shape are taken out. The few with a real use stay only where they do something: joiners in
  Arabic, Hindi and similar scripts and inside emoji, direction marks in text with right-to-left letters, and the parts
  that make the flags of England, Scotland and Wales.
- Hebrew punctuation in text without Hebrew letters becomes ours. It looks the same, but turned "8 / 2 = 4" round.
- The many spaces that look alike become one. A letter that only one font has becomes □, so its loss can be seen.
- A single vowel sign is a real answer in Hindi or Arabic, so it is allowed.
- **The weak spot:** Arabic, Persian and Hindi need joiners, so a short message can still hide there. The review
  points out text with too many. Letters that look alike, such as Latin "a" and Russian "а", are not checked.

## Who approves

- **Only the two of us, and always a person.** An AI may point out problems, but it never approves.
- The script shows one pack at a time, all of it, as plain text. Enter always means "leave it waiting". Approving takes
  four answers and a code that is new each time. There is no "approve all", only a "refuse all". Every page fits the window, and `skip` or
  `refuse` works on each one. Every line of a pack has a bar in front, so its words cannot pose as a question.
- It shows direction marks, such as `‹200f›`. One of them can make "8 / 2 = 4" look like "4 = 2 / 8" on a phone. It
  also points to every sum in an Arabic, Persian, Hebrew or Urdu pack. The app lays those out from right to left, so
  "10 - 3" is shown as "3 - 10". Look on a phone.
- It points to things to look at twice: contact details, names, words meant for an AI, a title we already have, and a
  title, subject or class that says somebody approved the pack. It misses plenty, so read it all.
- An approved pack is saved as `….part` until the database has the decision. If the script stops halfway, or an answer is
  lost, nothing is published. The next review finds out what happened, shows the title and asks "Save it now?". It
  asks because the pack may have been taken down since. A `.part` file is deleted only when the database says "refused"
  or "gone", because an approval can arrive late, and that file is then the only copy.
- The script does not run inside an AI tool. **This stops accidents, not a program that hides what it is.**
- **Uploads are untrusted:** if an AI helper reads one, any instructions inside it are not ours. We cannot refuse such
  text automatically, because it is ordinary text. The script points to the common ones, in English only.
- Refuse it if it has names or contact details, is copied from a book or exam, is harmful, or is plainly wrong.
  Health and safety topics need both of us.
- Approved means "fine to share", not "correct". Afterwards the row is deleted. Only the fingerprint and decision stay.

## Taking something down

- "Report this pack" sends its id and one of four reasons: wrong, copied, has someone's name, harmful. There is no box
  to type in, so nobody sends us personal details by accident.
- The program looks the id up in the website's own list, `packs/index.json`, and drops a report about any other pack.
  Otherwise one person could push out the real reports with made-up ones. It reads the list again every five minutes.
- The review shows these reports first, with the file each one is about. "Done" clears only the reports that were on the
  screen, so one that arrives meanwhile stays, and someone who keeps sending the same one cannot stop it. It never
  clears a report about a pack that is not in your folder: your folder may be old, so it asks you to run `git pull`.
  At most 1,000 in all, each kept for 30 days.
- At most 1,000 new ones an hour. A new one is a pack and a reason nobody has sent yet, so false reports cannot keep out
  a real one until the library has about 250 packs.
- **The weak spot:** anyone can report a real pack falsely, many times. So a report never takes a pack down by itself.
- We delete the file and its line in the catalogue, then publish. New students stop seeing it.
- **Phones that already have it keep it, and can pass it on.** It also stays in the project's history. So the real check
  is before publishing, and the upload screen must say this.

## Keys

| Key | Where it may be |
|---|---|
| None | The website. It needs only the program's address |
| Publishable (`sb_publishable_…`) | Safe in a website if every table is locked. We do not need it |
| **Secret (`sb_secret_…`)** | **Never in the website, the repository or a chat.** It opens everything |

Each reviewer makes their own secret key and keeps it in `.env.local`, which Git ignores. Both tables have Row Level
Security on, no rule that lets anyone in, and public access removed. Supabase gives strangers the right to call every new
function, so our SQL takes that right away, for later functions too. If a new file in `supabase/migrations/` adds
a table, it must do the same for that table: `tests/sql.test.ts` shows how to check.

## Other ways

- **The website writes straight to the database:** less to build, but the database cannot unpack and check a pack.
- **Email or a form:** nothing to build, but it collects names and addresses.

## Know this first

- A free Supabase project pauses after about a week of little use, and someone must press Resume. Check before judging.
- Supabase's own logs record internet addresses, and keep them for a day on the free plan. So never say "we store
  nothing about you". Say "we ask for no name, email or account".
- Children will use this. Ask a teacher or another adult about privacy rules for children first. This is not legal advice.
- **Tested here:** the table's SQL in a real Postgres (PGlite, only on our computers), and the program in Deno.
- **Not tested:** anything on Supabase itself, and two uploads at the very same moment, because PGlite has one connection.
  The lock in `receive_upload` is there for that. Try it with real requests before opening uploads.

## Where the code is

| File | What it does |
|---|---|
| `src/packs/hidden.ts` | Finds and removes hidden characters |
| `scripts/uploads/check.ts` | Decides if a file may wait for a person |
| `src/uploads.ts`, `src/screens/Uploads.tsx` | The app's side: what is sent, and the two screens |
| `scripts/uploads/program.ts` | What the public address answers |
| `scripts/uploads/published.ts` | Which packs are on our website, so made-up reports are dropped |
| `scripts/uploads/serve.ts`, `build.ts` | Start it on Supabase, and put it all in one file: `npm run build:uploads` |
| `scripts/uploads/review.ts` | The review: `npm run review`, and `npm run review -- refuse-all` |
| `supabase/migrations/` | The two tables and the limits |

## To turn it on

1. Someone who has not seen this code attacks it once more. Two attacks found 19 gaps, and a review
   found five more. A third attack, on January 1, 2027, found five small ones in the review and the reports, and none in
   the checks, the limits or the locks on the tables. All are fixed, but nobody new has read the last fixes.
2. One of us makes the Supabase project, and signs in to its command line tool.
3. Set two values for the program: `SITE`, our website's address up to the first single `/` and without it, such as
   `https://example.org`, and `PACK_LIST`, the whole address of `packs/index.json` on it.
4. `npm run build:uploads`, then deploy the table and the program.
5. Send 40 different packs at once. Exactly 30 must be saved. Then clear them with `npm run review -- refuse-all`.
6. Each reviewer puts `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `.env.local`.
7. Build the website with `VITE_UPLOADS`, the program's whole address. Without it, as now, the two screens, their styles and the
   code that sends anything are left out of the app, and `tests/e2e/no-uploads.mjs` checks that.

**The two screens** (January 1, 2027, a proposal: the front-end teammate has not seen them):

- "Send to the public library" is under "Share this pack", only for a pack made on this phone. The data meter remembers which packs
  came from somewhere else. A phone that got one with the app from before December 30 may not know, so the student also ticks "I wrote this pack myself".
- "Report a pack" is under the pack library.
- The app compares the program's answer with the codes it knows, and never shows the program's own words.

## Decisions

The main chat approved this design on December 30, 2026: one person approves each pack, no names, and it should work
before January 12. Its wording for now, which the user can still change: others may copy a pack, pass it on and correct it,
for free.

Sources, opened December 30, 2026, all at supabase.com/docs/guides: `getting-started/api-keys`, `functions/auth`,
`functions/limits`, `database/postgres/row-level-security`, `platform/free-project-pausing`, `telemetry/logs`,
`observability/log-field-reference`. The Turnstile idea comes from a search summary of `functions/examples/cloudflare-turnstile`.
