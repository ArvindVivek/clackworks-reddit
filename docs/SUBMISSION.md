# Clackworks: Devpost submission

## Project name (60 chars max)

Clackworks

## Elevator pitch (200 chars max)

A daily wooden marble puzzle on Reddit. Drop numbered marbles one at a time, tipping loose flippers so each lands in its own cup. Fewest flips wins. Three levels, same board for everyone.

## About the project

### Inspiration

A daily puzzle should take two minutes and feel like a toy: a wooden board, a few marbles, a flipper clacking over. Reddit is where people compare results, so the post is the game.

### What it does

Numbered marbles wait on a rail. You drop them one at a time. Each rolls the way every flipper in its path leans, and tips them behind it. Between drops you may tip any loose flipper. A marble in the wrong cup goes back and the planks stay as set. Get every marble into its own cup with the fewest flips. Par is exact.

Pick Easy (3 marbles), Medium (4, marked to start with) or Hard (5). Each level is its own board each day, the same for everyone, with its own result and real counts of players at par, near and over, the share you beat, and your streak. Reload and every level returns as you left it, even half way. "Share as a comment" posts a spoiler-free line. Practice replays earlier days only.

### How we built it

Plain JavaScript, HTML, CSS and SVG. Every daily board is checked by listing every way the day can go: it can be finished, no play runs into a dead end, and par is exact, found by a second, separate solver in the tests (90 boards). A small Devvit Web server (TypeScript, Hono, Redis) keeps each player's record and counts finishes per level and mark.

### Challenges

Boards that need thought: at Medium and Hard, playing each marble its cheapest way must cost more than par, so you must look ahead; and no good move may strand a later marble. The old end-of-day replay fluttered the top flipper, because marbles ran 93 ms apart and a flipper takes 140 ms to turn. We found it by recording every flipper change; a test pins it.

### What we learned

Devvit wipes browser storage on every app version, so the record must live on the server. And no invented numbers: with fewer than three players, the screen says you are one of the first.

### What's next

A weekly recap post.

## Built with

Devvit Web, TypeScript, JavaScript, Hono, Redis, Vite, Vitest, Playwright, SVG, HTML, CSS

## Ported?

No, N/A.

## Links

- Reddit username (for the app): u/Individual-Job-9355
- App page: https://developers.reddit.com/apps/clackworks-daily (version 0.0.5)
- Test subreddit: https://www.reddit.com/r/clackworks_daily_dev
- Test post (day 1): https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb
- Source: https://github.com/ArvindVivek/clackworks-reddit (private)

**Video demo link:** your YouTube link for `docs/media/demo.mp4` (title and description in `docs/media/YOUTUBE.md`).

## Media

`docs/media/thumbnail.png` and `docs/media/gallery-1.png` to `gallery-3.png`, each 1500x1000.
