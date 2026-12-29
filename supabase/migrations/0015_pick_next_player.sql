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
