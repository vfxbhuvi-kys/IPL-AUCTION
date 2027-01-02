-- At most 20 new accounts an hour from one network, so a script cannot make thousands.
create table if not exists private.signup_attempts(ip text not null, at timestamptz not null default now());
create index if not exists signup_attempts_ip_at on private.signup_attempts(ip, at);

-- Only the register function, which runs as service_role, may call this. Addresses are kept for an hour.
create or replace function public.allow_signup(p_ip text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from private.signup_attempts where at < now() - interval '1 hour';
 if (select count(*) from private.signup_attempts where ip=p_ip) >= 20 then return false; end if;
 insert into private.signup_attempts(ip) values (p_ip);
 return true;
end $$;
revoke all on function public.allow_signup(text) from public, anon, authenticated;
grant execute on function public.allow_signup(text) to service_role;
