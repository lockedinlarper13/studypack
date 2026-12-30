# Rules for AI coding tools

Two people work on this project with different AI tools, so everyone follows the same rules.

1. Read `CLAUDE.md` first. Its rules apply to every tool, not only Claude.
2. Read `docs/for-the-front-end.md` before touching a screen, and `docs/backend-design.md` before
   touching anything else.

## Who owns what

- **Front end:** `src/App.tsx`, `src/screens/`, `src/style.css`
- **Back end:** everything else in `src/`, plus `content/`, `scripts/` and `tests/`

Stay inside the half your person owns. If the job needs a change in the other half, stop and tell them
what to ask their teammate for. Screens import from `src/engine.ts` only.

## Working in Git

- Start from the newest `main`, on a new branch named after the job. Never commit straight to `main`.
- Do not commit, push or merge unless your person asks.
- Before saying a job is done, run `npm test` and `npm run build`, and report what was not tested.
- Never change `"reviewed"` to true. Only a person does that.
