# Clackworks (Reddit Game of the Day 2026)

Devvit Web 0.15.6 app `clackworks-daily`. The game runs inside the daily shell; read `docs/DAILY-SHELL.md` first, and `docs/CLACKWORKS-NOTES.md` for the rules.

## Status

Done. Live as version 0.0.5 of `clackworks-daily` on r/clackworks_daily_dev (day 1 post: https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb). Gate green (166,101 rules checks, Vitest 30, Playwright 129). Submission copy in `docs/SUBMISSION.md`, images and video in `docs/media/`. Upload, install and push happen only on request.

## Gate

`npm run gate` (Clackworks e2e port 4334, set in `playwright.config.ts`): game rules (`tests/game/clackworks.test.cjs`), Vitest, `tsc --build`, ESLint, `vite build`, Playwright (`tests/e2e`: `day.spec.ts` at 390x512 and 320 wide, and `fit.spec.ts`, the fit matrix below; /api mocked). Screenshots land in `test-results/shots/` (Playwright empties that folder at the start of every run).

## Rules

- Never `devvit publish`. Install only on the private test subreddit. Never touch any public subreddit or the ukiyo ones.
- Run devvit through `npm --prefix <abs repo> run upload` / `run install-sub -- <sub>`; check `devvit.json` name first.
- Never `pkill` by name: stop only the process you started, by its own PID. Another game's agent shares this machine.
- Technical errors go to the console; with /api down the game plays from local state.

## The game in one paragraph

Marbles drop one at a time; before each drop any loose flipper may be tipped; a marble that lands in the wrong cup goes back and the flippers stay as set; score = flips (par is exact, found by search; at Medium and Hard the cheapest-per-marble line must miss par, so look-ahead is needed); three levels by marbles (3, 4, 5), each its own machine, result, record and `variant` ("3", "4", "5") to /api/done; Practice is an earlier day only. Rules: `public/game/logic.js`. Page: `public/game/ui.js` (levels screen, play, result). Shell seam: `src/client/game/game.ts` (`window.ClackHost` in, `window.ClackUI.stats(variant, stats)` out).

## Gotchas (with causes)

- The repo is `"type": "module"`, so `require()` of `public/game/*.js` loses `module.exports`; the game test runs them with `vm`.
- The result shows only real numbers: bars of the real marks at this level (`Par`, `Near`, `Over`), a two-line caption and the key. The prototype's sample players are gone.
- Today's moves are kept per level as `today:clackworks:<marbles>` = `{ day, a: "d,3,d,..." }` (d = drop, a number = flipper) plus `last:clackworks`, after every move (`keepMove`, `loadToday`, `replay` in `ui.js`). A reload replays them: the level touched last opens (result if finished, mid-play if not); the other levels are in the picker. Only today's day is kept, never a practice day.
- Next day is gone. The result's main key is `Levels`; the picker's is `Practice` / `Today`. Practice shows an earlier day (`S.pday`), never a later one, and is never reported (the bridge only reports today's day). On the first day Practice is hidden.
- The win show does not replay marbles. The old replay (`lap`) ran marbles 93 ms apart, less than the 140 ms a flipper takes to turn, so the top flipper fluttered. A test pins that no flipper turns faster than it can and none moves after the last landing.
- The fit matrix (`tests/e2e/fit.ts`, `fit.spec.ts`): 13 window sizes at pixel ratios 1, 2, 3, every screen. It measures the text itself (the glyphs' ink from canvas metrics placed on the range's baseline, inside the nearest painted box and the frame; no scrolling across; every button inside the window; the page cannot be scrolled), and a self-test proves it can fail. The first strict version flagged tight line-heights (the font's line gap hangs below the box, not text running out), so vertical fit is judged on ink.
- `html, body { overflow: clip }` and the wall backdrop are in `style.css`, not core.css: with `hidden`, Playwright's scrollIntoView (and a focus) scrolled the page and moved the scaled frame off the window.
- The e2e overflow check waits for finite animations to end: a tapped plank pops to 1.03 scale for ~100 ms and sits up to 3 px outside its footer.
- A result ignores taps for 320 ms (`S.lock`) so the tap that skipped the show cannot press what appears under it; tests wait 450 ms.
- `ui.js` calls `host()` lazily: at boot `window.ClackHost` does not exist yet (the shell mounts after the scripts run), and the shell's replayed finishes arrive later through `ClackUI.stats`.
- Do not name a CSS class `.pips` for the picker: the result already has one (the level cards use `.lvpips`).
- Each game has its own e2e port with `reuseExistingServer: false`; a busy port fails loudly.
- The first `devvit upload` of a new app needs the owner to create it in a browser.
- `maxScore` is 40 in `src/shared/game.ts`: the reported score is `min(flips, 40)`.
- Core reads `location.hash` once: the bridge uses `history.replaceState`, never `location.hash =`.
- localStorage is wiped on each app version, so the record lives in Redis (`POST /api/store`, capped at 16 KB).

## Promo video

`npm run video` (build, `video:capture`, `video:make`; set `VIDEO_PORT=4345` so it does not meet another game's capture) writes `docs/media/demo.mp4` (1920x1080, 30 fps, H.264 + AAC, about 56 s, -14.3 LUFS), `YOUTUBE.md` and `CREDITS.md`. The pipeline is Stud Swap's (see its CLAUDE.md). Ours: `tests/e2e/video/video.config.ts` (the beats: the real day 1 machine at Medium, then a jump cut to the win at Hard), `stage.html` (dark walnut feed, coral glow, Chelsea Market and Sniglet), and `tools/make-video.mjs` with the `clockwork` score (marimba over a soft clock tick, minor, 100 bpm). Two additions to the generic files: `h.logAt` and the sounds of a marble are placed from the game's own DOM changes (a flipper turning, a badge changing), observed in the game with the capture's clock, so they land on the frame that shows them; and a small white block is flashed at the start, inside the Hard jump cut and at the end (all cut out of the video) to measure the screencast lag (about 30 to 60 ms) per moment, which `make-video` interpolates and adds to every sound. The 4 k page is slow to capture: the same script took 56 to 106 s of raw time depending on machine load, so check the duration (55 to 70 s).
