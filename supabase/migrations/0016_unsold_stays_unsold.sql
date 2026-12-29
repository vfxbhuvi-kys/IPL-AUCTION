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
