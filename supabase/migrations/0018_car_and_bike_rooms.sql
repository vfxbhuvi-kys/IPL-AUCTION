-- A room auctions cricketers, cars or bikes. Bidding and results work the same way for all three.

alter table public.auction_rooms add column if not exists kind text not null default 'cricket' check (kind in ('cricket','car','bike'));

create or replace function private.set_room_kind(p_room_id uuid,p_kind text)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set kind=p_kind where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can choose this before the auction'; end if;
end $$;

-- So the join screen can show the right teams or garages before joining.
create or replace function private.room_kind(p_code text)
returns text language sql stable security definer set search_path='' as $$
 select kind from public.auction_rooms where auth.uid() is not null and invite_code=upper(trim(p_code))
$$;

create or replace function private.list_open_rooms()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) - 'created_at' order by q.created_at desc),'[]'::jsonb) from (
   select r.invite_code code, r.name, r.status, r.kind, r.created_at, r.host_user_id=auth.uid() mine,
     (select m.display_name from public.room_members m where m.room_id=r.id and m.user_id=r.host_user_id) host,
     (select count(*) from public.room_members m where m.room_id=r.id) managers
   from public.auction_rooms r
   where auth.uid() is not null and r.listed and r.status in ('lobby','live') and not (auth.uid()=any(r.banned))
     and r.updated_at>now()-interval '3 hours'
   order by r.created_at desc limit 20
 ) q
$$;

create or replace function public.set_room_kind(p_room_id uuid,p_kind text) returns void
language sql security invoker set search_path='' as $$ select private.set_room_kind(p_room_id,p_kind) $$;
create or replace function public.room_kind(p_code text) returns text
language sql stable security invoker set search_path='' as $$ select private.room_kind(p_code) $$;

revoke all on function private.set_room_kind(uuid,text), public.set_room_kind(uuid,text), private.room_kind(text), public.room_kind(text) from public,anon;
grant execute on function private.set_room_kind(uuid,text), public.set_room_kind(uuid,text), private.room_kind(text), public.room_kind(text) to authenticated;
