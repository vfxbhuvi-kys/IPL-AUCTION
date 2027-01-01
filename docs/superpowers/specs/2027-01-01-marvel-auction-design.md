# Marvel auction design

## Intent
Friends bid on Marvel characters, see each character's powers while bidding, and build a team under their own name.

## Goals
- A fourth choice when creating a room: Cricket, Cars, Bikes, Marvel.
- About 100 heroes and villains.
- Card: name, picture or emblem, main power, scores for strength, speed, intelligence and fighting, opening price. Scores and prices are made up for the game.
- A Marvel team is called by its manager's name only (for example "Siddharth"). Each seat keeps its own colour.
- The winner is the team whose best 5 characters have the highest total score.

## Non-goals
- No changes to cricket, cars or bikes.
- No overseas limit or retentions in Marvel rooms.

## Pictures
- No drawings of Marvel characters and no copied Marvel artwork. Each card has an original emblem (initials and colour).
- The user can put their own image files, named after each character, in `public/heroes/`. A matching file replaces the emblem.

## Approaches
- A new room kind on the existing auction tables, as cars and bikes do (chosen: bidding, timer, kick and end auction work unchanged).
- Separate Marvel tables: duplicates every database function.

## Left to the builder
The character list, score values, opening prices and emblem colours.

## Risk
The site is public. Marvel names and any added pictures could draw a takedown request.
