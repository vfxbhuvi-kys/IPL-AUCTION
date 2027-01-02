-- Managers can trade after a cricket or Marvel auction, and rooms untouched for 30 days are removed.

create table if not exists public.auction_trades(
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.auction_rooms(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  give_player uuid not null references public.auction_players(id) on delete cascade,
  get_player uuid not null references public.auction_players(id) on delete cascade,
  cash_cr numeric(8,2) not null default 0 check (cash_cr >= 0),
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists auction_trades_room on public.auction_trades(room_id);
alter table public.auction_trades enable row level security;
revoke all on public.auction_trades from public, anon, authenticated;
grant select on public.auction_trades to authenticated;
create policy "room participants read trades" on public.auction_trades for select to authenticated using (room_id in (select private.my_room_ids()));

-- Raises if the trade is not allowed. Checked when offered and again when accepted. Mirrored in src/local.ts.
create or replace function private.check_trade(v_room public.auction_rooms, v_from uuid, v_to uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql set search_path='' as $$
declare v_give public.auction_players; v_get public.auction_players;
begin
 if v_room.status<>'completed' then raise exception 'Trades open after the auction'; end if;
 if v_room.kind not in ('cricket','marvel') then raise exception 'Only cricket and Marvel auctions have trades'; end if;
 select * into v_give from public.auction_players where id=p_give and room_id=v_room.id and sold_to=v_from;
 if not found then raise exception 'You can only give your own player'; end if;
 select * into v_get from public.auction_players where id=p_get and room_id=v_room.id and sold_to=v_to;
 if not found or v_to=v_from then raise exception 'Choose a player from another manager'; end if;
 if p_cash is null or p_cash<0 then raise exception 'Enter the money as zero or more'; end if;
 if p_cash>v_get.sold_price_cr then raise exception 'You cannot add more than was paid for their player'; end if;
 if (select coalesce(sum(sold_price_cr),0) from public.auction_players where room_id=v_room.id and sold_to=v_from)+p_cash>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if exists(select 1 from (values (v_from,p_give,v_get.is_overseas),(v_to,p_get,v_give.is_overseas)) side(who,leaving,arrives)
   where side.arrives and (select count(*) from public.auction_players where room_id=v_room.id and sold_to=side.who and is_overseas and id<>side.leaving)>=v_room.overseas_limit)
 then raise exception 'That would break the overseas limit'; end if;
end $$;

create or replace function private.offer_trade(p_room_id uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_to uuid;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members where room_id=p_room_id and user_id=v_uid) then raise exception 'You are not in this room'; end if;
 select sold_to into v_to from public.auction_players where id=p_get and room_id=p_room_id;
 perform private.check_trade(v_room,v_uid,v_to,p_give,p_get,p_cash);
 if (select count(*) from public.auction_trades where room_id=p_room_id and from_user=v_uid and status='pending')>=5 then raise exception 'Wait for an answer to your other offers'; end if;
 insert into public.auction_trades(room_id,from_user,to_user,give_player,get_player,cash_cr) values(p_room_id,v_uid,v_to,p_give,p_get,p_cash);
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function private.answer_trade(p_room_id uuid, p_trade_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; t public.auction_trades; v_paid numeric; v_their numeric;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 select * into t from public.auction_trades where id=p_trade_id and room_id=p_room_id and status='pending';
 if not found then raise exception 'That offer is no longer open'; end if;
 if p_accept and v_uid is distinct from t.to_user then raise exception 'Only the other manager can accept'; end if;
 if v_uid is distinct from t.to_user and v_uid is distinct from t.from_user then raise exception 'This offer is not yours'; end if;
 if p_accept then
   perform private.check_trade(v_room,t.from_user,t.to_user,t.give_player,t.get_player,t.cash_cr);
   select sold_price_cr into v_paid from public.auction_players where id=t.give_player;
   select sold_price_cr into v_their from public.auction_players where id=t.get_player;
   -- The money travels with the prices, so every purse sum keeps working unchanged.
   update public.auction_players set sold_to=t.from_user, sold_price_cr=v_paid+t.cash_cr where id=t.get_player;
   update public.auction_players set sold_to=t.to_user, sold_price_cr=v_their-t.cash_cr where id=t.give_player;
   update public.auction_trades set status='rejected' where room_id=p_room_id and status='pending' and id<>t.id
     and (give_player in (t.give_player,t.get_player) or get_player in (t.give_player,t.get_player));
 end if;
 update public.auction_trades set status=case when p_accept then 'accepted' else 'rejected' end where id=t.id;
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.offer_trade(p_room_id uuid, p_give uuid, p_get uuid, p_cash numeric) returns void
language sql security invoker set search_path='' as $$ select private.offer_trade(p_room_id,p_give,p_get,p_cash) $$;
create or replace function public.answer_trade(p_room_id uuid, p_trade_id uuid, p_accept boolean) returns void
language sql security invoker set search_path='' as $$ select private.answer_trade(p_room_id,p_trade_id,p_accept) $$;
revoke all on function private.check_trade(public.auction_rooms,uuid,uuid,uuid,uuid,numeric), private.offer_trade(uuid,uuid,uuid,numeric), private.answer_trade(uuid,uuid,boolean), public.offer_trade(uuid,uuid,uuid,numeric), public.answer_trade(uuid,uuid,boolean) from public,anon;
grant execute on function private.offer_trade(uuid,uuid,uuid,numeric), private.answer_trade(uuid,uuid,boolean), public.offer_trade(uuid,uuid,uuid,numeric), public.answer_trade(uuid,uuid,boolean) to authenticated;

create or replace function private.delete_old_rooms() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.auction_rooms where updated_at < now() - interval '30 days';
 return null;
end $$;
drop trigger if exists delete_old_rooms on public.auction_rooms;
create trigger delete_old_rooms after insert on public.auction_rooms for each statement execute function private.delete_old_rooms();
