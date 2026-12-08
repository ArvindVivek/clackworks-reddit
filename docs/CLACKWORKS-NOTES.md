# Clackworks

A wooden marble machine. Marbles drop one at a time from a rail. Each meets one flipper in every row, rolls off the side it leans to and tips it the other way. Before each drop the player may tip any loose flipper, and every marble must land in the cup with its own number. The score is the number of flips: fewer is better.

In the Reddit app the page is `src/client/index.html` and the game files are in `public/game/`; the daily shell is described in `docs/DAILY-SHELL.md`. The files: `logic.js` (the rules, runs in Node), `art.js` (every picture, the layout and the timing of a drop), `ui.js` (the page's wiring), `style.css` (the look), `sounds.js` (nine recorded sounds as text), and `tests/game/clackworks.test.cjs` (`npm run test:game`).

## Goal line

"Send each marble to its own cup." Seven words. It stays in view for the whole of a level on a paper label under the name. The text face has one weight, so the line is set larger and not bolder: 24 px on one line at 390 wide, 22 px on two lines at 320. The levels screen says the rest, once: "One marble at a time. Fewest flips wins."

## Tutorial script

A practice machine of two rows, two marbles and three cups, one of them spare. One flipper is loose. It cannot be failed.

1. Watch. "Marbles roll the way a flipper leans." The hand presses Drop. Marble 1 rolls left off the top flipper, which tips over behind it, and lands in its own cup. The step stays two seconds. Any tap moves on.
2. Try. "Each marble tips the flippers it hits." The hand rests on the button, which reads Drop marble 2. The player taps it. Marble 2 meets the top flipper leaning the other way, takes the other road and lands in the spare cup. It shakes and takes a cross, the plate says Wrong cup, and the marble goes back to the rail.
3. Finish. "Tip the loose flipper, then drop." No hand. The stray marble's road stays drawn, and a dashed ring with an arrow sits on the loose flipper. The ring and the arrow exist in the tutorial only. The player tips it and drops, and marble 2 runs home.

Last card: "Fewest flips wins." and one button, Play today. Skip is in view from the first frame. The help knob replays it at any time and gives the level back as it was left.

## Theme sheet

- Art style: a wooden toy. A pale birch board with a round top hangs on a cream wall, with the name burnt into the top. Depth comes from bevels and drop shadows, never outlines. The grain is faint and never runs under a numeral or a word.
- Palette, eight colors: wall `#F5ECD8`, birch `#EBD3A4`, birch shade `#C7A369`, walnut `#8A5A33`, ink `#43260F`, coral paint `#C9452E`, teal paint `#17706E`, label paper `#FFF9EC`. Every shadow and highlight is the ink or the paper, thinned.
- Paint means one thing each. Coral is a marble and whatever a marble belongs to: the tag of its cup, the plank that sends it. Teal is a flipper. On the levels screen, a coral edge marks the level to start with.
- A loose flipper turns on a round paper knob, the brightest mark on the board, so the eye goes first to what can be tipped. A pinned one carries a duller hexagon bolt with a slot.
- Faces: Chelsea Market for the name, the numerals and the button labels, in capitals. Sniglet for every sentence. Both are loaded from the fonts folder under the Open Font Licence.
- Button shape: a plank hung on two pegs. Painted coral and raised when it will do something, bare shaded wood lying flat when it will not, with the reason written on it.
- Motion signature: roll and tip. A marble rolls down a plank and drops, and the plank clacks over behind it. Nothing glides or fades that could roll or fall.
- Effects, in three sizes. Tap: the flipper squashes and tips. Right: a marble home throws eight wood chips and a teal ring, takes a tick, and the word Home floats off it. Wrong: the marble shakes and takes a cross, the plate says Wrong cup, and it goes back to the rail. Win: seventy chips fall and every marble in its cup hops once, then the result. A tap skips it.
- Sound palette: dry wooden knocks and nothing else.

## Sound table

Nine sounds, all recorded wood, from the packs in the shared sounds folder. The file names below are inside that folder.

| Event | Name | File | Level | Why this sound |
|---|---|---|---|---|
| tap: a loose flipper tipped, help, sound, Copy, a level card | `tap1`, `tap2` | `cc0-rpg-sfx/wood-02.wav`, `cc0-rpg-sfx/wood-05.wav` | 0.35 | a short wooden tick, two takes so the same one is never heard twice running |
| button: Drop, Levels, Practice | `button` | `cc0-rpg-sfx/wood-01.wav` | 0.35 | a rounder knock for the plank |
| reveal: a marble tips a flipper during a drop | `hit1`, `hit2`, `hit3` | `breaking-falling-hit/bfh1-wood-hit-01.wav`, `-02`, `-03` | 0.35 | wood struck by wood. It is the sound heard most, so it is as quiet as the tap |
| right: a marble in its own cup | `right` | `sfx-2/sfx100v2-wood-04.wav` | 0.7 | a clean hollow knock, a step higher for each marble home |
| wrong: the stray marble | `wrong` | `wooden-dice/holzw-rfel-auf-holztisch-2.wav` | 0.5 | a rattle that does not settle: longer and rougher than the knock |
| wrong: a tap that is turned away | `wrong` | the same | 0.35 | the same rattle, quieter, since it costs nothing |
| win: every marble home | `win` | `workshop/workshop-wood-clatter.wav` | 0.9 | a clatter of wood, over the marbles' hop |

The wooden dice pack came with no license file of its own. Its page gives it as CC0, and that is what the asset log records.

## Word counts

- Levels screen: the name and day (2), the line (8), "Pick a level" (3), three cards (1 word of name and 2 of count each), Practice (1). At most 24.
- First screen of a level: the name and day (2), the goal line (7), "Drop marble 1" (3), "Flips 0" (2). 14 words.
- Result: the name and day (2), the headline (2), Flips (1), the number (1), "Par 5" (2), the bar labels Par, Near and Over (3), the caption (8 at most), the key (up to 4), Levels (1). While a marble lands the word Home floats for a moment.
- A refusal is two or three words on the plate inside the board: Bolted down, Already tried, Tip a flipper, Marble rolling, Tap Drop, Wrong cup.
- Tutorial: 7, 7 and 6 words in the steps, 3 on the last card.

## Smallest text

18 px: the labels of the bars, the You tag, the line under a level's name, the step count of the tutorial, the key's label, and the plate at 320 wide (20 px at 390). The counts over the bars and the caption under them are 20 px. Every sentence is 20 px or more, the goal line is 24 px (22 px at 320 wide), button labels are 22 px (20 px at 320 wide, 18 px for Drop beside Levels at 320), numerals on marbles and cups are 24 px, the headline is 28 px and the score is 56 px.

## What the prototype fakes

Nothing in the Reddit app. The prototype kept the day in the address, the record in the browser, and invented its players (160 to 240 sample players made from the day's number, played through the same rules). The Reddit app has the real thing instead: the day, the player's record per level, the real counts of players per mark at each level, the streak and the comment. No number about other players is ever made up; with fewer than three real players the screen says so.

## Rules that changed

The first game dropped every marble at once and scored the drops. The one-at-a-time game:

- The marbles drop in order, one per Drop. Before each drop, any loose flipper may be tipped (a flip). Bolted flippers cannot.
- A marble that reaches its own cup stays there, and the flippers it passed stay as it tipped them. A marble in any other cup goes back to the rail with the flippers as they were; it costs no flip, but the same setting cannot be dropped twice.
- The score is the flips made. Par is the fewest flips that bring every marble home: found exactly by listing every way the day can go (the rules test finds it a second way for all 90 machines). Three pips at par, two within three flips over, one beyond. The score reported is at most 40.
- Three levels by marbles: Easy 3 (three rows, six flippers, four loose), Medium 4 (four rows, ten flippers, seven loose), Hard 5 (four rows, eight loose, no spare cup). Medium is marked on the levels screen. Each level is its own machine each day, its own result, its own record and its own numbers (the variant sent to the server is the number of marbles).
- A machine is kept only if its first marble needs a flip, its par is in the level's range, and no way of getting the marbles home runs into a dead end (every reachable setup leaves the next marble a way home). At Medium and Hard it must also need look-ahead: playing each marble the cheapest way for that marble alone (the best of the ties) must cost more flips than par, so the best line sets a flipper for a later marble, or leaves one alone that the cheapest line would tip. Easy may be solved that way, to teach the rule. The first seed that does all that is the day's machine; of the safe boards in a day's stream about 3 in 100 pass at Medium and about 6 in 100 at Hard, and every one of the 60 days found one.
- Practice is an earlier day of the same level, never a later one: each day is a post of its own, and tomorrow's machine would spoil it. Practice days are not reported and not kept. On the first day there is no earlier day.
- Today's moves are kept in the record as a short string per level (`today:clackworks:<marbles>`), so a reload gives each level back as it was left, mid-sequence if need be.
- The end of a day no longer replays the marbles. The old win show ran every marble round the board again, 93 ms apart (`lap: 170` at pace 0.55 in `art.js timeline`), which is less than the 140 ms a flipper takes to turn (`style.css`, `.flip .arm`). The top flipper fluttered R, L, R, L under marbles that were passing it. Now each marble in its cup hops once and the flippers stand still.

## Checked by

`npm run test:game` for the rules (every machine, three levels, 30 days, played against a second writing of the rules, with the exact par found a second way), the habits that earn nothing, the words and their widths at both frame widths, the layout of the machine and the timing of a drop, the palette and the folder. A fit matrix (`tests/e2e/fit.spec.ts`) opens every screen at 13 window sizes (phones, tall phones, landscape, Reddit's desktop inline and popup, a tablet, two desktops) at pixel ratios 1, 2 and 3 and checks that no text runs out of its box, nothing scrolls and every control is inside the window. The end-to-end tests (`tests/e2e/day.spec.ts`) play the levels with real taps at 390x512 and 320 wide against a mocked server: one marble at a time, each level's own result and record, reload from the server record alone, practice, the tutorial, and that no flipper turns faster than it can.
