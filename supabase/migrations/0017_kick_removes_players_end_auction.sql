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
