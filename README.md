# Auction Arena

A friends-only IPL-style fantasy auction built with React, TypeScript, Vite and Supabase.

## Multiplayer features

- Private rooms with shareable 8-character invite codes.
- Anonymous Supabase Auth sessions so friends can join without an account form.
- One franchise assignment per manager, with unique franchise ownership in each room.
- Realtime room, member, player and bid updates across devices.
- Host controls for starting the auction, marking no-bid lots unsold, closing expired lots and advancing to the next player.
- Server-side bid validation and atomic purse/squad/overseas-limit checks.
- 20-second bid timer that resets after each accepted bid.
- One accelerated re-entry pass for unsold players.
- Live purse, squad and overseas-player standings.
- Fantasy auction results are isolated per private room and never overwrite official IPL data.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Environment

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Production and Preview environments. The publishable key is safe for browser use; never put a Supabase secret/service-role key in Vite variables.

Enable **Anonymous Sign-ins** in Supabase Authentication settings. Anonymous sessions are device/browser-specific: clearing browser data or switching devices creates a new identity. Users should stay on the same device/browser during a room session.

## Database

The live project is `owdldiazokjqrjejuqdg`. Apply migrations in order:

1. `supabase/migrations/0001_initial.sql`
2. `supabase/migrations/0002_multiplayer_auction.sql`

The multiplayer schema and RPCs are deployed to the separate IPL-AUCTION Supabase project. RLS restricts reads to room members. Mutations go through authenticated server-side PostgreSQL functions; browser clients cannot write bids or sold results directly. Realtime is enabled for room, member, player and bid tables.

## Player data

The bundled pool in `src/auction.ts` is a small 8-player demo pool, not the complete official IPL 2027 auction list. Replace/import the verified official player list before a full-length auction; do not invent missing player details or photos.

Official references:
- https://www.iplt20.com/auction/2027
- https://www.iplt20.com/news/article/tata-ipl-2027-player-auction-list-announced

This is a fan-made fantasy simulation, not affiliated with BCCI, IPL or any franchise. Fantasy results created in this app are independent from official IPL auction results.

## Auction defaults

- Purse: ₹130 Cr per franchise
- Squad cap: 25 players
- Overseas cap: 8 players
- Increments: ₹5 lakh below ₹1 Cr; ₹10 lakh from ₹1–2 Cr; ₹20 lakh from ₹2–5 Cr; ₹25 lakh above ₹5 Cr
- Timer: 20 seconds, reset on every valid bid
- Unsold players receive one re-entry pass after the initial player queue

## Development checks

```bash
npm run typecheck
npm run build
```
