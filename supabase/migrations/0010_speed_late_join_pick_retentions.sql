-- Faster reads for big rooms, joining after the start, and managers picking their own retentions.

-- The membership check ran once for every row read. This runs it once per request.
create or replace function private.my_room_ids() returns setof uuid language sql stable security definer set search_path='' as $$
 select m.room_id from public.room_members m where m.user_id=auth.uid()
$$;
revoke all on function private.my_room_ids() from public,anon;
grant execute on function private.my_room_ids() to authenticated;

alter policy "room participants read players" on public.auction_players using (room_id in (select private.my_room_ids()));
alter policy "room participants read bids" on public.auction_bids using (room_id in (select private.my_room_ids()));

-- The room row changes with every bid and lot, so these two only multiplied the realtime traffic.
alter publication supabase_realtime drop table public.auction_players, public.auction_bids;

alter table public.room_members add column if not exists retained text[] not null default '{}';

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL') then raise exception 'Choose a valid franchise'; end if;
 select * into v_room from public.auction_rooms where invite_code=upper(trim(p_code)) for update;
 if not found then raise exception 'Room code not found'; end if;
 if v_room.status='completed' then raise exception 'This auction has ended'; end if;
 select * into v_member from public.room_members where room_id=v_room.id and user_id=v_uid for update;
 if found then
   if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=15 then raise exception 'This room already has 15 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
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
   from public.room_members m where p.room_id=p_room_id and m.room_id=p_room_id and m.franchise_code=p.retained_by and p.source_player_id=any(m.retained);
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

create or replace function private.set_my_retentions(p_room_id uuid,p_ids text[])
returns void language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer; v_cost numeric; v_overseas integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'lobby' or v_room.pool_size is null then raise exception 'Retentions are closed'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid;
 if not found then raise exception 'You are not in this room'; end if;
 select count(*),coalesce(sum(actual_sold_price_cr),0),count(*) filter(where is_overseas) into v_count,v_cost,v_overseas
 from public.auction_players where room_id=p_room_id and retained_by=v_member.franchise_code and source_player_id=any(p_ids);
 if v_count<>cardinality(p_ids) then raise exception 'You can only retain your team''s players'; end if;
 if v_cost>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_overseas>v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 update public.room_members set retained=p_ids where room_id=p_room_id and user_id=v_uid;
 -- Lets every screen in the lobby refresh.
 update public.auction_rooms set updated_at=now() where id=p_room_id;
end $$;

create or replace function public.set_my_retentions(p_room_id uuid,p_ids text[]) returns void
language sql security invoker set search_path='' as $$ select private.set_my_retentions(p_room_id,p_ids) $$;

revoke all on function private.set_my_retentions(uuid,text[]) from public,anon;
revoke all on function public.set_my_retentions(uuid,text[]) from public,anon;
grant execute on function private.set_my_retentions(uuid,text[]) to authenticated;
grant execute on function public.set_my_retentions(uuid,text[]) to authenticated;
