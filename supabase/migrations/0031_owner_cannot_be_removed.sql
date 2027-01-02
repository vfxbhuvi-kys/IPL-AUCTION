-- Nobody can remove the site owner from a room.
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
 if p_user_id=private.owner_id() then raise exception 'The owner cannot be removed'; end if;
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
