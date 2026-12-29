-- Real retentions: kept players join their team when the auction starts.

alter table public.auction_players add column if not exists retained_by text;
alter table public.auction_rooms add column if not exists pool_size integer check (pool_size between 1 and 500);

create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text; v_bytes bytea;
 -- No 0/O or 1/I, which are easy to misread when a code is shared.
 v_alphabet constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_bytes:=extensions.gen_random_bytes(4);
   select string_agg(substr(v_alphabet,get_byte(v_bytes,i)%32+1,1),'' order by i) into v_code from generate_series(0,3) i;
   -- Always a mix of letters and numbers.
   exit when v_code ~ '[A-Z]' and v_code ~ '[0-9]' and not exists(select 1 from public.auction_rooms where invite_code=v_code);
 end loop;
 insert into public.auction_rooms(invite_code,name,host_user_id,purse_cr,squad_limit,overseas_limit)
 values(v_code,coalesce(nullif(trim(p_name),''),'Auction Arena'),v_uid,p_purse,p_squad_limit,p_overseas_limit) returning * into v_room;
 insert into public.room_members(room_id,user_id,display_name) values(v_room.id,v_uid,trim(p_display_name));
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set,retained_by)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set',''),nullif(t.x->>'retainedBy','')
 from jsonb_array_elements(p_players) with ordinality as t(x,ord)
 where coalesce(length(trim(t.x->>'name')),0)>0 and coalesce((t.x->>'base')::numeric,0)>0;
 if not exists(select 1 from public.auction_players p where p.room_id=v_room.id) then raise exception 'No valid players were supplied'; end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'host_user_id',v_uid);
end $$;

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id is distinct from v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 if v_room.pool_size is not null then
   update public.auction_players p set status='sold',sold_to=m.user_id,sold_price_cr=p.actual_sold_price_cr,player_order=0
   from public.room_members m where p.room_id=p_room_id and m.room_id=p_room_id and m.franchise_code=p.retained_by;
   delete from public.auction_players where room_id=p_room_id and status='upcoming' and id not in (
     select id from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit v_room.pool_size);
   update public.auction_players p set player_order=q.n from (
     select id,row_number() over(order by player_order) n from public.auction_players where room_id=p_room_id and status='upcoming') q
   where p.id=q.id;
 end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.set_room_retention(p_room_id uuid,p_pool_size integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.auction_rooms set pool_size=p_pool_size where id=p_room_id and host_user_id=auth.uid() and status='lobby';
 if not found then raise exception 'Only the host can set retentions before the auction'; end if;
end $$;

create or replace function public.set_room_retention(p_room_id uuid,p_pool_size integer) returns void
language sql security invoker set search_path='' as $$ select private.set_room_retention(p_room_id,p_pool_size) $$;

revoke all on function private.set_room_retention(uuid,integer) from public,anon;
revoke all on function public.set_room_retention(uuid,integer) from public,anon;
grant execute on function private.set_room_retention(uuid,integer) to authenticated;
grant execute on function public.set_room_retention(uuid,integer) to authenticated;
