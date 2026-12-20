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
