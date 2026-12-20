# Auction Arena

A friends-only IPL-style fantasy auction built with React, TypeScript, Vite and Supabase.

## Multiplayer features

- Private rooms with 12-character invite codes.
- Anonymous Supabase Auth sessions so friends can join without an account form.
- Up to 10 managers per room, with one unique franchise per manager.
- Host-only auction start and lot controls; at least two managers are required to start.
- Realtime room, member, player and bid updates across devices.
- Server-side bid validation and atomic purse/squad/overseas-limit checks.
- 20-second bid timer that resets after each accepted bid.
- Correctly isolated bid rounds for one unsold re-entry pass (server-side validation).
- Live purse, squad and overseas-player standings.
- Room recovery after refresh using the same browser session.
- CSV export of completed auction results.
- Fantasy results remain isolated per room and never overwrite official IPL data.

## Verified 2027 player data

The default pool contains **68 players who were actually sold at the TATA IPL 2027 auction**, with their country, playing role, batting hand, bowling style, official reserve/base price, actual sold price and winning franchise reference. This is not the full 282-player candidate register; unsold and withdrawn candidates are not included in this 68-player pool.

The player and auction-sale fields are sourced from the open IPL auction dataset by **iplt20players.com**, released under **CC BY 4.0**. Credit: https://iplt20players.com/data. The official IPL auction page confirms the 2027 auction concluded with 68 players sold: https://www.iplt20.com/auction/2027.

The dataset is stored in:
- `src/auction.ts` — room creation data.
- `public/data/ipl-2027-sold-players.csv` — downloadable source snapshot.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Environment and authentication

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Production and Preview environments. The publishable key is safe for browser use; never put a Supabase secret/service-role key in Vite variables.

The app first attempts anonymous guest sign-in. If the provider is disabled, it now offers passwordless email-code sign-in as a fallback, so users can still create and join rooms without enabling Anonymous Sign-ins. Anonymous sessions are device/browser-specific: clearing browser data or switching devices creates a new identity. Email-code users can recover access by signing in with the same email.

## Database

The separate IPL-AUCTION Supabase project is `owdldiazokjqrjejuqdg`. Migrations are in `supabase/migrations/` and are applied in sequence (including the round-isolation fix in migration 0004). RLS restricts room reads to members. State-changing operations run through authenticated PostgreSQL functions; browser clients cannot directly write bids or sold results. Realtime is enabled for rooms, members, players and bids.

## Auction defaults

- Purse: ₹130 Cr per franchise (custom fantasy room purse)
- Squad cap: 25 players
- Overseas cap: 8 players
- Increments: ₹5 lakh below ₹1 Cr; ₹10 lakh from ₹1–2 Cr; ₹20 lakh from ₹2–5 Cr; ₹25 lakh above ₹5 Cr
- Timer: 20 seconds, reset on every valid bid
- Unsold players receive one re-entry pass after the initial player queue

## Important

This is a fan-made fantasy simulation, not affiliated with BCCI, IPL or any franchise. The displayed actual 2027 auction prices and winning teams are reference data only; they do not determine results in a friends' room.

## Development checks

```bash
npm run typecheck
npm run build
```
