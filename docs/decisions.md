# Team decisions, December 30, 2026

These win over older pages where they disagree.

**Goal for tonight:** the front end and back end both working, on the live website.

## Packs
- Our packs are **examples**. Most packs will be made by students from their own class material.
- Any curriculum should fit. A pack can say which curriculum and class it is for, and students find and
  download the ones for their class. Name a curriculum only after checking its official page.
- AI writes our example packs and checks them against their sources. They are published without waiting for a
  person, and the app **says so on the pack**: "Written with AI. Not checked by a teacher yet."
- `"reviewed"` still means a person checked the question. AI never sets it to true. When every question in a
  pack is reviewed, the label goes away.

## First visit
- One example pack comes with the app, so a new student never sees an empty screen and always has something to
  pass on.

## Making a pack
- A student types or pastes their own lesson and questions, and gets a pack on their phone. No internet, account
  or AI is needed. They share it like any other pack, by moving QR code or as a file.
- A pack made by a student reaches others from phone to phone. Public upload is planned: see "The public library".
- Packs made by students are labelled as made by a student. Store no names.

## Testing
- One iPhone and a laptop for now. The two-phone test, due January 8, still needs a second phone.
- Testers: classmates first, then a few students with poor internet.

## The public library (decided later on December 30)
What the team wants:
- One public library, organised by curriculum, for students in many countries: AP, IB, and the ones used in India,
  Spain, Italy and more. A student finds their course, downloads its packs once while online, then studies offline.
- We cover the common courses. For anything more unusual, people upload their own pack.
- Supabase and Neon are both being connected as tools for building this.

How we are building it (ours to change):
- **The library stays ordinary files on the website.** Downloading needs no account, and it keeps working if a
  database is asleep. A catalogue lists curriculum, course and packs, so one pack can serve several courses.
- **One database, in Supabase, only for uploads.** Two live copies would drift apart, so Neon is for trying things.
- **Nothing a stranger uploads is public until one of us approves it.** No student accounts, no names stored.
- Studying, making a pack and passing it on still never need the internet.
- Use a curriculum's name only to say what a pack fits. Never copy its text or exam questions, and never suggest
  that its owner approved the pack.

## Practice and the tutor (decided later on December 30)
- An **active recall** mode: the student answers from memory before seeing any choices.
- A **game** mode. No leaderboards or accounts.
- A **tutor that works offline**: the student types an answer, and the app says how close it is and what to go over
  next. First test whether simple matching is good enough, or whether a small model on the phone is worth its
  download. This replaces "no live AI" in `CLAUDE.md` for a model that runs on the phone and sends nothing away.
- Every mode must work without the model, because many students cannot spare the data.

## Languages (decided later on December 30)

- Students choose a language when they first open the app, and can change it in settings.
- The app and our packs are then in that language. Packs are translated ahead of time and shipped as files. Nothing is translated on the phone, so it works offline.
- If a pack has no version in that language, the app offers the English one and says so.
- Spanish, Italian and Hindi come first, then French, Arabic, Swahili and Portuguese.
- AI writes the translations. No native speaker has checked them, and we say so.
- A pack a student made stays in the language it was written in.

## Later
- **A tutor you can chat with.** Bigger than checking an answer, and a much bigger download. Look at it once
  everything above works.
