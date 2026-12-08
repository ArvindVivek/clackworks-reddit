# The daily shell

A Devvit Web app (0.15.x) that turns one Game of the Day prototype into a daily Reddit post: one puzzle per day for everyone, the record kept per Reddit account, community stats on the end screen, and sharing the result as a comment. Birdsong is the first game on it. stud-swap, stopgap and clackworks copy it.

The prototype runs unchanged. The shell feeds it a day through the page address, seeds and saves `Core.store`, and listens to `Core.report`. The game never calls the server itself.

## How a post loads

1. Reddit opens `index.html` inline in the post (390 x 512, the `tall` height, which is the default). The game is the entry: there is no splash, because the prototypes are drawn for exactly this frame. Under 364 px of width Core switches to its 320 layout.
2. `src/client/shell/bridge.ts` (the page's only script, built by Vite, no inline script anywhere) asks `GET /api/init` with a 2.5 s limit. If that fails it plays offline from today's Pacific date and local state, and logs the error to the console only.
3. It writes `#day=N&embed=0` onto the address with `history.replaceState` (Core reads the address once and reloads on `hashchange`, so the hash is never assigned). Other options already on the address stay (`tut=0`, `mute=1`).
4. It merges the server's record under the browser's own (`localStorage['gotd-prototypes']`, Core's key) and writes it back before Core reads it.
5. It loads `/core/core.js`, wraps `Core.store` and `Core.report`, then loads the game's scripts in order (`GAME_SCRIPTS`), calls `mountGame(shell, core)`, waits for `Core.ready` and takes the loading spinner away.

## The hooks on Core

| Hook | What the shell does |
|---|---|
| `Core.store.get(k, fallback)` | Answers from the merged record first. |
| `Core.store.set(k, v)` | Saves locally as before, then (logged in, not a demo address) sends the whole record with `POST /api/store`, debounced 800 ms and flushed when the page is hidden. |
| `Core.report('day', { day })` | The first day reported is today's puzzle. A later, different day (Next day, a replay) is not today. |
| `Core.report('done', { score, mark, variant?, share })` | For today's puzzle only: `POST /api/done { day, score, mark, variant? }`, then calls every `onFinish` callback with `{ result, variant, stats, share }`. `share` is the game's own share line (Birdsong: `L.shareLine`). `variant` is optional (a game with several modes a day, like Stud Swap's "3"/"4"/"5"); missing means `""`. Logged out, the result is also kept under `gotd-shell-pending` and sent after the player logs in. |

Demo addresses (`#demo=...`) are never reported or saved.

## The API (`src/shared/api.ts`), frozen

```ts
type Mark = 1 | 2 | 3;                          // 1 lost, 2 solved, 3 solved well
type Stats = {
  players: number;                              // finished this day (in this variant)
  markCounts: { 1: number; 2: number; 3: number };
  beatPct: number;                              // % of the other players the viewer's result beat; 100 when alone; 0 with no result
  streak: number;                               // the viewer's daily streak; 0 logged out
};

GET  /api/init                       -> { day: number; username: string | null; record: Record<string, unknown>; stats: Stats | null }
                                        // stats = today's for the default variant "", or null if the viewer has not played it
GET  /api/stats?day=N&variant=V      -> { stats: Stats }      // day defaults to the post's day, variant to ""
POST /api/store   { record }         -> { ok: true }          // flat JSON object, at most 16 KB; login needed
POST /api/done    { day, score, mark: 1|2|3, variant?: string } -> { stats: Stats }
POST /api/comment { text }           -> { ok: boolean }       // as the user, on the current post; login needed
errors -> { ok: false, code: 'login' | 'bad' | 'conflict' | 'server', error }   // 401, 400, 409, 500
```

Server rules (`src/server/core/daily.ts`, pinned in `tests/unit/server.test.ts`):

- **The day.** Puzzle 1 is 2026-12-08 in Pacific time (`src/shared/day.ts`). A post carries its day in `postData.day`; a post with no valid day, or a day in the future, plays today.
- **Variants.** A free string up to 16 characters of letters, digits, `_` and `-`; the default is `""`. Redis keys for a variant end in `:<variant>`; `""` keeps the plain key.
- **done is idempotent per user+day+variant.** The first result counts (`hSetNX`); later calls return the stats for that first result. The day sent must be the post's day. A logged-out finish gets stats back but is not counted.
- **Ranking.** A result outranks another by mark first, then by score (`lowerScoreIsBetter` flips the score). Ties are not counted as beaten. `beatPct = round(beaten / others * 100)`.
- **Streak.** Counts a day if any variant was finished: up by one if the player finished yesterday, else back to 1; a second variant the same day leaves it as is. It shows as 0 once a whole day is missed.
- **Comments** post the share line as the player (`runAs: 'USER'`, the `SUBMIT_COMMENT` permission), at most 500 characters, after finishing any variant, once per player per day (`409 conflict` after that). If Reddit refuses, the slot is freed so the player can try again.
- **Posts.** The menu item "Post today's {name}" (moderators), the daily scheduler (`2 8 * * *` UTC, just after midnight Pacific) and the install trigger all call `ensureDailyPost`, which makes at most one post per day.
- Day keys expire after 60 days; player records do not.

## What the game's adapter gets (`src/client/shell/types.ts`)

```ts
type Shell = {
  day: number;                                    // today's puzzle number for this post
  username: string | null;
  init: InitResponse | null;                      // null when offline
  onFinish(cb: (f: { result: DayResult; variant: string; stats: Stats | null; share: string | null }) => void): void;
  fetchStats(variant?: string, day?: number): Promise<Stats | null>;   // GET /api/stats; null offline
  shareAsComment(text: string): Promise<'ok' | 'login' | 'already' | 'error'>;
  promptLogin(): void;                            // saves, then opens Reddit's login
};
```

`src/client/game/game.ts` exports `GAME_SCRIPTS` (the game's files under `public/`, in load order) and `mountGame(shell, core)`, which draws the Reddit touches into the game's own end screen:

- one line: "{players} played today · you did better than {beatPct}% · streak {n}" ("You are the first to finish today" when alone);
- a "Share as a comment" button that posts the game's share line;
- logged out, "Log in to keep your streak" in place of the streak, which opens Reddit's login.

With no stats (offline) it draws nothing and the prototype's own end screen stands.

## The files a game swaps in

| File | What it holds |
|---|---|
| `public/game/*` | The prototype's scripts and sheet, copied unchanged except one line (below). |
| `public/assets/...` | The art, sounds and fonts the game reads, at the same paths relative to the page as in the prototype kit. |
| `src/client/index.html` | The prototype's markup. Links `/core/core.css`, the face and the game's sheet from the site root, adds `class="booting"` on `body`, the `#boot` spinner, and the one module script `./shell/bridge.ts`. No inline scripts or styles. |
| `src/client/game/game.ts`, `game.css` | `GAME_SCRIPTS`, `mountGame`: where the stats line, the Share button and the login note go in this game's end screen, in its look. |
| `src/shared/game.ts` | `GAME`, every game-specific name: slug (Redis keys), name, `lowerScoreIsBetter`, `maxScore`, the post title ("{Name} #{day}: {3-6 word hook}"), the text fallback, the menu label and description. |
| `devvit.json` | The app name, plus the menu label and description repeated from `GAME` (static JSON cannot import it; `tests/unit/config.test.ts` fails if they differ). |
| `playwright.config.ts`, `tests/e2e/serve.mjs` | The e2e port, one per game: Birdsong 4331, Stud Swap 4332, Stopgap 4333, Clackworks 4334. |
| `tests/game/*.test.cjs` | The prototype's own `test.js`, with its paths pointed at the new folders. |
| `tests/e2e/day.spec.ts` | How to play one day to the end screen through real taps. |
| `docs/CREDITS.md`, `docs/<GAME>-NOTES.md` | The game's credits and design notes. |

Everything else (`src/client/shell/*`, `src/server/*`, `src/shared/api.ts`, `src/shared/day.ts`, the configs and the unit tests) is the shell and is copied as is.

## Porting a prototype, step by step

1. Copy this repo without `.git`, `node_modules`, `dist`, `test-results`. Run `npm install` (Node 24).
2. Name it: `package.json` name, `devvit.json` name and menu label/description, `src/shared/game.ts` (all fields), and the e2e port in `playwright.config.ts` and `tests/e2e/serve.mjs`.
3. Delete `public/game/*` and the game's assets, then copy the prototype's game files into `public/game/` and the assets it reads into `public/assets/` at matching relative paths (`../assets/x` from the game's folder resolves to `/assets/x`). Copy `core.js` and `core.css` into `public/core/` if the kit's copy changed.
4. Add the share line to the game's done report, the one change to the game: `Core.report('done', { score, mark, share: <the game's share text> })`, plus `variant` if the game has several modes a day. Birdsong's is `public/game/ui.js`, the `state.reported` line.
5. Replace `src/client/index.html` with the prototype's markup: change `../core/core.css` and the face to root paths, drop the prototype's `<script>` tags (the bridge loads them), keep `body class="booting"`, `#boot` and `<script type="module" src="./shell/bridge.ts">`.
6. Write `src/client/game/game.ts`: `GAME_SCRIPTS` in the prototype's script order, and `mountGame`, which lays the stats line, the Share button and the login note over the game's end screen. Look at the end screen at 390 and 320 first and use slots the game already has; keep to its palette and face.
7. Move the prototype's `test.js` to `tests/game/<game>.test.cjs`, point its paths at `public/game`, `src/client/index.html` and `docs/`, and load any script it `require`s with `vm` (the repo is `"type": "module"`). Fix anchors in lockstep; never weaken one. Update `test:game` in `package.json`.
8. Rewrite `playDay` in `tests/e2e/day.spec.ts` for the game, and the expected share text.
9. `npm run gate` (game test, Vitest, types, lint, build, Playwright at 390x512 and 320 wide). Look at the screenshots in `test-results/shots/`.
10. Deploy with the recipe below.

## Deploying (the standard recipe)

Agent shells reset the working directory between commands, so never `cd`: a plain `npx devvit upload` runs in whatever folder the shell is in, and once uploaded another app. Always use `npm --prefix "<repo>"`, which runs the script inside the repo.

1. Check the name first: `devvit.json` `"name"` is the app you mean (for example `birdsong-daily`).
2. `npm --prefix "<repo>" run upload` uploads a new version (`devvit upload`). Check that the app name it prints matches.
3. `npm --prefix "<repo>" run dev` (`devvit playtest`) in the background until it prints the private test subreddit `r/<name>_dev`, then stop it.
4. `npm --prefix "<repo>" run install-sub -- <name>_dev` (`devvit install`) installs the uploaded version there. The install trigger makes today's post.
5. Open the post and play one day logged in. If no post appears, use the subreddit menu item "Post today's {name}".

Never `devvit publish`, and never install on a public subreddit.

## Known limits

- A logged-in player who reloads after finishing plays the day again from the start; the server keeps their first result and the stats stay right, but the game does not reopen on its end screen (`init.stats` is non-null then, if a game wants to).
- `beatPct` compares against everyone who finished today, so the first players see large swings.
