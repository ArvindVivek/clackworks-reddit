# Clackworks

A wooden marble machine. Marbles drop in order from a rail, each one meets one flipper in every row, rolls off the side it leans to and tips it the other way. I set the loose flippers so that every marble lands in the cup with its own number, in six drops or fewer.

In the Reddit app the page is `src/client/index.html` and the game files are in `public/game/`; the daily shell is described in `docs/DAILY-SHELL.md`. The prototype's files: `index.html` (the page), `style.css` (the look), `logic.js` (the rules, runs in Node), `art.js` (every picture, the layout and the timing of a drop), `ui.js` (the page's wiring and the self-test), `sounds.js` (nine recorded sounds as text), `test.js`, now `tests/game/clackworks.test.cjs` (`npm run test:game`).

## Goal line

"Send each marble to its own cup." Seven words. It stays in view for the whole game on a paper label under the name. The text face has one weight, so the line is set larger and not bolder: 24 px on one line at 390 wide, 22 px on two lines at 320.

## Tutorial script

A practice machine of two rows, two marbles and three cups, one of them spare. One flipper is loose. It is smaller than any day, its answer is one tip, and it cannot be failed: the only other setting is the one as dealt, and a second drop of that is refused at no cost.

1. Watch. "Marbles roll the way a flipper leans." The hand rests on Drop for a second, then presses it. Marble 1 rolls left off the top flipper, which tips over behind it, and lands in its own cup. The step stays two seconds. Any tap moves on.
2. Try. "Each marble flips the flipper it hits." The hand rests on the button, which now reads Next marble. The player taps it. Marble 2 meets the top flipper leaning the other way, takes the other road and lands in the spare cup. It shakes and takes a cross, the plate says Wrong cup, and the flippers go back as they were set.
3. Finish. "Tip loose flippers to send each marble home." No hand. The stray marble's road stays drawn, and a dashed ring with an arrow sits on the loose flipper. The ring and the arrow exist in the tutorial only. The player tips the flipper and drops again, and both marbles run home on one tap.

Last card: "Get every marble home in six drops." and one button, Play today. 22 words in the three steps. Skip is in view from the first frame. The help knob replays it at any time and gives the day back as it was left, on the result too.

## Theme sheet

- Art style: a wooden toy. A pale birch board with a round top hangs on a cream wall, with the name burnt into the top. Depth comes from bevels and drop shadows, never outlines. The grain is faint and never runs under a numeral or a word.
- Palette, eight colors: wall `#F5ECD8`, birch `#EBD3A4`, birch shade `#C7A369`, walnut `#8A5A33`, ink `#43260F`, coral paint `#C9452E`, teal paint `#17706E`, label paper `#FFF9EC`. Every shadow and highlight is the ink or the paper, thinned.
- Paint means one thing each. Coral is a marble and whatever a marble belongs to: the tag of its cup, the plank that sends it. Teal is a flipper.
- A loose flipper turns on a round paper knob, the brightest mark on the board, so the eye goes first to what can be tipped. A pinned one carries a duller hexagon bolt with a slot. The planks are the same teal, so the knob and the bolt tell them apart and not the color.
- Faces: Chelsea Market for the name, the numerals and the button labels, in capitals. Sniglet for every sentence. Both are loaded from the shared assets folder, under the Open Font Licence.
- Button shape: a plank hung on two pegs. Painted coral and raised when it will do something, bare shaded wood lying flat when it will not, with the reason written on it.
- Motion signature: roll and tip. A marble rolls down a plank and drops, and the plank clacks over behind it. Nothing glides or fades that could roll or fall.
- Effects, in three sizes. Tap: the flipper squashes and tips. Right: a marble home throws eight wood chips and a teal ring, takes a tick, and the word Home floats off it. Wrong: the stray marble shakes and takes a cross, and the plate says Wrong cup. Win: seventy chips fall and the marbles run the board twice more, then the result. A tap skips it.
- Sound palette: dry wooden knocks and nothing else.

## Sound table

Nine sounds, all recorded wood, from the packs in the shared `assets/sounds/` folder. The file names below are inside that folder.

| Event | Name | File | Level | Why this sound |
|---|---|---|---|---|
| tap: a loose flipper tipped, help, sound, Copy, a tutorial step | `tap1`, `tap2` | `cc0-rpg-sfx/wood-02.wav`, `cc0-rpg-sfx/wood-05.wav` | 0.35 | a short wooden tick, two takes so the same one is never heard twice running |
| button: Drop, Next marble, See everyone, Next day | `button` | `cc0-rpg-sfx/wood-01.wav` | 0.35 | a rounder knock for the plank |
| reveal: a marble tips a flipper during a drop | `hit1`, `hit2`, `hit3` | `breaking-falling-hit/bfh1-wood-hit-01.wav`, `-02`, `-03` | 0.35 | wood struck by wood. It is the sound heard most, so it is as quiet as the tap |
| right: a marble in its own cup | `right` | `sfx-2/sfx100v2-wood-04.wav` | 0.7 | a clean hollow knock, a step higher for each marble home in the drop |
| wrong: the stray marble | `wrong` | `wooden-dice/holzw-rfel-auf-holztisch-2.wav` | 0.5 | a rattle that does not settle: longer and rougher than the knock |
| wrong: a tap that is turned away | `wrong` | the same | 0.35 | the same rattle, quieter, since it costs nothing |
| win: every marble home | `win` | `workshop/workshop-wood-clatter.wav` | 0.9 | a clatter of wood, over the marbles running the board again |

