# Clackworks (Reddit Game of the Day 2026)

Devvit Web 0.15.6 app `clackworks-daily`. The prototype game runs inside the daily shell; read `docs/DAILY-SHELL.md` first.

## Gate

`npm run gate` (Clackworks e2e port 4334, set in `playwright.config.ts`): game rules (`tests/game/clackworks.test.cjs`), Vitest, `tsc --build`, ESLint, `vite build`, Playwright (`tests/e2e`, 390x512 and 320 wide, /api mocked). Screenshots land in `test-results/shots/`.

## Rules

- Never `devvit publish`. Install only on the private test subreddit. Never touch any public subreddit or the ukiyo ones.
- Run devvit through `npm --prefix <abs repo> run upload` / `run install-sub -- <sub>`; check `devvit.json` name first.
- `public/game/*` is the prototype: change it only for the shell contract (the `share` field in the done report).
- Technical errors go to the console; with /api down the game plays from local state.

## Gotchas (with causes)

- The repo is `"type": "module"`, so `require()` of `public/game/*.js` loses `module.exports`; the game test runs them with `vm`.
- The result screen shows the real numbers: bars of real mark counts, a two-line caption and the Share key (`src/client/game/game.ts` talks to `window.ClackUI` in `public/game/ui.js`). The prototype's sample players and shared screen are gone from the page; `L.crowd`, `L.bars`, `L.shared` and the ring/leader pieces in `art.js` are unused but still tested.
- Today's moves are kept in the record as `today:clackworks` ({day, acts}) after every move (`keepMove`, `keptGame`, `reopen` in `ui.js`); a reload replays them: a finished day opens on its result, a part-played one resumes. Only today's day is kept, never a replay of another.
- The e2e overflow check waits for finite animations to end: a tapped plank pops to 1.03 scale for ~100 ms and sits up to 3 px outside its footer (the old `main: Next day` flake, measured with a probe).
- Next day is gone: the end screen offers `Practice` (an earlier day, round again, labeled "#N · Practice", "Practice" at 320) and never a later day, which would spoil tomorrow's post; on the first day it reads a dull `Tomorrow`. Practice days are not reported (the bridge only reports today's day) and not kept.
- The page's self-test (`#demo=selftest` on a later day) fails its first step inside the shell because `body.booting` hides the frame; to run it, inject `body.booting #frame{visibility:visible !important}` (it passes with the clock on day 5).
- `ui.js` already had a `restore(an)` (animations): the reload function is `reopen`. A same-name function silently overrode it once.
- Day 1 sends one marble per tap; the e2e plays day 3 (mocked init, or a fixed clock offline).
- Each game has its own e2e port with `reuseExistingServer: false`; stop any leftover `serve.mjs` before running e2e.
- The first `devvit upload` of a new app needs the owner to create it in a browser.
- Lost score is 7 (`FAIL_SCORE`), so `maxScore` is 7 in `src/shared/game.ts`.
- Core reads `location.hash` once: the bridge uses `history.replaceState`, never `location.hash =`.
- localStorage is wiped on each app version, so the record lives in Redis (`POST /api/store`).
