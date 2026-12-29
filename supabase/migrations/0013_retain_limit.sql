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
