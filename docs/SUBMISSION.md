# Clackworks: Devpost submission

## Project name (60 chars max)

Clackworks

## Elevator pitch (200 chars max)

A daily wooden marble machine on Reddit. Tip the loose flippers so every numbered marble lands in its own cup within six drops, then see how you did against everyone who played today.

## About the project

### Inspiration

Daily puzzles work best when they take two minutes and leave you wanting to compare notes. We wanted one that feels like a toy: a wooden board, a few marbles, and the small pleasure of a flipper clacking over. Reddit is where people already talk about their daily results, so the post itself should be the game.

### What it does

Marbles drop in order down a pegboard. Each marble meets one flipper in every row, rolls off the side the flipper leans to, and tips it the other way behind it. Some flippers are bolted down. The loose ones are yours to set. Send every marble to the cup with its own number in six drops or fewer.

There is one board a day, the same for everyone. A short tutorial plays first, and a help button replays it. When the day ends you see your mark (one to three pips), how many people played, what share you did better than, and your streak. "Share as a comment" posts your result to the thread. Logged-out players can play, and are asked to log in to keep their streak.

### How we built it

The game is plain JavaScript, HTML, CSS and SVG, drawn at the screen's pixel ratio and sized to fit an inline post at 320 and 390 pixels wide. The rules live in one file that also runs in Node, so a separate second implementation of the rules checks it in tests. A small Devvit Web server (TypeScript, Hono, Redis) holds each player's record, counts plays per day and mark, and answers the stats line. A client bridge loads before the game, fetches the day and the saved record, and sends the result when a day ends. If the server is unreachable, the game plays from local state.

### Challenges

Making a daily board that cannot be beaten by one habit, such as tipping every loose flipper. We tuned the deal until the best blind habit earns the top mark on only 9 days of 30, and a test pins that number. Keeping text readable at 320 pixels wide was the other fight.

### What we learned

Devvit wipes browser storage on every app version, so the player's record has to live on the server from the start. Small, fixed-size boards make the whole game testable: the tests play full days and measure every word in its place.

### What's next

A shared screen with real player names and a "which flipper fooled you first?" thread, and a weekly recap post.

## Built with

Devvit Web, TypeScript, JavaScript, Hono, Redis, Vite, Vitest, Playwright, SVG, HTML, CSS

## Ported?

No, N/A.

## Links

- App page: TODO (`https://developers.reddit.com/apps/<app name>`)
- Test post: TODO
- Source: https://github.com/ArvindVivek/clackworks-reddit (private)

## Media

`docs/media/thumbnail.png` and `docs/media/gallery-1.png` to `gallery-3.png`, each 1500x1000.