The wooden dice pack came with no license file of its own. Its page gives it as CC0, and that is what the asset log records.

## Word counts

- First screen and play: 12 words outside the board. The name (1), the day (1), the goal line (7), "Drop, 6 left" (3). While a marble lands the word Home floats for a moment, which makes 13.
- Result: 19 at most. The name and day (2), the headline (3 at most), "Home on drop" (3), the drop number (1), "of 6" (2), Copy (1), Next day (2). In the Reddit app the bars are labeled Clean, Home and Out, with the real counts, and a two-line caption of 8 words or fewer replaces the sample line.
- Shared screen: left out of the Reddit app (it showed only sample players).
- Tutorial: 7, 7 and 8 words in the steps, 7 on the last card.
- A refusal is two words on the plate inside the board: Bolted down, Already tried, Tip a flipper, Marbles first, Tap Drop, Wrong cup.

## Smallest text

18 px: the labels of the bars, the You tag, the step count of the tutorial, and the words on the plate at 320 wide (20 px at 390). The counts over the bars and the line under them are 20 px. Every sentence is 20 px or more, the goal line is 24 px (22 px at 320 wide), button labels are 22 px (20 px on Copy, and on See everyone at 320 wide), numerals on marbles and cups are 24 px, the headline is 28 px and the score is 56 px.

## What the prototype fakes

- The players (the prototype only; the Reddit app shows real counts instead). Each day has 160 to 240 sample players, made from the day's number. Each one plays the day through the same rules as the page, so the bars and the flipper that fooled most are real results of invented play. Both screens that show them say "sample players".
- The record. Whether the tutorial has been seen and whether the sound is off are kept by the shared script in the browser, standing in for the player's row on the server.
- The calendar. The day is a number from 1 to 30 taken from the address, and Next day moves on at once.
- The count of days played in a row was left out of the prototype. In the Reddit app the server keeps it, and the result shows real numbers only: bars of how many players ended clean, home or out, one caption with the head count, the share beaten and the streak, and a key that posts the share line as a comment. The sample players and the shared screen are not shown in the Reddit app.

## Rules that changed

Kept from the old game: the triangle of flippers, marbles dropped in order, one working setting a day, six drops, the week that grows from three rows and three marbles to four rows and four marbles with five loose flippers.

- The words are marble, flipper and cup everywhere. The old game mixed several names for each.
- A drop stops at the first stray marble. The marbles behind it stay on the rail, so one miss is one thing to look at.
- After a miss only the stray marble's road is shown. The old game also ringed the flipper where the marble left its road, which gave the answer away one flipper at a time. The ring and the arrow are now in the tutorial only.
- After a miss the flippers go back to the player's own setting. The old game left them as the marbles had tipped them, and the player had to undo the machine's work before trying again.
- A setting already dropped is refused and costs nothing. The button goes dull and says Already tried, or Tip a flipper straight after a miss.
- On day one a single marble drops for each tap, so each flip is seen. From day two a drop sends them all. A marble sent alone, and every marble of the practice machine, rolls a third slower than a full drop.
- While marbles roll, a tap anywhere on the board ends the drop where it would have ended. That tap does nothing else, so a tap meant to hurry the marbles never tips a flipper.
- The way back from the shared screen is gone. Stand-in players have no names.
- The result carries a mark: three pips for home in one or two drops, two for home in three to six, one for out of drops.
- The deal. The old deal let one habit, tipping every loose flipper before the first drop, earn the top mark on 17 days of 30. Fewer flippers now start on the wrong lean (one or two on Monday and Tuesday, up to three or four at the weekend), and a deal is turned down when every loose flipper is wrong, or when the only wrong one is the first or the last of them. The best habit I could find that ignores the board now earns three pips on 9 days of 30. The tests hold that figure. So the 30 days are not the old 30 days.
- The drops left ride on the button: "Drop, 6 left".

## Checked by

`node test.js` for the rules, the 30 days, the sample players (kept in the rules, not shown in the Reddit app), the widths of every word in its place at both frame widths, the layout of the machine and the palette. The page's self-test (`demo=selftest` in the address) plays a day both ways, the refusals, help, the result and the whole tutorial, and audits every screen on the way.
