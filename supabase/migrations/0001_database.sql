-- The whole database, in one file. For a new Supabase project, run it once.
-- Later changes go in new files beside it, numbered from 0029. The live project already has all of this.

-- ---------- 0001_initial ----------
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

-- ---------- 0002_multiplayer_auction ----------
create schema if not exists private;

alter table public.auction_rooms add column if not exists current_player_id uuid references public.auction_players(id), add column if not exists bid_deadline timestamptz, add column if not exists updated_at timestamptz not null default now();
alter table public.auction_players add column if not exists batting text not null default '', add column if not exists bowling text not null default '', add column if not exists player_order integer not null default 0, add column if not exists reauction_count integer not null default 0 check (reauction_count between 0 and 1);
create index if not exists auction_players_order_idx on public.auction_players(room_id,status,player_order);
create index if not exists auction_bids_latest_idx on public.auction_bids(room_id,player_id,created_at desc);

drop policy if exists "authenticated users create rooms" on public.auction_rooms;
drop policy if exists "users join as themselves" on public.room_members;
drop policy if exists "members read their rooms" on public.auction_rooms;
drop policy if exists "members read room membership" on public.room_members;
drop policy if exists "room members read players" on public.auction_players;
drop policy if exists "room members read bids" on public.auction_bids;

create policy "room participants read rooms" on public.auction_rooms for select to authenticated using (
 host_user_id=(select auth.uid()) or exists(select 1 from public.room_members m where m.room_id=auction_rooms.id and m.user_id=(select auth.uid()))
);
create policy "room participants read members" on public.room_members for select to authenticated using (
 user_id=(select auth.uid()) or exists(select 1 from public.room_members mine where mine.room_id=room_members.room_id and mine.user_id=(select auth.uid()))
);
create policy "room participants read players" on public.auction_players for select to authenticated using (
 exists(select 1 from public.room_members m where m.room_id=auction_players.room_id and m.user_id=(select auth.uid()))
);
create policy "room participants read bids" on public.auction_bids for select to authenticated using (
 exists(select 1 from public.room_members m where m.room_id=auction_bids.room_id and m.user_id=(select auth.uid()))
);
grant usage on schema public to authenticated;
grant select on public.auction_rooms,public.room_members,public.auction_players,public.auction_bids to authenticated;

create or replace function private.create_auction_room(p_name text,p_display_name text,p_players jsonb,p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text;
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 v_code:=upper(substr(encode(gen_random_bytes(5),'hex'),1,8));
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order)
 select v_room.id,coalesce(nullif(x->>'id',''),row_number() over()::text),trim(x->>'name'),coalesce(nullif(x->>'country',''),'Unknown'),coalesce(nullif(x->>'role',''),'All-rounder'),(x->>'base')::numeric,coalesce((x->>'overseas')::boolean,false),coalesce(x->>'batting',''),coalesce(x->>'bowling',''),row_number() over()
 from jsonb_array_elements(p_players) x where coalesce(length(trim(x->>'name')),0)>0 and coalesce((x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 if v_room.status<>'lobby' and not exists(select 1 from public.room_members m where m.room_id=v_room.id and m.user_id=v_uid) then raise exception 'This auction has already started'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
  if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
  update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
  if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
  insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members; v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id<>p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=now() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids where player_id=p_player_id order by created_at desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr; elsif v_current<1 then v_next:=v_current+0.05; elsif v_current<2 then v_next:=v_current+0.10; elsif v_current<5 then v_next:=v_current+0.20; else v_next:=v_current+0.25; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas) into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr) values(p_room_id,p_player_id,v_uid,v_next);
 update public.auction_rooms set bid_deadline=now()+interval '20 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid,'deadline',now()+interval '20 seconds');
end $$;

create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can close a lot'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>now() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id for update;
 select * into v_bid from public.auction_bids where player_id=v_player.id order by created_at desc limit 1;
 if found and not p_force_unsold then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null and not p_force_unsold then 'sold' else 'unsold' end);
end $$;

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can advance the auction'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then select * into v_player from public.auction_players where room_id=p_room_id and status='unsold' and reauction_count=0 order by player_order limit 1 for update; end if;
 if not found then update public.auction_rooms set status='completed',updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live',reauction_count=case when status='unsold' then 1 else reauction_count end where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id);
end $$;

create or replace function public.create_auction_room(p_name text,p_display_name text,p_players jsonb,p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8) returns jsonb language sql security invoker set search_path='' as $$ select private.create_auction_room(p_name,p_display_name,p_players,p_purse,p_squad_limit,p_overseas_limit) $$;
create or replace function public.join_auction_room(p_code text,p_display_name text,p_franchise_code text) returns jsonb language sql security invoker set search_path='' as $$ select private.join_auction_room(p_code,p_display_name,p_franchise_code) $$;
create or replace function public.start_auction(p_room_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.start_auction(p_room_id) $$;
create or replace function public.place_auction_bid(p_room_id uuid,p_player_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.place_auction_bid(p_room_id,p_player_id) $$;
create or replace function public.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select private.close_auction_lot(p_room_id,p_force_unsold) $$;
create or replace function public.next_auction_lot(p_room_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.next_auction_lot(p_room_id) $$;

revoke all on all functions in schema private from public,anon;
grant usage on schema private to authenticated;
grant execute on function private.create_auction_room(text,text,jsonb,numeric,integer,integer) to authenticated;
grant execute on function private.join_auction_room(text,text,text) to authenticated;
grant execute on function private.start_auction(uuid) to authenticated;
grant execute on function private.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function private.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function private.next_auction_lot(uuid) to authenticated;
revoke all on function public.create_auction_room(text,text,jsonb,numeric,integer,integer) from public,anon;
revoke all on function public.join_auction_room(text,text,text) from public,anon;
revoke all on function public.start_auction(uuid) from public,anon;
revoke all on function public.place_auction_bid(uuid,uuid) from public,anon;
revoke all on function public.close_auction_lot(uuid,boolean) from public,anon;
revoke all on function public.next_auction_lot(uuid) from public,anon;
grant execute on function public.create_auction_room(text,text,jsonb,numeric,integer,integer) to authenticated;
grant execute on function public.join_auction_room(text,text,text) to authenticated;
grant execute on function public.start_auction(uuid) to authenticated;
grant execute on function public.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function public.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function public.next_auction_lot(uuid) to authenticated;

-- Final RLS hardening: avoid recursive room_members policies and qualify pgcrypto calls.
create or replace function private.is_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=auth.uid())
$$;
revoke all on function private.is_room_member(uuid) from public,anon;
grant execute on function private.is_room_member(uuid) to authenticated;
drop policy if exists "room participants read rooms" on public.auction_rooms;
drop policy if exists "room participants read members" on public.room_members;
drop policy if exists "room participants read players" on public.auction_players;
drop policy if exists "room participants read bids" on public.auction_bids;
create policy "room participants read rooms" on public.auction_rooms for select to authenticated using (host_user_id=(select auth.uid()) or (select private.is_room_member(auction_rooms.id)));
create policy "room participants read members" on public.room_members for select to authenticated using (user_id=(select auth.uid()) or (select private.is_room_member(room_members.room_id)));
create policy "room participants read players" on public.auction_players for select to authenticated using ((select private.is_room_member(auction_players.room_id)));
create policy "room participants read bids" on public.auction_bids for select to authenticated using ((select private.is_room_member(auction_bids.room_id)));
create or replace function private.create_auction_room(p_name text,p_display_name text,p_players jsonb,p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text;
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 v_code:=upper(substr(encode(public.gen_random_bytes(5),'hex'),1,8));
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit) values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order)
 select v_room.id,coalesce(nullif(x->>'id',''),row_number() over()::text),trim(x->>'name'),coalesce(nullif(x->>'country',''),'Unknown'),coalesce(nullif(x->>'role',''),'All-rounder'),(x->>'base')::numeric,coalesce((x->>'overseas')::boolean,false),coalesce(x->>'batting',''),coalesce(x->>'bowling',''),row_number() over() from jsonb_array_elements(p_players) x where coalesce(length(trim(x->>'name')),0)>0 and coalesce((x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

-- Keep bid history across the one unsold re-entry round without carrying the old leader forward.
alter table public.auction_bids add column if not exists round_no integer not null default 0 check (round_no between 0 and 1);
create index if not exists auction_bids_round_idx on public.auction_bids(player_id,round_no,created_at desc);
create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members; v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id<>p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=now() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids where player_id=p_player_id and round_no=v_player.reauction_count order by created_at desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr; elsif v_current<1 then v_next:=v_current+0.05; elsif v_current<2 then v_next:=v_current+0.10; elsif v_current<5 then v_next:=v_current+0.20; else v_next:=v_current+0.25; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas) into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no) values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count);
 update public.auction_rooms set bid_deadline=now()+interval '20 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid,'deadline',now()+interval '20 seconds');
