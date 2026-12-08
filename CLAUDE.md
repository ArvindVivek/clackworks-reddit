# Clackworks (Reddit Game of the Day 2026)

Devvit Web 0.15.6 app `clackworks-daily`. The prototype game runs inside the daily shell; read `docs/DAILY-SHELL.md` first.

## Gate

`npm run gate` (set `E2E_PORT=4531`): game rules (`tests/game/clackworks.test.cjs`), Vitest, `tsc --build`, ESLint, `vite build`, Playwright (`tests/e2e`, 390x512 and 320 wide, /api mocked). Screenshots land in `test-results/shots/`.

## Rules

- Never `devvit publish`. Install only on the private test subreddit. Never touch any public subreddit or the ukiyo ones.
- Run devvit through `npm --prefix <abs repo> run upload` / `run install-sub -- <sub>`; check `devvit.json` name first.
- `public/game/*` is the prototype: change it only for the shell contract (the `share` field in the done report).
- Technical errors go to the console; with /api down the game plays from local state.

## Gotchas (with causes)

- The repo is `"type": "module"`, so `require()` of `public/game/*.js` loses `module.exports`; the game test runs them with `vm`.
- The result screen has no free pixel (the bars fill it), so the stats line and Share button sit on the shared screen (`src/client/game/game.ts`).
- Day 1 sends one marble per tap; the e2e plays day 3 (mocked init, or a fixed clock offline).
- Lost score is 7 (`FAIL_SCORE`), so `maxScore` is 7 in `src/shared/game.ts`.
- Core reads `location.hash` once: the bridge uses `history.replaceState`, never `location.hash =`.
- localStorage is wiped on each app version, so the record lives in Redis (`POST /api/store`).
