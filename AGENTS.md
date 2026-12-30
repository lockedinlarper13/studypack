# Rules for AI coding tools

Two people work on this project with different AI tools, so everyone follows the same rules.

1. Read `CLAUDE.md` first. Its rules apply to every tool, not only Claude.
2. Read `docs/for-the-front-end.md` before touching a screen, and `docs/backend-design.md` before
   touching anything else.
3. Read `docs/decisions.md`. It holds the newest team decisions, and wins over older pages.

## Who owns what

- **Front end:** `src/App.tsx`, `src/screens/`, `src/style.css`
- **Back end:** everything else in `src/`, plus `content/`, `scripts/` and `tests/`

Stay inside the half your person owns. If the job needs a change in the other half, stop and tell them
what to ask their teammate for. Screens import from `src/engine.ts` only.

## Skills

Skills are instruction files in `.claude/skills/`. Claude finds them by itself. In any other tool, open
`.claude/skills/<name>/SKILL.md` and read it before starting that kind of job. If a skill disagrees with
`CLAUDE.md` or this page, the skill loses.

| Job | Skill |
|---|---|
| Lessons, questions, translations | `study-pack-writing` |
| Words on screens and in lessons | `plain-language-design` |
| Offline loading, storage, moving QR codes, phone tests | `offline-pack-sharing` |
| Designing a screen | `frontend-design`, then check it with `web-design-guidelines` |
| Polishing a screen that already works | `better-ui` |
| Adding movement to a screen | `animate`, in plain CSS, because a motion library is a new package |
| Planning a new feature with your person | `interview`, but save the plan in `docs/` |
| Explaining something technical | `ste` |
| Handing a job to Codex, or getting its review | `codex`, only when your person asks |
| Marking up a screen with comments | `agentation`, only if your person agrees to its package (it is written for Next.js, and we use Vite) |
| Tests in a real browser | `playwright-best-practices` (our tests are plain scripts in `tests/e2e/`, not its test runner) |
| Tests for anything that packs and unpacks data | `property-based-testing` (ask before adding its library) |
| New code or a bug | `test-driven-development`, `systematic-debugging` |
| Before saying a job is done | `verification-before-completion` |
| Scoring, judge questions, demo video, submission | `hackathon-judge` |
| Turning the website into a phone app | `capacitor-app-creation`, only after the website is finished |

## Working in Git

- Start from the newest `main`, on a new branch named after the job. Never commit straight to `main`.
- Do not commit, push or merge unless your person asks.
- Before saying a job is done, run `npm test` and `npm run build`, and report what was not tested.
- Never change `"reviewed"` to true. Only a person does that.
