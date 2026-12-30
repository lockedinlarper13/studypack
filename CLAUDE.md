# Offline study app (Cosmo Hacks 2026)

## What we are building
An installable website (PWA) that lets students study with no internet.
Core idea: one student downloads a small text study pack once, then passes it to
classmates phone to phone using animated QR codes. No server, no accounts.

Deadline: January 18, 2027, 5:00 PM Eastern. Feature freeze: January 12.

## Core features, in priority order
1. App opens in airplane mode after the first visit
2. Study packs: short lesson + quiz, under 50 KB compressed, size shown before download
3. Quiz with instant marking, explanations, and missed questions returning later
4. Pack sharing by animated QR codes
5. Data meter: data used, and data saved by sharing

Do not add accounts, chat, leaderboards, video, cloud sync, analytics or live AI.
If asked for one of these, point to this list first.

## Stack
React + TypeScript (strict) + Vite, vite-plugin-pwa, Dexie (IndexedDB), Zod,
Vitest, Playwright. Static hosting over HTTPS.
Ask before adding a dependency. Say what it adds to the download size.

## Suggested layout
- src/packs/     pack schema, validation, compression
- src/storage/   Dexie database
- src/quiz/      marking and review scheduling (pure functions)
- src/share/     chunking, QR sender, QR receiver
- src/screens/   interface
- public/packs/  pack files
- tests/

## Rules that must hold
- Every core feature works in airplane mode. No CDN fonts, scripts or images.
- Treat every received pack as untrusted: validate with Zod, cap its size
  (including after decompression), verify its SHA-256 hash, render as plain text.
  Never use innerHTML or run pack content.
- The hash detects transfer errors. It does not prove who made the pack.
- Store no names, emails or identifiers. Progress stays on the device.
- iPhone: manifest display must be "standalone". Home screen apps do not share
  storage with Safari, so prompt users to install BEFORE downloading packs.
- Request persistent storage, and handle refusal and full storage gracefully.
- Usable at 320 px wide, by keyboard, and with a screen reader.
- Moving QR codes flash. Warn before starting, keep a pause button, and offer
  file sharing as an alternative.

## Sharing design
Compress -> split into chunks -> each QR holds transfer id, index, total, data ->
loop -> receiver collects in any order -> verify hash -> validate -> save.
Start with a simple loop. Add fountain codes only if measurements show a need.
If real-phone success is below 9 in 10 on January 8, switch to file sharing.

## Content
Never invent facts, sources or test results. Mark AI-drafted questions
`"reviewed": false`. Only a human changes that flag.
The release includes unreviewed questions, and labels the pack "Written with AI.
Not checked by a teacher yet." Changed December 30, 2026: see docs/decisions.md.

## How to work with us
- Two people share this repository. AGENTS.md says who owns which files. Stay in your half.
- Plan first for anything touching more than one file. Keep changes small.
- Add tests for logic. Run type check and tests before saying something is done.
- Say plainly what was not tested, especially on real phones.
- After each feature, explain it in plain language, then ask us two questions a
  judge might ask. We must be able to explain all of this code.
- Do not commit or push unless asked.