end $$;

-- ---------- 0003_room_limits_and_official_player_data ----------
-- Room limits, stronger invite codes, official 2027 sale references, and correct round closure.
alter table public.auction_players
  add column if not exists actual_sold_price_cr numeric,
  add column if not exists actual_winner text,
  add column if not exists auction_set text;

create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text;
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_code:=upper(substr(encode(public.gen_random_bytes(6),'hex'),1,12));
   exit when not exists(select 1 from public.auction_rooms where invite_code=v_code);
 end loop;
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set','')
 from jsonb_array_elements(p_players) with ordinality as t(x,ord)
 where coalesce(length(trim(t.x->>'name')),0)>0 and coalesce((t.x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if v_room.status<>'lobby' and not found then raise exception 'This auction has already started'; end if;
 if found then
   if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=10 then raise exception 'This room already has 10 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can close a lot'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>now() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id for update;
 select * into v_bid from public.auction_bids where player_id=v_player.id and round_no=v_player.reauction_count order by created_at desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then
   update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else
   update public.auction_players set status='unsold' where id=v_player.id;
 end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end);
end $$;

-- ---------- 0004_fix_reauction_bid_rounds ----------
create index if not exists auction_bids_round_latest_idx on public.auction_bids(room_id,player_id,round_no,created_at desc);

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id<>p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=now() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by created_at desc,id desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count);
 update public.auction_rooms set bid_deadline=now()+interval '20 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid,'round_no',v_player.reauction_count,'deadline',now()+interval '20 seconds');
end $$;

create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can close a lot'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>now() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'Active lot is not valid'; end if;
 select * into v_bid from public.auction_bids where room_id=p_room_id and player_id=v_player.id and round_no=v_player.reauction_count order by created_at desc,id desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end,'round_no',v_player.reauction_count);
end $$;

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can advance the auction'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then select * into v_player from public.auction_players where room_id=p_room_id and status='unsold' and reauction_count=0 order by player_order limit 1 for update; end if;
 if not found then update public.auction_rooms set status='completed',updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live',reauction_count=case when status='unsold' then 1 else reauction_count end where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id,'round_no',case when v_player.status='unsold' then 1 else 0 end);
end $$;

create or replace function public.place_auction_bid(p_room_id uuid,p_player_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.place_auction_bid(p_room_id,p_player_id) $$;
create or replace function public.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select private.close_auction_lot(p_room_id,p_force_unsold) $$;
create or replace function public.next_auction_lot(p_room_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.next_auction_lot(p_room_id) $$;
grant execute on function private.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function private.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function private.next_auction_lot(uuid) to authenticated;
grant execute on function public.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function public.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function public.next_auction_lot(uuid) to authenticated;

-- ---------- 0005_fix_room_creation_and_lot_closing ----------
-- 1. Room creation called public.gen_random_bytes, but pgcrypto lives in "extensions".
create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text;
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_code:=upper(substr(encode(extensions.gen_random_bytes(6),'hex'),1,12));
   exit when not exists(select 1 from public.auction_rooms where invite_code=v_code);
 end loop;
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set','')
 from jsonb_array_elements(p_players) with ordinality as t(x,ord)
 where coalesce(length(trim(t.x->>'name')),0)>0 and coalesce((t.x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

-- 2. Bids: the leader is the highest amount (created_at is the transaction start time, so
--    two near-simultaneous bids could sort the wrong way). p_expected_cr stops a tap from
--    paying more than the price shown on the button.
create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid,p_expected_cr numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id is distinct from p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=clock_timestamp() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by amount_cr desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 if p_expected_cr is not null and p_expected_cr<>v_next then raise exception 'Someone bid first. The price is now % Cr', v_next; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no,created_at)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count,clock_timestamp());
 update public.auction_rooms set bid_deadline=clock_timestamp()+interval '20 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid);
end $$;

-- The old two-argument form stays for already-deployed clients.
create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid)
returns jsonb language sql security definer set search_path='' as $$ select private.place_auction_bid(p_room_id,p_player_id,null::numeric) $$;

create or replace function public.place_auction_bid(p_room_id uuid,p_player_id uuid,p_expected_cr numeric)
returns jsonb language sql security invoker set search_path='' as $$ select private.place_auction_bid(p_room_id,p_player_id,p_expected_cr) $$;

-- 3. Closing a lot: any member may settle an expired bid, so an absent host cannot
--    freeze the room. A lot with no bids closes only through the host's "unsold".
create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids; v_host boolean;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 v_host:=v_room.host_user_id=v_uid;
 if p_force_unsold and not v_host then raise exception 'Only the host can mark a player unsold'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>clock_timestamp() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'Active lot is not valid'; end if;
 select * into v_bid from public.auction_bids where room_id=p_room_id and player_id=v_player.id and round_no=v_player.reauction_count order by amount_cr desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if not p_force_unsold and v_bid.id is null then raise exception 'No bids on this player yet'; end if;
 if v_bid.id is not null then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end);
end $$;

-- 4. Lets clients correct for a wrong device clock.
create or replace function public.server_now() returns timestamptz language sql volatile security invoker set search_path='' as $$ select clock_timestamp() $$;

revoke all on function private.place_auction_bid(uuid,uuid,numeric) from public,anon;
revoke all on function public.place_auction_bid(uuid,uuid,numeric) from public,anon;
revoke all on function public.server_now() from public,anon;
grant execute on function private.place_auction_bid(uuid,uuid,numeric) to authenticated;
grant execute on function public.place_auction_bid(uuid,uuid,numeric) to authenticated;
grant execute on function public.server_now() to authenticated;

-- ---------- 0006_short_codes_and_auto_auction ----------
-- 4-character join codes, a 7-second clock that starts by itself, and lots that
-- close and advance without the host.

-- When the next player may be called, set as a lot closes so the result stays on screen.
alter table public.auction_rooms add column if not exists next_lot_at timestamptz;

