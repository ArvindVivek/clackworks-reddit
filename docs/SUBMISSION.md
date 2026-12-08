# Clackworks: Devpost submission

## Project name (60 chars max)

Clackworks

## Elevator pitch (200 chars max)

A daily wooden marble machine on Reddit. Tip the loose flippers so every numbered marble lands in its own cup within six drops, then see how you did against everyone who played today.

## About the project

### Inspiration

A daily puzzle should take two minutes and feel like a toy: a wooden board, a few marbles, a flipper clacking over. Reddit is where people compare daily results, so the post itself is the game.

### What it does

Numbered marbles drop down a pegboard. Each meets one flipper per row, rolls the way it leans and tips it behind itself. Some flippers are bolted; the loose ones are yours to set. Send every marble to the cup with its own number in six drops or fewer.

One board a day, the same for everyone. A short tutorial plays first and the help button replays it. At the end you see your mark (one to three pips), real counts of how many players finished clean, home or out, the share of players you beat, and your streak. Reload and the finished day reopens on its result. "Share as a comment" posts a spoiler-free line. Logged-out players can play and are asked to log in to keep a streak.

### How we built it

Plain JavaScript, HTML, CSS and SVG, sized for an inline post at 390 and 320 pixels wide. The rules run in Node too, and tests check them against a second, separate version. A small Devvit Web server (TypeScript, Hono, Redis) keeps each player's record and counts finishes per day and mark. A client bridge loads the day and record, saves progress, and reports the result. If the server is unreachable, the game plays from local state.

### Challenges

A daily board that no single habit can beat, such as tipping every loose flipper. We tuned the deal until the best blind habit earns the top mark on only 9 of 30 days, and a test pins that number. Keeping text readable at 320 pixels wide was the other fight.

### What we learned

Devvit wipes browser storage on every app version, so the record must live on the server. We also show no invented numbers: with fewer than three players, the screen says you are one of the first.

### What's next

A weekly recap post, and a way to compare which flipper fooled players first.

## Built with

Devvit Web, TypeScript, JavaScript, Hono, Redis, Vite, Vitest, Playwright, SVG, HTML, CSS

## Ported?

No, N/A.

## Links

- Reddit username (for the app): u/Individual-Job-9355
- App page: https://developers.reddit.com/apps/clackworks-daily (version 0.0.2)
- Test subreddit (private playtest): https://www.reddit.com/r/clackworks_daily_dev
- Test post (day 1): https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb
- Source: https://github.com/ArvindVivek/clackworks-reddit (private)

## Media

`docs/media/thumbnail.png` and `docs/media/gallery-1.png` to `gallery-3.png`, each 1500x1000.
