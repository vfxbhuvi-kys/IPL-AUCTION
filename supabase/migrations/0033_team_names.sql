-- A manager can name their team. Empty means the manager's own name is used.
alter table public.room_members add column if not exists team_name text constraint team_name_length check (length(team_name) between 1 and 30);

create or replace function private.set_team_name(p_room_id uuid, p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.room_members set team_name=nullif(trim(p_name),'') where room_id=p_room_id and user_id=auth.uid();
 if not found then raise exception 'You are not in this room'; end if;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;
create or replace function public.set_team_name(p_room_id uuid, p_name text) returns void
language sql security invoker set search_path='' as $$ select private.set_team_name(p_room_id,p_name) $$;
revoke all on function private.set_team_name(uuid,text), public.set_team_name(uuid,text) from public,anon;
grant execute on function private.set_team_name(uuid,text), public.set_team_name(uuid,text) to authenticated;