create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text; v_bytes bytea;
 -- No 0/O or 1/I, which are easy to misread when a code is shared.
 v_alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_bytes:=extensions.gen_random_bytes(4);
   select string_agg(substr(v_alphabet,get_byte(v_bytes,i)%32+1,1),'' order by i) into v_code from generate_series(0,3) i;
   -- Always a mix of letters and numbers.
   exit when v_code ~ '[A-Z]' and v_code ~ '[0-9]' and not exists(select 1 from public.auction_rooms where invite_code=v_code);
 end loop;
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set','')
 from jsonb_array_elements(p_players) with ordinality as t(x,ord)
 where coalesce(length(trim(t.x->>'name')),0)>0 and coalesce((t.x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid,p_expected_cr numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id is distinct from p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=clock_timestamp() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by amount_cr desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 if p_expected_cr is not null and p_expected_cr<>v_next then raise exception 'Someone bid first. The price is now % Cr', v_next; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no,created_at)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count,clock_timestamp());
 update public.auction_rooms set bid_deadline=clock_timestamp()+interval '7 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid);
end $$;

-- Any member's device may close an expired lot: sold to the top bid, otherwise unsold.
create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if p_force_unsold and v_room.host_user_id<>v_uid then raise exception 'Only the host can mark a player unsold'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and (v_room.bid_deadline is null or v_room.bid_deadline>clock_timestamp()) then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'Active lot is not valid'; end if;
 select * into v_bid from public.auction_bids where room_id=p_room_id and player_id=v_player.id and round_no=v_player.reauction_count order by amount_cr desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,next_lot_at=clock_timestamp()+interval '3 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end);
end $$;

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 if v_room.next_lot_at>clock_timestamp() then raise exception 'The next player is not due yet'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then select * into v_player from public.auction_players where room_id=p_room_id and status='unsold' and reauction_count=0 order by player_order limit 1 for update; end if;
 if not found then update public.auction_rooms set status='completed',next_lot_at=null,updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live',reauction_count=case when status='unsold' then 1 else reauction_count end where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id);
end $$;

-- Auctions already running were waiting for a first bid; give their lot a clock.
update public.auction_rooms set bid_deadline=clock_timestamp()+interval '7 seconds'
where status='live' and current_player_id is not null and bid_deadline is null;

-- ---------- 0007_pause_and_resume ----------
-- The host can pause a running auction. Resuming gives the open lot the time it had left.
alter table public.auction_rooms add column if not exists paused_at timestamptz;

-- One guard covers bids, lot closing, skipping and calling the next player:
-- while paused, the lot and its timer cannot change.
create or replace function private.hold_while_paused() returns trigger language plpgsql set search_path='' as $$
begin
 if old.paused_at is not null and new.paused_at is not null and (new.status<>old.status
   or new.current_player_id is distinct from old.current_player_id or new.bid_deadline is distinct from old.bid_deadline)
 then raise exception 'The auction is paused'; end if;
 return new;
end $$;
drop trigger if exists hold_while_paused on public.auction_rooms;
create trigger hold_while_paused before update on public.auction_rooms for each row execute function private.hold_while_paused();

create or replace function private.set_auction_paused(p_room_id uuid,p_paused boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms; v_held interval;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can pause the auction'; end if;
 if v_room.status<>'live' then raise exception 'The auction is not running'; end if;
 if p_paused then
   update public.auction_rooms set paused_at=coalesce(paused_at,clock_timestamp()),updated_at=now() where id=p_room_id;
 elsif v_room.paused_at is not null then
   v_held:=clock_timestamp()-v_room.paused_at;
   -- At least 3 seconds after resuming, so nobody loses a player to a half-second clock.
   update public.auction_rooms set paused_at=null,
     bid_deadline=case when bid_deadline is not null then greatest(bid_deadline+v_held,clock_timestamp()+interval '3 seconds') end,
     next_lot_at=next_lot_at+v_held,updated_at=now() where id=p_room_id;
 end if;
end $$;

create or replace function public.set_auction_paused(p_room_id uuid,p_paused boolean) returns void
language sql security invoker set search_path='' as $$ select private.set_auction_paused(p_room_id,p_paused) $$;

revoke all on function private.set_auction_paused(uuid,boolean) from public,anon;
revoke all on function public.set_auction_paused(uuid,boolean) from public,anon;
grant execute on function private.set_auction_paused(uuid,boolean) to authenticated;
grant execute on function public.set_auction_paused(uuid,boolean) to authenticated;

-- ---------- 0008_jump_bids_close_room_past_teams ----------
-- Jump bids (+5 / +10 Cr), closing a room, and the past franchises.

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid,p_expected_cr numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id is distinct from p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=clock_timestamp() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by amount_cr desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 if p_expected_cr is not null and p_expected_cr<>v_next then
   -- Otherwise it must be a jump of exactly 5 or 10 Cr on the price shown.
   if p_expected_cr not in (coalesce(v_current,v_player.base_price_cr)+5,coalesce(v_current,v_player.base_price_cr)+10)
   then raise exception 'Someone bid first. The price is now % Cr', v_next; end if;
   v_next:=p_expected_cr;
 end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no,created_at)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count,clock_timestamp());
 update public.auction_rooms set bid_deadline=clock_timestamp()+interval '7 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid);
end $$;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if v_room.status<>'lobby' and not found then raise exception 'This auction has already started'; end if;
 if found then
   if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=10 then raise exception 'This room already has 10 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

