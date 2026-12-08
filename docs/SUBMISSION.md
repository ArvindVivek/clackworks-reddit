# Devpost submission: Clackworks

Copy each field into the Devpost form as is.

## Project name (60 chars max)

Clackworks

## Elevator pitch (200 chars max)

A daily wooden marble puzzle on Reddit: drop numbered marbles one at a time and tip the loose flippers between drops so each lands in its own cup, using as few flips as you can.

## About the project

```markdown
## Inspiration

I wanted a daily puzzle that takes a couple of minutes and feels like a wooden toy, with a few marbles and a flipper that clacks over when one rolls past. Reddit seemed like the right home for it, since that's where people already like to compare how they did, so I made the post itself the game.

## What it does

Numbered marbles wait on a rail at the top of the board. Each one meets a flipper in every row, rolls off whichever side that flipper leans to, and tips it the other way behind it. Between drops you can tip any loose flipper yourself, and each of those counts as a flip. If a marble lands in the wrong cup it goes back to the rail and the flippers stay as you set them, so you have to rethink rather than retry. The goal is to get every marble into the cup with its own number using as few flips as possible, and par is the exact minimum.

- Easy has 3 marbles, Medium has 4 (marked as the one to start with), and Hard has 5 with no spare cup.
- Each level is its own machine every day, the same for everyone, with its own result, record and community numbers.
- The result shows how many real players hit par, came near or went over, the share of players you beat, and your streak.
- "Share as a comment" posts a spoiler-free line under the post, and Practice replays earlier days only, so tomorrow never gets spoiled.

If you reload, every level comes back as you left it, even halfway through.

## How I built it

The game itself is plain JavaScript, HTML, CSS and SVG, with the rules in their own file that also runs in Node. Every daily board is generated from a seed and then checked by listing every way the day can go, which proves the board can be finished, that no sequence of good moves runs into a dead end, and that par is exact. A second, separately written solver in the tests finds par again for all 90 boards, so the two have to agree. Around that sits a small Devvit Web server in TypeScript using Hono and Redis that keeps each player's record and counts finishes per day, level and mark. I also wrote a fit test that opens every screen at 13 window sizes and three pixel ratios and measures the text itself, so nothing gets clipped on a small phone or in Reddit's desktop popup.

## Challenges I ran into

Honestly the hardest part was making boards that need real thought. At Medium and Hard I require that playing each marble its own cheapest way costs more than par, so the best line has to set a flipper for a later marble or leave one alone that a greedy player would tip. Only about 3 in 100 safe boards pass that at Medium and about 6 in 100 at Hard. The other headache was a bug in the old end-of-day replay where the top flipper fluttered back and forth. It turned out marbles were running 93 ms apart while a flipper takes 140 ms to turn, and I only found it by recording every flipper change, so now a test pins that no flipper ever turns faster than it can.

## Accomplishments I'm proud of

I'm proud that par is exact and proven rather than estimated, because a daily puzzle where par is wrong loses trust fast. I also like how the board reads at a glance, since loose flippers sit on a bright paper knob while bolted ones get a duller hex bolt, and every sound in the game is a recorded wooden knock.

## What I learned

The biggest surprise on the platform side was that Devvit wipes browser storage every time I ship a new app version, which would quietly erase everyone's streak if I kept it in the page, so now the record and streak live on the server and the page only keeps the moment-to-moment state. I also learned to be strict about honesty in the stats, because a daily puzzle lives on people trusting the numbers under it, so when fewer than three people have played a level the screen simply says you're one of the first instead of filling the space with made-up players.

## What's next

The first thing I'd add is a weekly recap post that collects the week's boards, how many people hit par on each level, and the longest streaks in the subreddit. Daily posts scroll away quickly, and a recap gives the subreddit a place to argue about which day was the meanest.

I'd also like to use the solver for more than checking. Since it already knows every way a day can go, it could show a finished player the par line after they submit, so a miss becomes a lesson for tomorrow. Further out, the same checks could vet community-made boards, so the subreddit could post a hand-built machine on some days next to the generated one.
```

## Built with

Devvit Web, TypeScript, JavaScript, Hono, Redis, Vite, Vitest, Playwright, SVG, HTML, CSS

## Ported?

No, N/A.

## Links

- Reddit username (for the app): u/Individual-Job-9355
- App page: https://developers.reddit.com/apps/clackworks-daily (version 0.0.5)
- Test subreddit: https://www.reddit.com/r/clackworks_daily_dev
- Test post (day 1): https://www.reddit.com/r/clackworks_daily_dev/comments/1yfqdgb
- Source: https://github.com/ArvindVivek/clackworks-reddit (public)

**Video demo link:** paste your YouTube link for `docs/media/demo.mp4` here (the title and description are in `docs/media/YOUTUBE.md`).

## Media

Upload `docs/media/thumbnail.png` as the thumbnail and `docs/media/gallery-1.png` to `gallery-3.png` as the gallery, each 1500x1000.
