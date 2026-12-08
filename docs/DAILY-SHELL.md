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
| `Core.report('done', { score, mark, share })` | For today's puzzle only: `POST /api/done { day, score, mark }`, then calls every `onFinish` callback with `{ result, stats, share }`. `share` is the game's own share line (Birdsong: `L.shareLine`). Logged out, the result is also kept under `gotd-shell-pending` and sent after the player logs in. |

Demo addresses (`#demo=...`) are never reported or saved.

## The API (`src/shared/api.ts`)

```ts
type Mark = 1 | 2 | 3;                          // 1 lost, 2 solved, 3 solved well
type DayResult = { score: number; mark: Mark };
type Stats = {
  players: number;                              // finished today
  markCounts: { 1: number; 2: number; 3: number };
  beatPct: number | null;                       // % of the other players this result beat; 100 when alone; null with no result
  streak: number;                               // the viewer's daily streak; 0 logged out
};

GET  /api/init     -> { day, username | null, record | null, stats, result | null, commented }
POST /api/store    { record }            -> { ok: true }            // flat JSON object, at most 8 KB; login needed
POST /api/done     { day, score, mark }  -> { stats, result, recorded }
POST /api/comment  { text }              -> { ok: true, commentId } // login needed; once per player per day
errors             -> { ok: false, code: 'login' | 'bad' | 'conflict' | 'server', error }   // 401, 400, 409, 500
```

Server rules (`src/server/core/daily.ts`, pinned in `tests/unit/server.test.ts`):

- **The day.** Puzzle 1 is 2026-12-08 in Pacific time (`src/shared/day.ts`). A post carries its day in `postData.day`; a post with no valid day, or a day in the future, plays today.
- **done is idempotent.** The first result per player per day counts (`hSetNX`); later calls return the same stats with `recorded: false`. The day sent must be the post's day. A logged-out finish gets stats back but is not counted.
- **Ranking.** A result outranks another by mark first, then by score (`lowerScoreIsBetter` flips the score). Ties are not counted as beaten. `beatPct = round(beaten / others * 100)`.
- **Streak.** Moves on the first counted result of a day: up by one if the player finished yesterday, else back to 1. It shows as 0 once a whole day is missed.
- **Comments** post the share line as the player (`runAs: 'USER'`, the `SUBMIT_COMMENT` permission), trimmed to 500 characters, after a finish, once per day. If Reddit refuses, the slot is freed so the player can try again.
- **Posts.** The menu item "Post today's {name}" (moderators), the daily scheduler (`2 8 * * *` UTC, just after midnight Pacific) and the install trigger all call `ensureDailyPost`, which makes at most one post per day.
- Day keys expire after 60 days; player records do not.

## What the game's adapter gets (`src/client/shell/types.ts`)

```ts
type Shell = {
  day: number;                                    // today's puzzle number for this post
  username: string | null;
  init: InitResponse | null;                      // null when offline
  onFinish(cb: (f: { result: DayResult; stats: Stats | null; share: string | null }) => void): void;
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
| `src/shared/game.ts` | `GAME`: slug (Redis keys), name, `lowerScoreIsBetter`, `maxScore`, the post title and the text fallback. |
| `devvit.json` | The app name and the menu label. |
| `tests/game/*.test.cjs` | The prototype's own `test.js`, with its paths pointed at the new folders. |
| `tests/e2e/day.spec.ts` | How to play one day to the end screen through real taps. |
| `docs/CREDITS.md`, `docs/<GAME>-NOTES.md` | The game's credits and design notes. |

Everything else (`src/client/shell/*`, `src/server/*`, `src/shared/api.ts`, `src/shared/day.ts`, the configs and the unit tests) is the shell and is copied as is.

## Porting a prototype, step by step

1. Copy this repo without `.git`, `node_modules`, `dist`, `test-results`. Run `npm install` (Node 24).
2. Name it: `package.json` name, `devvit.json` name and menu label, `src/shared/game.ts` (`slug`, `name`, `lowerScoreIsBetter`, `maxScore`, `postTitle`, `textFallback`).
3. Delete `public/game/*` and the game's assets, then copy the prototype's game files into `public/game/` and the assets it reads into `public/assets/` at matching relative paths (`../assets/x` from the game's folder resolves to `/assets/x`). Copy `core.js` and `core.css` into `public/core/` if the kit's copy changed.
4. Add the share line to the game's done report, the one change to the game: `Core.report('done', { score, mark, share: <the game's share text> })`. Birdsong's is `public/game/ui.js`, the `state.reported` line.
5. Replace `src/client/index.html` with the prototype's markup: change `../core/core.css` and the face to root paths, drop the prototype's `<script>` tags (the bridge loads them), keep `body class="booting"`, `#boot` and `<script type="module" src="./shell/bridge.ts">`.
6. Write `src/client/game/game.ts`: `GAME_SCRIPTS` in the prototype's script order, and `mountGame`, which lays the stats line, the Share button and the login note over the game's end screen. Look at the end screen at 390 and 320 first and use slots the game already has; keep to its palette and face.
7. Move the prototype's `test.js` to `tests/game/<game>.test.cjs`, point its paths at `public/game`, `src/client/index.html` and `docs/`, and load any script it `require`s with `vm` (the repo is `"type": "module"`). Fix anchors in lockstep; never weaken one. Update `test:game` in `package.json`.
8. Rewrite `playDay` in `tests/e2e/day.spec.ts` for the game, and the expected share text.
9. `npm run gate` (game test, Vitest, types, lint, build, Playwright at 390x512 and 320 wide). Look at the screenshots in `test-results/shots/`.
10. `npx devvit upload`, then install on a private test subreddit only.

## Known limits

- A logged-in player who reloads after finishing plays the day again from the start; the server keeps their first result and the stats stay right, but the game does not reopen on its end screen.
- `beatPct` compares against everyone who finished today, so the first players see large swings.
