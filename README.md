# Clackworks for Reddit

A daily wooden marble machine as a Reddit post (Devvit Web 0.15.6, app `clackworks-daily`). Drop numbered marbles one at a time, tipping the loose flippers so each lands in its own cup, in as few flips as you can. Three levels (3, 4 or 5 marbles), one machine a day at each, the same for everyone, with a streak and community stats.

- The game: `public/game/` (rules in `logic.js`, page in `ui.js`), design notes in `docs/CLACKWORKS-NOTES.md`.
- The daily shell (server, bridge, stats, comments): `docs/DAILY-SHELL.md`.
- Hackathon submission copy: `docs/SUBMISSION.md`.

```
npm install
npm run gate         # game rules, Vitest, types, lint, build, Playwright (E2E_PORT sets the port)
npm run upload       # devvit upload
npm run install-sub -- <private subreddit>
```

The font licenses are beside the fonts in `public/assets/fonts/`; the sounds are recorded wood from CC0 packs (see the notes).
