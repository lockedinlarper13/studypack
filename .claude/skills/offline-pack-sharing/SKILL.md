---
name: "offline-pack-sharing"
description: "Use when building, testing or debugging the offline study app: study packs, install and offline loading, phone storage, or passing packs between phones by animated QR code."
---

# Offline pack sharing

The app is an installable website (React, TypeScript, Vite, vite-plugin-pwa, Dexie, Zod) with no server and no accounts. One student downloads a small study pack, then passes it to classmates phone to phone with no internet. If the repository has a CLAUDE.md, read it first; it wins over this file.

## Order of work

Prove the risky parts first, on real phones:

1. App opens in airplane mode on one Android and one iPhone.
2. A 10 KB test file crosses between two phones by QR.
3. Only then build packs, quiz and polish.

## Offline loading

- Let vite-plugin-pwa generate the service worker. Do not also hand-write `sw.js`; two service workers will fight.
- Precache every script, style, font and icon. No CDN requests.
- Show an "update ready" prompt instead of silently reloading in the middle of a quiz.
- A cache-first worker without versioned files or old-cache cleanup serves stale code forever. After each deploy, test the upgrade from the previous version.
- iPhone: use `display: standalone`. There is no `beforeinstallprompt`, so show written Add to Home Screen steps.
- iPhone: the installed app does not share storage with Safari. Ask users to install BEFORE they download packs.
- The installed app needs one online launch to fill its own storage. Show "Ready for offline" only once caching has finished.

## Packs

- JSON with: format version, id, title, language, subject, lesson text, questions, answers, explanations, sources, reviewed flag.
- Validate with one Zod schema for bundled, downloaded and received packs.
- Compress with a small bundled library such as fflate, so older phones behave the same.
- Target under 50 KB compressed. Fail the build above that.
- Exclude questions with `reviewed: false` from release builds. Only a person sets the flag to true.

## QR transfer

Sender:

1. Compress the pack and compute its SHA-256.
2. Pick a random transfer id and split the bytes into chunks. Start near 300 to 600 bytes and tune by measuring.
3. Each QR holds: protocol version, transfer id, chunk index, chunk total, data. Repeat the full hash and size in a header frame throughout the loop.
4. Encode so the reader returns exact bytes. If a decoder corrupts binary data, use Base45 with alphanumeric mode.
5. Loop at about 5 to 10 codes a second to start. Keep the code large, black on white, with a quiet border.

Receiver:

1. Needs HTTPS and camera permission. Request the rear camera and `playsinline` video.
2. Use BarcodeDetector where it exists, with a bundled decoder such as jsQR as fallback. Do not assume iPhone support. Decode in a worker.
3. Lock to the first transfer id. Ignore duplicates and frames from other transfers.
4. Show chunks received out of total.
5. When complete, check in this order: size, hash, decompressed size cap, schema. Then save in one database transaction.
6. Stop the camera on success, cancel, or leaving the screen.

A hash catches transfer errors. It does not prove who made the pack.

Start with the plain loop. If the last few chunks are what takes the time, add fountain coding and credit the library or project used.

## Safety and access

- Received packs are untrusted. Render plain text only, with no HTML and no clickable links.
- Cap chunk count, compressed size and decompressed size before allocating memory.
- Moving codes flash. Warn first, never start automatically, and give pause and slower options.
- Always offer sharing the pack as a file for people who cannot use the camera method.
- Collect no names, emails or analytics.

## Tests

Automated: round trip, missing, duplicated, shuffled and corrupted chunks, mixed transfers, oversized packs, invalid schema, reload while offline.

On real phones, log each attempt in `docs/transfer-tests.csv`: date, sender, receiver, pack bytes, seconds, success, lighting. Run at least 10 attempts per phone pair and include a cheap Android phone. Pass mark: 9 of 10.

Desktop browser tests cannot prove that camera transfer works. Never report it as working until a person has tested it on two phones, and never invent results.

## Before saying a task is done

- Type check, tests and production build pass.
- State what was tested, what was not, and what a person must try on a phone.
- Explain the change in plain language.