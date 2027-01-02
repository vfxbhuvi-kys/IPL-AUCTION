-- The host can stop new managers joining, before or during the auction.
alter table public.auction_rooms add column if not exists locked boolean not null default false;

create or replace function private.keep_locked_room_closed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.auction_rooms where id=new.room_id and locked) then raise exception 'The host is not letting new managers in'; end if;
 return new;
end $$;
drop trigger if exists keep_locked_room_closed on public.room_members;
create trigger keep_locked_room_closed before insert on public.room_members for each row execute function private.keep_locked_room_closed();

create or replace function private.set_room_locked(p_room_id uuid, p_locked boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set locked=p_locked, updated_at=now() where id=p_room_id and host_user_id=auth.uid();
 if not found then raise exception 'Only the host can do that'; end if;
end $$;
create or replace function public.set_room_locked(p_room_id uuid, p_locked boolean) returns void
language sql security invoker set search_path='' as $$ select private.set_room_locked(p_room_id,p_locked) $$;
revoke all on function private.set_room_locked(uuid,boolean), public.set_room_locked(uuid,boolean) from public,anon;
grant execute on function private.set_room_locked(uuid,boolean), public.set_room_locked(uuid,boolean) to authenticated;
