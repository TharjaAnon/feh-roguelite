# FEH Companion Roguelite — Grand Arena (Fortune's Weave-style)

Play: https://tharjaanon.github.io/feh-roguelite/

`index.html` is the whole game in one self-contained, offline file (100 portraits embedded).

## Build
```
python3 build.py        # inlines src/* -> index.html
```
`src/` holds the template, CSS, SVG sprites, roster data (`data.js`), embedded portraits (`feh_images.js`),
game logic (`app_logic.js`) and UI (`ui.js`). `src/logic_base.js` is the older v2 logic and is not part of the build.

## Game
- 66 unique characters (100 versions). Each seed gives 5 starters + 8 rival teams x 6 + 13 wandering recruits.
- Recruits arrive 3/2/2/2/2/2 at the start of rounds 1-6. Deploy cap 4; roster cap 12 (Roguelike) / 14 (Escort).
- Rival teams are named "<Captain>'s Team". Olympia and Mu are in the roster.

## Traits removed
The per-unit trait labels (Bloodthirsty, Coward, Treasure Hunter, Adrenaline, Lucky and the rest) and all their
gameplay/gold effects have been removed. List rows now show version · weapon · move instead of a trait.
Sacred Seals are unchanged. Older saves that contain traits still resume; the trait data is dropped on load.

## Tests
Playwright + system Chrome:
```
python3 test_seeds.py
python3 test_full.py
python3 test_flow.py
python3 test_import.py
python3 test_traits.py
```
