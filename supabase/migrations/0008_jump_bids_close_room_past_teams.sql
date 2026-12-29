-- Jump bids (+5 / +10 Cr), closing a room, and the past franchises.

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid,p_expected_cr numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id is distinct from p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=clock_timestamp() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by amount_cr desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 if p_expected_cr is not null and p_expected_cr<>v_next then
   -- Otherwise it must be a jump of exactly 5 or 10 Cr on the price shown.
   if p_expected_cr not in (coalesce(v_current,v_player.base_price_cr)+5,coalesce(v_current,v_player.base_price_cr)+10)
   then raise exception 'Someone bid first. The price is now % Cr', v_next; end if;
   v_next:=p_expected_cr;
 end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no,created_at)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count,clock_timestamp());
 update public.auction_rooms set bid_deadline=clock_timestamp()+interval '7 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid);
end $$;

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
 if v_room.status<>'lobby' and not found then raise exception 'This auction has already started'; end if;
 if found then
   if v_member.franchise_code is not null and v_member.franchise_code<>p_franchise_code then raise exception 'Your franchise is already selected'; end if;
   update public.room_members set display_name=trim(p_display_name),franchise_code=p_franchise_code where room_id=v_room.id and user_id=v_uid;
 else
   select count(*) into v_count from public.room_members where room_id=v_room.id;
   if v_count>=10 then raise exception 'This room already has 10 managers'; end if;
   if exists(select 1 from public.room_members where room_id=v_room.id and franchise_code=p_franchise_code) then raise exception 'That franchise is already taken'; end if;
   insert into public.room_members(room_id,user_id,display_name,franchise_code) values(v_room.id,v_uid,trim(p_display_name),p_franchise_code);
 end if;
 return jsonb_build_object('room_id',v_room.id,'invite_code',v_room.invite_code,'status',v_room.status);
end $$;

-- Deleting the room also removes its members, players and bids.
create or replace function private.close_auction_room(p_room_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.auction_rooms where id=p_room_id and host_user_id=auth.uid();
 if not found then raise exception 'Only the host can close the room'; end if;
end $$;

create or replace function public.close_auction_room(p_room_id uuid) returns void
language sql security invoker set search_path='' as $$ select private.close_auction_room(p_room_id) $$;

revoke all on function private.close_auction_room(uuid) from public,anon;
revoke all on function public.close_auction_room(uuid) from public,anon;
grant execute on function private.close_auction_room(uuid) to authenticated;
grant execute on function public.close_auction_room(uuid) to authenticated;
