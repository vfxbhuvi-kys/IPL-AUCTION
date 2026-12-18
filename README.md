# Auction Arena

A friends-only IPL-style fantasy player auction. Built with React, TypeScript, Vite and Supabase foundations.

## Current starter status

The current build provides a responsive auction-room interface, franchise purse dashboard, player lot view, per-franchise local bid buttons, bid activity feed, rules panel and a small sample player list. The countdown now starts after the first bid and automatically awards the lot to the leading franchise when it reaches zero. SOLD/UNSOLD results update the local browser state and franchise purse/squad totals.

**Important:** this is still a single-browser demo, not a multiplayer product. Room codes are labels only; friends cannot join across devices, and bids are not synchronized or stored in Supabase. Do not use it for a real-money auction.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

For local preview without Supabase configuration, leave `.env.local` unset. Local preview state is not shared between devices.

## Supabase setup

1. Create a Supabase project and enable Anonymous Sign-ins (or choose another authentication method).
2. Apply `supabase/migrations/0001_initial.sql` in the SQL Editor.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`.
4. Complete and test the client auth, invite-code membership and RPC/realtime wiring before using a live auction.

Never expose a Supabase service-role key in browser code.

## Player data

`public/data/players-sample.csv` and the in-app sample list are a small starter sample, **not the complete official IPL 2027 player pool**. Do not treat this sample as complete or infer missing player statistics or photos. Import and validate the final official list before running a full-pool auction.

Official references:
- https://www.iplt20.com/auction/2027
- https://www.iplt20.com/cms/files/jot2qw8s50z1/1C2rzkzPKzoAooxX6DUxJ2/315745fb3787fc1463c336b0e14e108b/TATA_IPL_2027_Auction_List_15th_December.pdf

Official IPL player-pool information is a reference only. Fantasy results created by friends in this app are separate and must never overwrite official IPL results. This fan-made project is not affiliated with BCCI, IPL or any franchise.

## Starter auction defaults

- Opening bid: player base price.
- Increments: ₹5 lakh below ₹1 Cr; ₹10 lakh from ₹1–2 Cr; ₹20 lakh from ₹2–5 Cr; ₹25 lakh above ₹5 Cr.
- Default purse: ₹130 Cr.
- Default squad cap: 25 players.
- Default overseas cap: 8 players.

The host must validate these settings for the chosen custom-auction format. Accelerated/unsold re-entry and full rules enforcement remain roadmap work.

## Roadmap

- Import and validate the complete official player pool.
- Implement authenticated room creation, invite codes and secure membership.
- Make bids, purse checks, squad limits, SOLD/UNSOLD and countdown server-authoritative; add authenticated room membership and Realtime sync.
- Add accelerated/unsold re-entry, reconnect recovery and multi-device Realtime tests.
- Add editable host rules, complete squad management, auction history and CSV export.

## Development checks

```bash
npm run typecheck
npm run build
```
