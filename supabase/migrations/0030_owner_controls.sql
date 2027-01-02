-- The site owner has the host's controls in any room they have joined.
create or replace function private.runs_room(p_room_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.auction_rooms r where r.id=p_room_id and (r.host_user_id=auth.uid()
   or (auth.uid()=private.owner_id() and exists(select 1 from public.room_members m where m.room_id=r.id and m.user_id=auth.uid()))))
$$;
revoke all on function private.runs_room(uuid) from public, anon;

CREATE OR REPLACE FUNCTION private.close_auction_lot(p_room_id uuid, p_force_unsold boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if p_force_unsold and not private.runs_room(p_room_id) then raise exception 'Only the host can mark a player unsold'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.close_auction_room(p_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 delete from public.auction_rooms where id=p_room_id and private.runs_room(p_room_id);
 if not found then raise exception 'Only the host can close the room'; end if;
end $function$
;

CREATE OR REPLACE FUNCTION private.end_auction(p_room_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not private.runs_room(p_room_id) then raise exception 'Only the host can end the auction'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.keep_locked_room_closed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from public.auction_rooms where id=new.room_id and locked) and new.user_id is distinct from private.owner_id() then raise exception 'The host is not letting new managers in'; end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION private.kick_manager(p_room_id uuid, p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not private.runs_room(p_room_id) then raise exception 'Only the host can remove a manager'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.pick_next_player(p_room_id uuid, p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.auction_rooms;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not private.runs_room(p_room_id) then raise exception 'Only the host can choose the next player'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.set_auction_paused(p_room_id uuid, p_paused boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_room public.auction_rooms; v_held interval;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not private.runs_room(p_room_id) then raise exception 'Only the host can pause the auction'; end if;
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
end $function$
;

CREATE OR REPLACE FUNCTION private.set_room_locked(p_room_id uuid, p_locked boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 update public.auction_rooms set locked=p_locked, updated_at=now() where id=p_room_id and private.runs_room(p_room_id);
 if not found then raise exception 'Only the host can do that'; end if;
end $function$
;

CREATE OR REPLACE FUNCTION private.start_auction(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not private.runs_room(p_room_id) then raise exception 'Only the host can start the auction'; end if;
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
end $function$
;
