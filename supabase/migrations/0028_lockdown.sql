-- Browsers only read tables; every change goes through a checked function.
revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

-- Size limits on everything a browser can send.
alter table public.auction_rooms add constraint room_name_length check (length(name) <= 60);
alter table public.room_members add constraint display_name_length check (length(display_name) between 1 and 32);
alter table public.auction_players add constraint player_text_length check (
  length(player_name) <= 80 and length(country) <= 80 and length(role) <= 80 and length(batting) <= 80 and length(bowling) <= 80
  and length(source_player_id) <= 64 and coalesce(length(actual_winner), 0) <= 80 and coalesce(length(auction_set), 0) <= 80);

-- One account can make 20 rooms an hour, so a script cannot fill the database.
create or replace function private.limit_rooms() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.auction_rooms where host_user_id=new.host_user_id and created_at > now() - interval '1 hour') >= 20
 then raise exception 'Too many rooms in the last hour. Try again later.'; end if;
 return new;
end $$;
drop trigger if exists limit_rooms on public.auction_rooms;
create trigger limit_rooms before insert on public.auction_rooms for each row execute function private.limit_rooms();
