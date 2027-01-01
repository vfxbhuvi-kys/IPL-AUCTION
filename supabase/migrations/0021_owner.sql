-- Marks the site owner. Looked up by their account, so nobody can claim it by typing the name.

create or replace function private.owner_id()
returns uuid language sql stable security definer set search_path='' as $$
 select id from auth.users where auth.uid() is not null and email='bhuvanesh@players.auction-arena.invalid'
$$;

create or replace function public.owner_id() returns uuid
language sql stable security invoker set search_path='' as $$ select private.owner_id() $$;

revoke all on function private.owner_id(), public.owner_id() from public,anon;
grant execute on function private.owner_id(), public.owner_id() to authenticated;
