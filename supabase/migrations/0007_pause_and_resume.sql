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