-- Deleting the room also removes its members, players and bids.
create or replace function private.close_auction_room(p_room_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.auction_rooms where id=p_room_id and host_user_id=auth.uid();
 if not found then raise exception 'Only the host can close the room'; end if;
end $$;

create or replace function public.close_auction_room(p_room_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.close_auction_room(p_room_id) $$;

revoke all on function private.close_auction_room(uuid) from public,anon;
revoke all on function public.close_auction_room(uuid) from public,anon;
grant execute on function private.close_auction_room(uuid) to authenticated;
grant execute on function public.close_auction_room(uuid) to authenticated;

-- ---------- 0009_retained_players ----------
-- Real retentions: kept players join their team when the auction starts.

alter table public.auction_players add column if not exists retained_by text;
alter table public.auction_rooms add column if not exists pool_size integer check (pool_size between 1 and 500);

create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text; v_bytes bytea;
 -- No 0/O or 1/I, which are easy to misread when a code is shared.
 v_alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_bytes:=extensions.gen_random_bytes(4);
   select string_agg(substr(v_alphabet,get_byte(v_bytes,i)%32+1,1),'' order by i) into v_code from generate_series(0,3) i;
   -- Always a mix of letters and numbers.
   exit when v_code ~ '[A-Z]' and v_code ~ '[0-9]' and not exists(select 1 from public.auction_rooms where invite_code=v_code);
 end loop;
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set,retained_by)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set',''),nullif(t.x->>'retainedBy','')
 from jsonb_array_elements(p_players) with ordinality as t(x,ord)
 where coalesce(length(trim(t.x->>'name')),0)>0 and coalesce((t.x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 if v_room.pool_size is not null then
   update public.auction_players p set status='sold',sold_to=m.user_id,sold_price_cr=p.actual_sold_price_cr,player_order=0
   from public.room_members m where p.room_id=p_room_id and m.room_id=p_room_id and m.franchise_code=p.retained_by;
   delete from public.auction_players where room_id=p_room_id and status='upcoming' and id not in (
     select id from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit v_room.pool_size);
   update public.auction_players p set player_order=q.n from (
     select id,row_number() over(order by player_order) n from public.auction_players where room_id=p_room_id and status='upcoming') q
   where p.id=q.id;
 end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.set_room_retention(p_room_id uuid,p_pool_size integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set pool_size=p_pool_size where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can set retentions before the auction'; end if;
end $$;

create or replace function public.set_room_retention(p_room_id uuid,p_pool_size integer) returns void
language sql security invoker set search_path='' as $$ select private.set_room_retention(p_room_id,p_pool_size) $$;

revoke all on function private.set_room_retention(uuid,integer) from public,anon;
revoke all on function public.set_room_retention(uuid,integer) from public,anon;
grant execute on function private.set_room_retention(uuid,integer) to authenticated;
grant execute on function public.set_room_retention(uuid,integer) to authenticated;

-- ---------- 0010_speed_late_join_pick_retentions ----------
-- Faster reads for big rooms, joining after the start, and managers picking their own retentions.

-- The membership check ran once for every row read. This runs it once per request.
create or replace function private.my_room_ids() returns setof uuid language sql stable security definer set search_path='' as $$
 select m.room_id from public.room_members m where m.user_id=auth.uid()
$$;
revoke all on function private.my_room_ids() from public,anon;
grant execute on function private.my_room_ids() to authenticated;

alter policy "room participants read players" on public.auction_players using (room_id in (select private.my_room_ids()));
alter policy "room participants read bids" on public.auction_bids using (room_id in (select private.my_room_ids()));

-- The room row changes with every bid and lot, so these two only multiplied the realtime traffic.
do $$ declare t text; begin
 foreach t in array array['auction_players','auction_bids'] loop
  if exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
   execute format('alter publication supabase_realtime drop table public.%I', t);
  end if;
 end loop;
end $$;

alter table public.room_members add column if not exists retained text[] not null default '{}';

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=15 then raise exception 'This room already has 15 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 if v_room.pool_size is not null then
   update public.auction_players p set status='sold',sold_to=m.user_id,sold_price_cr=p.actual_sold_price_cr,player_order=0
   from public.room_members m where p.room_id=p_room_id and m.room_id=p_room_id and m.franchise_code=p.retained_by and p.source_player_id=any(m.retained);
   delete from public.auction_players where room_id=p_room_id and status='upcoming' and id not in (
     select id from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit v_room.pool_size);
   update public.auction_players p set player_order=q.n from (
     select id,row_number() over(order by player_order) n from public.auction_players where room_id=p_room_id and status='upcoming') q
   where p.id=q.id;
 end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.set_my_retentions(p_room_id uuid,p_ids text[])
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer; v_cost numeric; v_overseas integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'lobby' or v_room.pool_size is null then raise exception 'Retentions are closed'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid;
 if not found then raise exception 'You are not in this room'; end if;
 select count(*),coalesce(sum(actual_sold_price_cr),0),count(*) filter(where is_overseas) into v_count,v_cost,v_overseas
 from public.auction_players where room_id=p_room_id and retained_by=v_member.franchise_code and source_player_id=any(p_ids);
 if v_count<>cardinality(p_ids) then raise exception 'You can only retain your team''s players'; end if;
 if v_cost>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_overseas>v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 update public.room_members set retained=p_ids where room_id=p_room_id and user_id=v_uid;
 -- Lets every screen in the lobby refresh.
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.set_my_retentions(p_room_id uuid,p_ids text[]) returns void
language sql security invoker set search_path='' as $$ select private.set_my_retentions(p_room_id,p_ids) $$;

revoke all on function private.set_my_retentions(uuid,text[]) from public,anon;
revoke all on function public.set_my_retentions(uuid,text[]) from public,anon;
grant execute on function private.set_my_retentions(uuid,text[]) to authenticated;
grant execute on function public.set_my_retentions(uuid,text[]) to authenticated;

-- ---------- 0011_change_team ----------
-- A manager can move to a free team while the room is still in the lobby.

create or replace function private.change_my_team(p_room_id uuid,p_franchise_code text)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms;
begin
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'lobby' then raise exception 'Teams are locked once the auction starts'; end if;
 if exists(select 1 from public.room_members where room_id=p_room_id and franchise_code=p_franchise_code and user_id<>v_uid) then raise exception 'That franchise is already taken'; end if;
 -- Players picked from the old team no longer apply.
 update public.room_members set franchise_code=p_franchise_code,retained='{}' where room_id=p_room_id and user_id=v_uid;
 if not found then raise exception 'You are not in this room'; end if;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.change_my_team(p_room_id uuid,p_franchise_code text) returns void
language sql security invoker set search_path='' as $$ select private.change_my_team(p_room_id,p_franchise_code) $$;

revoke all on function private.change_my_team(uuid,text) from public,anon;
revoke all on function public.change_my_team(uuid,text) from public,anon;
grant execute on function private.change_my_team(uuid,text) to authenticated;
grant execute on function public.change_my_team(uuid,text) to authenticated;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is null and exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=coalesce(franchise_code,p_franchise_code) where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=15 then raise exception 'This room already has 15 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

-- ---------- 0012_kick_manager ----------
-- The host can remove a manager.

alter table public.auction_rooms add column if not exists banned uuid[] not null default '{}';

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 if v_uid=any(v_room.banned) then raise exception 'The host removed you from this room'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is null and exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=coalesce(franchise_code,p_franchise_code) where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=15 then raise exception 'This room already has 15 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.kick_manager(p_room_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms; v_last integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can remove a manager'; end if;
 if p_user_id=v_room.host_user_id then raise exception 'The host cannot be removed'; end if;
 if v_room.status='completed' then raise exception 'The auction has ended'; end if;
 delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 if not found then raise exception 'That manager is not in this room'; end if;
 delete from public.auction_bids where room_id=p_room_id and bidder_user_id=p_user_id;
 -- Their players go back to the end of the queue.
 select coalesce(max(player_order),0) into v_last from public.auction_players where room_id=p_room_id;
 update public.auction_players p set status='upcoming',sold_to=null,sold_price_cr=null,reauction_count=0,player_order=v_last+q.n
 from (select id,row_number() over(order by player_order,id) n from public.auction_players where room_id=p_room_id and sold_to=p_user_id) q
 where p.id=q.id;
 -- A fresh clock for the open lot, since its leader may have just gone. A paused clock stays as it is.
 update public.auction_rooms set banned=array_append(banned,p_user_id),updated_at=now(),
   bid_deadline=case when paused_at is null and bid_deadline is not null then clock_timestamp()+interval '7 seconds' else bid_deadline end
 where id=p_room_id;
end $$;

create or replace function public.kick_manager(p_room_id uuid,p_user_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.kick_manager(p_room_id,p_user_id) $$;

revoke all on function private.kick_manager(uuid,uuid) from public,anon;
revoke all on function public.kick_manager(uuid,uuid) from public,anon;
grant execute on function private.kick_manager(uuid,uuid) to authenticated;
grant execute on function public.kick_manager(uuid,uuid) to authenticated;

-- ---------- 0013_retain_limit ----------
-- A manager can retain at most 8 players.

create or replace function private.set_my_retentions(p_room_id uuid,p_ids text[])
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer; v_cost numeric; v_overseas integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'lobby' or v_room.pool_size is null then raise exception 'Retentions are closed'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid;
 if not found then raise exception 'You are not in this room'; end if;
 select count(*),coalesce(sum(actual_sold_price_cr),0),count(*) filter(where is_overseas) into v_count,v_cost,v_overseas
 from public.auction_players where room_id=p_room_id and retained_by=v_member.franchise_code and source_player_id=any(p_ids);
 if v_count<>cardinality(p_ids) then raise exception 'You can only retain your team''s players'; end if;
 if v_cost>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>8 then raise exception 'You can retain up to 8 players'; end if;
 if v_count>v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_overseas>v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 update public.room_members set retained=p_ids where room_id=p_room_id and user_id=v_uid;
 -- Lets every screen in the lobby refresh.
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

-- ---------- 0014_open_rooms ----------
-- Auctions a host chooses to show on the home page.

alter table public.auction_rooms add column if not exists listed boolean not null default false;

create or replace function private.set_room_listed(p_room_id uuid,p_listed boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set listed=p_listed where id=p_room_id and host_user_id=auth.uid();
 if not found then raise exception 'Only the host can do that'; end if;
end $$;

-- Only these few fields leave the room, and only for signed-in people the host has not removed.
-- Rooms untouched for three hours are treated as abandoned.
create or replace function private.list_open_rooms()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) - 'created_at' order by q.created_at desc),'[]'::jsonb) from (
   select r.invite_code code, r.name, r.status, r.created_at, r.host_user_id=auth.uid() mine,
     (select m.display_name from public.room_members m where m.room_id=r.id and m.user_id=r.host_user_id) host,
     (select count(*) from public.room_members m where m.room_id=r.id) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;

create or replace function public.set_room_listed(p_room_id uuid,p_listed boolean) returns void
language sql security invoker set search_path='' as $$ select private.set_room_listed(p_room_id,p_listed) $$;
create or replace function public.list_open_rooms() returns jsonb
language sql stable security invoker set search_path='' as $$ select private.list_open_rooms() $$;

revoke all on function private.set_room_listed(uuid,boolean), public.set_room_listed(uuid,boolean), private.list_open_rooms(), public.list_open_rooms() from public,anon;
grant execute on function private.set_room_listed(uuid,boolean), public.set_room_listed(uuid,boolean), private.list_open_rooms(), public.list_open_rooms() to authenticated;

-- ---------- 0015_pick_next_player ----------
-- The host can choose which waiting player is auctioned next.

create or replace function private.pick_next_player(p_room_id uuid,p_player_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can choose the next player'; end if;
 if v_room.status<>'live' then raise exception 'The auction is not running'; end if;
 perform 1 from public.auction_players where id=p_player_id and room_id=p_room_id
   and (status='upcoming' or (status='unsold' and reauction_count=0));
 if not found then raise exception 'That player is not waiting to be auctioned'; end if;
 -- The pick takes the front place in the queue and those ahead of it move back one.
 with queue as (
   select id,player_order from public.auction_players where room_id=p_room_id and (status='upcoming' or id=p_player_id)
 ), places as (
   select player_order,row_number() over(order by player_order,id) n from queue
 ), moved as (
   select id,row_number() over(order by (id<>p_player_id),player_order,id) n from queue
 )
 update public.auction_players p set player_order=places.player_order
 from moved join places using(n) where p.id=moved.id;
 -- A picked unsold player is queued again, as their one second chance.
 update public.auction_players set status='upcoming',reauction_count=1 where id=p_player_id and status='unsold';
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.pick_next_player(p_room_id uuid,p_player_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.pick_next_player(p_room_id,p_player_id) $$;

revoke all on function private.pick_next_player(uuid,uuid) from public,anon;
revoke all on function public.pick_next_player(uuid,uuid) from public,anon;
grant execute on function private.pick_next_player(uuid,uuid) to authenticated;
grant execute on function public.pick_next_player(uuid,uuid) to authenticated;

-- ---------- 0016_unsold_stays_unsold ----------
-- An unsold player does not come back.

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 if v_room.next_lot_at>clock_timestamp() then raise exception 'The next player is not due yet'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then update public.auction_rooms set status='completed',next_lot_at=null,updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live' where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id);
end $$;

create or replace function private.pick_next_player(p_room_id uuid,p_player_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can choose the next player'; end if;
 if v_room.status<>'live' then raise exception 'The auction is not running'; end if;
 perform 1 from public.auction_players where id=p_player_id and room_id=p_room_id and status='upcoming';
 if not found then raise exception 'That player is not waiting to be auctioned'; end if;
 -- The pick takes the front place in the queue and those ahead of it move back one.
 with queue as (
   select id,player_order from public.auction_players where room_id=p_room_id and status='upcoming'
 ), places as (
   select player_order,row_number() over(order by player_order,id) n from queue
 ), moved as (
   select id,row_number() over(order by (id<>p_player_id),player_order,id) n from queue
 )
 update public.auction_players p set player_order=places.player_order
 from moved join places using(n) where p.id=moved.id;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

-- ---------- 0017_kick_removes_players_end_auction ----------
-- A removed manager's players leave the auction with them, and the host can end the auction early.

create or replace function private.kick_manager(p_room_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can remove a manager'; end if;
 if p_user_id=v_room.host_user_id then raise exception 'The host cannot be removed'; end if;
 if v_room.status='completed' then raise exception 'The auction has ended'; end if;
 delete from public.room_members where room_id=p_room_id and user_id=p_user_id;
 if not found then raise exception 'That manager is not in this room'; end if;
 delete from public.auction_bids where room_id=p_room_id and bidder_user_id=p_user_id;
 delete from public.auction_players where room_id=p_room_id and sold_to=p_user_id;
 -- A fresh clock for the open lot, since its leader may have just gone. A paused clock stays as it is.
 update public.auction_rooms set banned=array_append(banned,p_user_id),updated_at=now(),
   bid_deadline=case when paused_at is null and bid_deadline is not null then clock_timestamp()+interval '7 seconds' else bid_deadline end
 where id=p_room_id;
end $$;

create or replace function private.end_auction(p_room_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from auth.uid() then raise exception 'Only the host can end the auction'; end if;
 if v_room.status<>'live' then raise exception 'The auction is not running'; end if;
 -- The open lot goes to its top bidder, if it has one.
 select * into v_player from public.auction_players where id=v_room.current_player_id for update;
 if found then
   select * into v_bid from public.auction_bids where player_id=v_player.id and round_no=v_player.reauction_count order by amount_cr desc limit 1;
   if found then
     update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
   end if;
 end if;
 update public.auction_players set status='unsold' where room_id=p_room_id and status in ('upcoming','live');
 update public.auction_rooms set status='completed',current_player_id=null,bid_deadline=null,next_lot_at=null,paused_at=null,updated_at=now() where id=p_room_id;
end $$;

create or replace function public.end_auction(p_room_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.end_auction(p_room_id) $$;

revoke all on function private.end_auction(uuid) from public,anon;
revoke all on function public.end_auction(uuid) from public,anon;
grant execute on function private.end_auction(uuid) to authenticated;
grant execute on function public.end_auction(uuid) to authenticated;

-- ---------- 0018_car_and_bike_rooms ----------
-- A room auctions cricketers, cars or bikes. Bidding and results work the same way for all three.

alter table public.auction_rooms add column if not exists kind text not null default 'cricket' check (kind in ('cricket','car','bike'));

create or replace function private.set_room_kind(p_room_id uuid,p_kind text)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set kind=p_kind where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can choose this before the auction'; end if;
end $$;

-- So the join screen can show the right teams or garages before joining.
create or replace function private.room_kind(p_code text)
returns text language sql stable security definer set search_path='' as $$
 select kind from public.auction_rooms where auth.uid() is not null and invite_code=upper(trim(p_code))
$$;

create or replace function private.list_open_rooms()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) - 'created_at' order by q.created_at desc),'[]'::jsonb) from (
   select r.invite_code code, r.name, r.status, r.kind, r.created_at, r.host_user_id=auth.uid() mine,
     (select m.display_name from public.room_members m where m.room_id=r.id and m.user_id=r.host_user_id) host,
     (select count(*) from public.room_members m where m.room_id=r.id) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;

create or replace function public.set_room_kind(p_room_id uuid,p_kind text) returns void
language sql security invoker set search_path='' as $$ select private.set_room_kind(p_room_id,p_kind) $$;
create or replace function public.room_kind(p_code text) returns text
language sql stable security invoker set search_path='' as $$ select private.room_kind(p_code) $$;

revoke all on function private.set_room_kind(uuid,text), public.set_room_kind(uuid,text), private.room_kind(text), public.room_kind(text) from public,anon;
grant execute on function private.set_room_kind(uuid,text), public.set_room_kind(uuid,text), private.room_kind(text), public.room_kind(text) to authenticated;

-- ---------- 0019_marvel_rooms ----------
-- Rooms can also auction Marvel characters.
alter table public.auction_rooms drop constraint if exists auction_rooms_kind_check;
alter table public.auction_rooms add constraint auction_rooms_kind_check check (kind in ('cricket','car','bike','marvel'));

-- ---------- 0020_manager_limit ----------
-- Car, bike and Marvel hosts choose how many managers can join.

alter table public.auction_rooms add column if not exists max_managers integer not null default 15 check (max_managers between 2 and 15);

create or replace function private.set_room_limit(p_room_id uuid,p_max integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set max_managers=p_max where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can choose this before the auction'; end if;
end $$;

create or replace function public.set_room_limit(p_room_id uuid,p_max integer) returns void
language sql security invoker set search_path='' as $$ select private.set_room_limit(p_room_id,p_max) $$;

revoke all on function private.set_room_limit(uuid,integer), public.set_room_limit(uuid,integer) from public,anon;
grant execute on function private.set_room_limit(uuid,integer), public.set_room_limit(uuid,integer) to authenticated;

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 if v_uid=any(v_room.banned) then raise exception 'The host removed you from this room'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is null and exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=coalesce(franchise_code,p_franchise_code) where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=v_room.max_managers then raise exception 'This room already has % managers', v_room.max_managers; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

create or replace function private.list_open_rooms()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) - 'created_at' order by q.created_at desc),'[]'::jsonb) from (
   select r.invite_code code, r.name, r.status, r.kind, r.max_managers max, r.created_at, r.host_user_id=auth.uid() mine,
     (select m.display_name from public.room_members m where m.room_id=r.id and m.user_id=r.host_user_id) host,
     (select count(*) from public.room_members m where m.room_id=r.id) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;

-- ---------- 0021_owner ----------
-- Marks the site owner. Looked up by their account, so nobody can claim it by typing the name.

create or replace function private.owner_id()
returns uuid language sql stable security definer set search_path='' as $$
 select id from auth.users where auth.uid() is not null and email='bhuvanesh@players.auction-arena.invalid'
$$;

create or replace function public.owner_id() returns uuid
language sql stable security invoker set search_path='' as $$ select private.owner_id() $$;

revoke all on function private.owner_id(), public.owner_id() from public,anon;
grant execute on function private.owner_id(), public.owner_id() to authenticated;

-- ---------- 0022_money_and_account_fixes ----------
-- Prices come from the host's browser, so the table refuses any that would create money.
-- shortcut: a host can still understate a retention price; checking that needs a player price list in the database.
alter table public.auction_players add constraint auction_players_prices_not_negative
  check (actual_sold_price_cr >= 0 and sold_price_cr >= 0);

-- Deleting an account that had bought players failed. They now leave with it, as when a manager is removed.
alter table public.auction_players drop constraint auction_players_sold_to_fkey,
  add constraint auction_players_sold_to_fkey foreign key (sold_to) references auth.users(id) on delete cascade;

-- ---------- 0023_retention_prices ----------
-- Retention prices come from this list, not from the host's browser. A test checks it against src/players.json;
-- when that file is refreshed, add a migration that updates these rows.
create table if not exists public.player_prices(player_id text primary key, team text not null, price_cr numeric(8,2) not null check (price_cr >= 0));
alter table public.player_prices enable row level security;
revoke all on public.player_prices from public, anon, authenticated;

create or replace function private.price_retention() returns trigger language plpgsql set search_path='' as $$
begin
 select team, price_cr into new.retained_by, new.actual_sold_price_cr from public.player_prices where player_id=new.source_player_id;
 if not found then raise exception 'That player cannot be retained'; end if;
 return new;
end $$;

drop trigger if exists price_retention on public.auction_players;
create trigger price_retention before insert on public.auction_players
 for each row when (new.retained_by is not null) execute function private.price_retention();

-- ---------- 0024_signup_limit ----------
-- At most 20 new accounts an hour from one network, so a script cannot make thousands.
create table if not exists private.signup_attempts(ip text not null, at timestamptz not null default now());
create index if not exists signup_attempts_ip_at on private.signup_attempts(ip, at);

-- Only the register function, which runs as service_role, may call this. Addresses are kept for an hour.
create or replace function public.allow_signup(p_ip text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from private.signup_attempts where at < now() - interval '1 hour';
 if (select count(*) from private.signup_attempts where ip=p_ip) >= 20 then return false; end if;
 insert into private.signup_attempts(ip) values (p_ip);
 return true;
end $$;
revoke all on function public.allow_signup(text) from public, anon, authenticated;
grant execute on function public.allow_signup(text) to service_role;

-- ---------- 0025_trades_and_cleanup ----------
-- Managers can trade after a cricket or Marvel auction, and rooms untouched for 30 days are removed.

create table if not exists public.auction_trades(
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  give_player uuid not null references public.auction_players(id) on delete cascade,
  get_player uuid not null references public.auction_players(id) on delete cascade,
  cash_cr numeric(8,2) not null default 0 check (cash_cr >= 0),
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists auction_trades_room on public.auction_trades(room_id);
alter table public.auction_trades enable row level security;
revoke all on public.auction_trades from public, anon, authenticated;
grant select on public.auction_trades to authenticated;
create policy "room participants read trades" on public.auction_trades for select to authenticated using (room_id in (select private.my_room_ids()));

-- Raises if the trade is not allowed. Checked when offered and again when accepted. Mirrored in src/local.ts.
create or replace function private.check_trade(v_room public.auction_rooms, v_from uuid, v_to uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql set search_path='' as $$
declare v_give public.auction_players; v_get public.auction_players;
begin
 if v_room.status<>'completed' then raise exception 'Trades open after the auction'; end if;
 if v_room.kind not in ('cricket','marvel') then raise exception 'Only cricket and Marvel auctions have trades'; end if;
 select * into v_give from public.auction_players where id=p_give and room_id=v_room.id and sold_to=v_from;
 if not found then raise exception 'You can only give your own player'; end if;
 select * into v_get from public.auction_players where id=p_get and room_id=v_room.id and sold_to=v_to;
 if not found or v_to=v_from then raise exception 'Choose a player from another manager'; end if;
 if p_cash is null or p_cash<0 then raise exception 'Enter the money as zero or more'; end if;
 if p_cash>v_get.sold_price_cr then raise exception 'You cannot add more than was paid for their player'; end if;
 if (select coalesce(sum(sold_price_cr),0) from public.auction_players where room_id=v_room.id and sold_to=v_from)+p_cash>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if exists(select 1 from (values (v_from,p_give,v_get.is_overseas),(v_to,p_get,v_give.is_overseas)) side(who,leaving,arrives)
   where side.arrives and (select count(*) from public.auction_players where room_id=v_room.id and sold_to=side.who and is_overseas and id<>side.leaving)>=v_room.overseas_limit)
 then raise exception 'That would break the overseas limit'; end if;
end $$;

create or replace function private.offer_trade(p_room_id uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_to uuid;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members where room_id=p_room_id and user_id=v_uid) then raise exception 'You are not in this room'; end if;
 select sold_to into v_to from public.auction_players where id=p_get and room_id=p_room_id;
 perform private.check_trade(v_room,v_uid,v_to,p_give,p_get,p_cash);
 if (select count(*) from public.auction_trades where room_id=p_room_id and from_user=v_uid and status='pending')>=5 then raise exception 'Wait for an answer to your other offers'; end if;
 insert into public.auction_trades(room_id,from_user,to_user,give_player,get_player,cash_cr) values(p_room_id,v_uid,v_to,p_give,p_get,p_cash);
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function private.answer_trade(p_room_id uuid, p_trade_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; t public.auction_trades; v_paid numeric; v_their numeric;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 select * into t from public.auction_trades where id=p_trade_id and room_id=p_room_id and status='pending';
 if not found then raise exception 'That offer is no longer open'; end if;
 if p_accept and v_uid is distinct from t.to_user then raise exception 'Only the other manager can accept'; end if;
 if v_uid is distinct from t.to_user and v_uid is distinct from t.from_user then raise exception 'This offer is not yours'; end if;
 if p_accept then
   perform private.check_trade(v_room,t.from_user,t.to_user,t.give_player,t.get_player,t.cash_cr);
   select sold_price_cr into v_paid from public.auction_players where id=t.give_player;
   select sold_price_cr into v_their from public.auction_players where id=t.get_player;
   -- The money travels with the prices, so every purse sum keeps working unchanged.
   update public.auction_players set sold_to=t.from_user, sold_price_cr=v_paid+t.cash_cr where id=t.get_player;
   update public.auction_players set sold_to=t.to_user, sold_price_cr=v_their-t.cash_cr where id=t.give_player;
   update public.auction_trades set status='rejected' where room_id=p_room_id and status='pending' and id<>t.id
     and (give_player in (t.give_player,t.get_player) or get_player in (t.give_player,t.get_player));
 end if;
 update public.auction_trades set status=case when p_accept then 'accepted' else 'rejected' end where id=t.id;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.offer_trade(p_room_id uuid, p_give uuid, p_get uuid, p_cash numeric) returns void
language sql security invoker set search_path='' as $$ select private.offer_trade(p_room_id,p_give,p_get,p_cash) $$;
create or replace function public.answer_trade(p_room_id uuid, p_trade_id uuid, p_accept boolean) returns void
language sql security invoker set search_path='' as $$ select private.answer_trade(p_room_id,p_trade_id,p_accept) $$;
revoke all on function private.check_trade(public.auction_rooms,uuid,uuid,uuid,uuid,numeric), private.offer_trade(uuid,uuid,uuid,numeric), private.answer_trade(uuid,uuid,boolean), public.offer_trade(uuid,uuid,uuid,numeric), public.answer_trade(uuid,uuid,boolean) from public,anon;
grant execute on function private.offer_trade(uuid,uuid,uuid,numeric), private.answer_trade(uuid,uuid,boolean), public.offer_trade(uuid,uuid,uuid,numeric), public.answer_trade(uuid,uuid,boolean) to authenticated;

create or replace function private.delete_old_rooms() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.auction_rooms where updated_at < now() - interval '30 days';
 return null;
end $$;
drop trigger if exists delete_old_rooms on public.auction_rooms;
create trigger delete_old_rooms after insert on public.auction_rooms for each statement execute function private.delete_old_rooms();

-- ---------- 0026_retention_prices ----------
-- Every player's real team and price, from src/players.json. Retention prices come from here.
insert into public.player_prices(player_id,team,price_cr) values
 ('426','PBKS',26.75),
 ('515','SRH',23),
 ('541','LSG',21),
 ('20','RCB',21),
 ('965','LSG',19.75),
 ('558','MI',18),
 ('668','KKR',18),
 ('434','PBKS',18),
 ('368','MI',18),
 ('656','MI',18),
 ('422','SRH',18),
 ('475','GT',18),
 ('574','CSK',18),
 ('386','CSK',18),
 ('847','DC',18),
 ('575','RR',18),
 ('391','PBKS',18),
 ('404','DC',16.5),
 ('514','GT',16.5),
 ('334','MI',16.35),
 ('82','MI',16.3),
 ('443','GT',15.75),
 ('972','SRH',15.25),
 ('1109','RR',15),
 ('460','DC',15),
 ('788','CSK',14.2),
 ('530','SRH',14),
 ('477','KKR',14),
 ('675','RR',14),
 ('381','DC',14),
 ('54','RR',14),
 ('553','RR',14),
 ('452','LSG',13.25),
 ('508','KKR',13),
 ('516','RR',12.5),
 ('576','RCB',12.5),
 ('491','GT',12.25),
 ('536','CSK',12),
 ('341','KKR',12),
 ('543','KKR',12),
 ('689','RCB',11.5),
 ('447','SRH',11.25),
 ('632','RCB',11),
 ('448','PBKS',11),
 ('721','LSG',11),
 ('593','RCB',11),
 ('317','RCB',10.75),
 ('492','GT',10.75),
 ('686','CSK',10),
 ('655','DC',10),
 ('527','GT',9.5),
 ('976','KKR',9),
 ('763','LSG',8.6),
 ('635','GT',8.5),
 ('794','DC',8.4),
 ('377','RR',8),
 ('664','DC',8),
 ('624','MI',8),
 ('977','RR',7.2),
 ('569','RR',7.2),
 ('389','GT',7),
 ('607','RCB',7),
 ('958','LSG',6.4),
 ('671','KKR',6),
 ('702','SRH',6),
 ('540','RCB',6),
 ('454','RCB',5.75),
 ('639','PBKS',5.5),
 ('715','MI',5.25),
 ('729','MI',5.25),
 ('1002','DC',5.2),
 ('481','CSK',5.2),
 ('985','CSK',5.2),
 ('431','PBKS',5.2),
 ('482','SRH',5),
 ('643','RCB',5),
 ('534','SRH',4.8),
 ('812','PBKS',4.4),
 ('846','DC',4.4),
 ('579','LSG',4.2),
 ('625','LSG',4),
 ('472','LSG',4),
 ('339','GT',4),
 ('649','KKR',4),
 ('627','LSG',4),
 ('565','PBKS',4),
 ('412','GT',4),
 ('638','KKR',4),
 ('402','RR',4),
 ('723','DC',3.8),
 ('752','PBKS',3.8),
 ('708','SRH',3.8),
 ('714','RR',3.5),
 ('737','CSK',3.4),
 ('620','PBKS',3.2),
 ('568','GT',3.2),
 ('502','CSK',3.2),
 ('805','SRH',3.2),
 ('586','CSK',3.2),
 ('493','GT',3.2),
 ('674','SRH',3),
 ('719','KKR',3),
 ('789','PBKS',3),
 ('827','CSK',3),
 ('611','RCB',3),
 ('790','LSG',2.6),
 ('560','MI',2.6),
 ('677','RCB',2.6),
 ('962','RR',2.6),
 ('711','PBKS',2.4),
 ('542','LSG',2.4),
 ('587','LSG',2.4),
 ('811','LSG',2.2),
 ('634','CSK',2.2),
 ('795','CSK',2.2),
 ('608','LSG',2),
 ('693','CSK',2),
 ('700','RR',2),
 ('349','DC',2),
 ('571','RCB',2),
 ('786','KKR',2),
 ('616','GT',2),
 ('782','RCB',2),
 ('591','DC',2),
 ('524','DC',2),
 ('545','MI',2),
 ('612','SRH',2),
 ('857','CSK',2),
 ('706','SRH',2),
 ('654','GT',2),
 ('439','MI',2),
 ('537','SRH',2),
 ('716','LSG',2),
 ('584','GT',2),
 ('512','RCB',2),
 ('633','KKR',1.8),
 ('682','PBKS',1.8),
 ('732','RCB',1.6),
 ('596','RCB',1.6),
 ('673','PBKS',1.6),
 ('559','PBKS',1.5),
 ('755','CSK',1.5),
 ('735','PBKS',1.5),
 ('629','RCB',1.5),
 ('500','KKR',1.5),
 ('783','SRH',1.5),
 ('614','KKR',1.5),
 ('667','GT',1.3),
 ('692','PBKS',1.3),
 ('761','SRH',1.2),
 ('765','RR',1.1),
 ('821','SRH',1),
 ('703','RR',1),
 ('628','LSG',1),
 ('266','DC',1),
 ('865','PBKS',1),
 ('388','MI',1),
 ('746','MI',1),
 ('961','DC',1),
 ('753','GT',1),
 ('707','DC',0.95),
 ('483','PBKS',0.95),
 ('769','GT',0.9),
 ('814','RR',0.9),
 ('722','RR',0.8),
 ('815','PBKS',0.8),
 ('764','PBKS',0.8),
 ('760','MI',0.75),
 ('437','GT',0.75),
 ('816','RCB',0.75),
 ('720','RR',0.75),
 ('119','KKR',0.75),
 ('519','DC',0.75),
 ('486','KKR',0.75),
 ('436','CSK',0.75),
 ('731','KKR',0.75),
 ('974','PBKS',0.65),
 ('727','GT',0.65),
 ('471','CSK',0.5),
 ('751','DC',0.5),
 ('563','KKR',0.4),
 ('772','DC',0.4),
 ('757','DC',0.4),
 ('967','SRH',0.3),
 ('780','RCB',0.3),
 ('615','LSG',0.3),
 ('644','PBKS',0.3),
 ('818','RR',0.3),
 ('743','SRH',0.3),
 ('603','GT',0.3),
 ('684','LSG',0.3),
 ('734','LSG',0.3),
 ('1042','DC',0.3),
 ('758','MI',0.3),
 ('901','DC',0.3),
 ('766','CSK',0.3),
 ('971','RCB',0.3),
 ('787','RR',0.3),
 ('823','CSK',0.3),
 ('748','LSG',0.3),
 ('1085','MI',0.3),
 ('825','LSG',0.3),
 ('826','PBKS',0.3),
 ('774','SRH',0.3),
 ('921','MI',0.3),
 ('1052','RR',0.3),
 ('828','RCB',0.3),
 ('580','KKR',0.3),
 ('1007','MI',0.3),
 ('980','RR',0.3),
 ('829','SRH',0.3),
 ('803','MI',0.3),
 ('797','RR',0.3),
 ('736','GT',0.3),
 ('947','RCB',0.3),
 ('983','GT',0.3),
 ('631','CSK',0.3),
 ('778','PBKS',0.3),
 ('1019','MI',0.3),
 ('809','GT',0.3),
 ('835','KKR',0.3),
 ('798','SRH',0.3),
 ('657','KKR',0.3),
 ('793','CSK',0.3),
 ('969','RCB',0.3),
 ('749','LSG',0.3),
 ('957','RR',0.3),
 ('807','MI',0.3),
 ('1003','MI',0.3),
 ('623','MI',0.3),
 ('970','LSG',0.3),
 ('808','CSK',0.3),
 ('1106','LSG',0.3),
 ('806','DC',0.3),
 ('1065','KKR',0.3),
 ('799','SRH',0.3),
 ('840','KKR',0.3),
 ('813','KKR',0.3),
 ('964','MI',0.3),
 ('792','SRH',0.3),
 ('421','CSK',0.3),
 ('810','SRH',0.3),
 ('750','DC',0.3),
 ('771','CSK',0.3),
 ('842','RCB',0.3),
 ('993','DC',0.3),
 ('801','RR',0.3),
 ('1100','GT',0.3),
 ('683','KKR',0.3)
on conflict (player_id) do update set team=excluded.team, price_cr=excluded.price_cr;

-- ---------- 0027_live_trades ----------
-- Managers can trade from the moment the auction starts. Mirrored in src/local.ts.
create or replace function private.check_trade(v_room public.auction_rooms, v_from uuid, v_to uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql set search_path='' as $$
declare v_give public.auction_players; v_get public.auction_players; v_open public.auction_players; v_lead public.auction_bids;
begin
 if v_room.status='lobby' then raise exception 'Trades open once the auction starts'; end if;
 if v_room.kind not in ('cricket','marvel') then raise exception 'Only cricket and Marvel auctions have trades'; end if;
 select * into v_give from public.auction_players where id=p_give and room_id=v_room.id and sold_to=v_from;
 if not found then raise exception 'You can only give your own player'; end if;
 select * into v_get from public.auction_players where id=p_get and room_id=v_room.id and sold_to=v_to;
 if not found or v_to=v_from then raise exception 'Choose a player from another manager'; end if;
 if p_cash is null or p_cash<0 then raise exception 'Enter the money as zero or more'; end if;
 if p_cash>v_get.sold_price_cr then raise exception 'You cannot add more than was paid for their player'; end if;
 -- The leading bid on the open lot already has its money and place spoken for.
 select * into v_open from public.auction_players where id=v_room.current_player_id;
 select * into v_lead from public.auction_bids where player_id=v_open.id and round_no=v_open.reauction_count order by amount_cr desc limit 1;
 if (select coalesce(sum(sold_price_cr),0) from public.auction_players where room_id=v_room.id and sold_to=v_from)+p_cash+(case when v_lead.bidder_user_id=v_from then v_lead.amount_cr else 0 end)>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if exists(select 1 from (values (v_from,p_give,v_get.is_overseas),(v_to,p_get,v_give.is_overseas)) side(who,leaving,arrives)
   where side.arrives and (select count(*) from public.auction_players where room_id=v_room.id and sold_to=side.who and is_overseas and id<>side.leaving)+(case when v_lead.bidder_user_id=side.who and v_open.is_overseas then 1 else 0 end)>=v_room.overseas_limit)
 then raise exception 'That would break the overseas limit'; end if;
end $$;

-- ---------- 0028_lockdown ----------
-- Browsers only read tables; every change goes through a checked function.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

-- Size limits on everything a browser can send.
alter table public.auction_rooms add constraint room_name_length check (length(name) <= 60);
alter table public.room_members add constraint display_name_length check (length(display_name) between 1 and 32);
alter table public.auction_players add constraint player_text_length check (
  length(player_name) <= 80 and length(country) <= 80 and length(role) <= 80 and length(batting) <= 80 and length(bowling) <= 80
  and length(source_player_id) <= 64 and coalesce(length(actual_winner), 0) <= 80 and coalesce(length(auction_set), 0) <= 80);

-- One account can make 20 rooms an hour, so a script cannot fill the database.
create or replace function private.limit_rooms() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.auction_rooms where host_user_id=new.host_user_id and created_at > now() - interval '1 hour') >= 20
 then raise exception 'Too many rooms in the last hour. Try again later.'; end if;
 return new;
end $$;
drop trigger if exists limit_rooms on public.auction_rooms;
create trigger limit_rooms before insert on public.auction_rooms for each row execute function private.limit_rooms();
