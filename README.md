# Auction Arena

A friends-only IPL-style fantasy auction built with React, TypeScript, Vite and Supabase.

## Cricket, cars or bikes

The host picks what a room auctions. Cars and bikes (`src/vehicles.json`, built by `node scripts/build-vehicles.cjs`) come with Wikimedia Commons photos and credits. Power and top speed are approximate and opening prices are game values. Managers run a garage instead of a franchise, there is no overseas limit or retention, and the winner is the best five vehicles on power plus top speed. It is a chosen collection, not every model made.

**Marvel** rooms (`src/heroes.ts`) auction MCU heroes and villains. Each card shows a main power and scores for strength, speed, intelligence and fighting; the scores and prices are made up for this game. A team is called by its manager’s name, and the best five characters by total score win. Cards show a plain emblem. To use your own picture, put it in `public/heroes/` named after the character (`iron-man.jpg`) and run `node scripts/my-photos.cjs`.

In car, bike and Marvel rooms the host chooses the amount each manager gets (₹130 Cr unless changed) and how many managers can join (2 to 15).

The account named `bhuvanesh` has the host's controls in any room it joins, cannot be removed from one, and is shown with an owner badge.

From the start of a cricket or Marvel auction, managers can trade: one player for another, plus money if the offer includes it. Rooms untouched for 30 days are deleted when someone creates a new room. After refreshing `src/players.json`, run `node scripts/price-migration.cjs <next number, from 0035>`.

## Security

Browsers can only read the tables their own rooms are in; every change goes through a checked database function. `vercel.json` forces HTTPS and limits what the page may load. A daily encrypted database backup runs from `.github/workflows/backup.yml` once the repository secrets `SUPABASE_DB_URL` (the session pooler connection string) and `BACKUP_PASSPHRASE` are set. Restore with `gpg -d backup.sql.gz.gpg | gunzip | psql`.

Marvel rooms start with ₹50 Cr and 7 characters per team (the host can change both). Up to 25 managers can join a Marvel room. Managers can name their team in the lobby. Anyone with the code can choose **Just watch**.

Character photos (`src/hero-photos.json`) are cosplay pictures from Wikimedia Commons, each checked by hand and credited on the card.

## Multiplayer features

- Private rooms with 4-character invite codes (letters and numbers).
- Username and password accounts through Supabase Auth.
- Up to 15 managers per room, with one unique franchise per manager.
- Host-only auction start and lot controls; at least two managers are required to start.
- Realtime room, member, player and bid updates across devices.
- Jump bids of +₹5 Cr and +₹10 Cr beside the normal bid.
- The host can close the room, which removes everyone and deletes it.
- Ten current franchises and five past ones, with their logos (`public/logos/`, from Wikipedia; they belong to their owners).
- Server-side bid validation and atomic purse/squad/overseas-limit checks.
- Host pause and resume, sounds with a mute button, WhatsApp invite links, an "up next" set banner and emoji reactions.
- 7-second bid timer that starts as each player appears and resets after each accepted bid.
- Sold, unsold and next player happen automatically.
- Optional retentions (on by default): before the start each manager picks up to 8 of their real team’s players to keep, paid out of the ₹130 Cr purse. The data is in `src/players.json` (`how`, `actualTeam`).
- A warning when a manager is spending too fast to reach 20 players.
- A host can show their auction, with their name, in the "Open auctions" list on the home page.
- The host can remove a manager; that manager's players leave the auction with them and they cannot rejoin the room.
- The host can end the auction early to get the final results. A player with a bid goes to the top bidder.
- In the lobby a manager can switch to any free team.
- Managers can join after the auction has started, with a full purse.
- Every game draws a new, shuffled set of players, skipping the ones from your last game where it can.
- Lots run in sets: batters, fast bowlers, keepers, all-rounders, spinners.
- Player photos from Wikimedia Commons with credits (`node scripts/fetch-photos.cjs` rebuilds the list).
- Correctly isolated bid rounds for one unsold re-entry pass (server-side validation).
- Live purse, squad and overseas-player standings.
- Room recovery after refresh using the same browser session.
- If the host is away, any manager's device closes an expired lot and calls the next player.
- CSV export of completed auction results.
- Fantasy results remain isolated per room and never overwrite official IPL data.

## Playing without internet

Open the site once with internet, then it also opens without it (and can be added to the home screen). The screens are the same. With no internet, the auction runs on one phone: the host adds the other managers and everyone taps their own bid button. It is saved on that phone. Separate phones cannot bid against each other without internet, and an online room is not moved to one phone.

The rules for this are in `src/local.ts` and mirror the database functions; change both together. Test with `npm test`.

## Player data

The pool holds **249 players from the ten IPL 2027 squads** (retained, traded and bought at auction; retired and withdrawn players are left out), each with their real 2027 price and team and their 2026 season figures. The host chooses the top 50, top 100 or all of them.

Players bought at the auction keep their real base price. Retained and traded players had none, so the game sets an opening price from their real salary (₹0.3 to ₹2 Cr).

Data: [iplt20players.com](https://iplt20players.com/data), CC BY 4.0; match figures from [Cricsheet](https://cricsheet.org), ODC-BY. It is a snapshot dated 2026-12-16. To refresh it, download the dataset and run `node scripts/build-players.cjs <folder>`.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Environment and authentication

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Production and Preview environments. The publishable key is safe for browser use; never put a Supabase secret/service-role key in Vite variables.

Players register and log in with a username and password. The `register` Edge Function (`supabase/functions/register`, deployed with JWT verification off) creates each account, so no email or provider setup is needed. There is no self-service password reset; the project owner can set a new one from Supabase.

## Database

The separate IPL-AUCTION Supabase project is `owdldiazokjqrjejuqdg`. The whole database is in `supabase/migrations/0001_database.sql`; later changes go in new numbered files beside it. RLS restricts room reads to members. State-changing operations run through authenticated PostgreSQL functions; browser clients cannot directly write bids or sold results. Realtime is enabled for rooms, members, players and bids.

## Auction defaults

- Purse: ₹130 Cr per franchise (custom fantasy room purse)
- Squad cap: 25 players
- Overseas cap: 8 players
- Increments: ₹5 lakh below ₹1 Cr; ₹10 lakh from ₹1–2 Cr; ₹20 lakh from ₹2–5 Cr; ₹25 lakh above ₹5 Cr
- Timer: 7 seconds, reset on every valid bid; 3 seconds between players
- Unsold players receive one re-entry pass after the initial player queue

## Important

This is a fan-made fantasy simulation, not affiliated with BCCI, IPL or any franchise. The displayed actual 2027 auction prices and winning teams are reference data only; they do not determine results in a friends' room.

## Development checks

```bash
npm run typecheck
npm run build
```

## Your own player photos

Put a photo you took, or have permission to use, in `public/players/`, then add it to `src/my-photos.json` under the name the game shows:

```json
{ "Virat Kohli": "/players/virat-kohli.jpg" }
```

These take priority over the Wikimedia photos. Commit and push to publish them.
