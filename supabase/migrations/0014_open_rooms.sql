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
