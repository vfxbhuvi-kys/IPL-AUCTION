create extension if not exists pgcrypto;

create table if not exists public.auction_rooms (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  name text not null default 'Auction Arena',
  host_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby','live','completed')),
  purse_cr numeric(8,2) not null default 130 check (purse_cr > 0),
  squad_limit integer not null default 25 check (squad_limit between 1 and 30),
  overseas_limit integer not null default 8 check (overseas_limit between 0 and 10),
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  franchise_code text,
  joined_at timestamptz not null default now(),
  primary key (room_id,user_id),
  unique (room_id,franchise_code)
);

create table if not exists public.auction_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  source_player_id text not null,
  player_name text not null,
  country text not null,
  role text not null,
  base_price_cr numeric(8,2) not null check (base_price_cr > 0),
  is_overseas boolean not null default false,
  status text not null default 'upcoming' check (status in ('upcoming','live','sold','unsold')),
  sold_to uuid references auth.users(id),
  sold_price_cr numeric(8,2),
  created_at timestamptz not null default now(),
  unique (room_id,source_player_id)
);

create table if not exists public.auction_bids (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  player_id uuid not null references public.auction_players(id) on delete cascade,
  bidder_user_id uuid not null references auth.users(id) on delete cascade,
  amount_cr numeric(8,2) not null check (amount_cr > 0),
  created_at timestamptz not null default now()
);

create index if not exists room_members_user_idx on public.room_members(user_id);
create index if not exists auction_players_room_status_idx on public.auction_players(room_id,status);
create index if not exists auction_bids_player_created_idx on public.auction_bids(player_id,created_at desc);

alter table public.auction_rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.auction_players enable row level security;
alter table public.auction_bids enable row level security;

-- Room creation is limited to authenticated users. Production policies and
-- server-side RPC validation must be completed before enabling live bidding.
create policy "authenticated users create rooms"
on public.auction_rooms for insert to authenticated
with check (auth.uid() = host_user_id);

create policy "members read their rooms"
on public.auction_rooms for select to authenticated
using (
  host_user_id = auth.uid()
  or exists (
    select 1 from public.room_members m
    where m.room_id = id and m.user_id = auth.uid()
  )
);

create policy "members read room membership"
on public.room_members for select to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1 from public.auction_rooms r
    where r.id = room_id and r.host_user_id = auth.uid()
  )
);

create policy "users join as themselves"
on public.room_members for insert to authenticated
with check (user_id = auth.uid());

create policy "room members read players"
on public.auction_players for select to authenticated
using (
  exists (select 1 from public.room_members m where m.room_id = room_id and m.user_id = auth.uid())
  or exists (select 1 from public.auction_rooms r where r.id = room_id and r.host_user_id = auth.uid())
);

create policy "room members read bids"
on public.auction_bids for select to authenticated
using (
  exists (select 1 from public.room_members m where m.room_id = room_id and m.user_id = auth.uid())
  or exists (select 1 from public.auction_rooms r where r.id = room_id and r.host_user_id = auth.uid())
);

-- Do not add client-side bid writes yet. Add a SECURITY DEFINER RPC that
-- validates room membership, auction state, increments, purse and squad rules.
