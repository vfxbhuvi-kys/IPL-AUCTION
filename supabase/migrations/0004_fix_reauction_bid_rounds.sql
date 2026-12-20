create index if not exists auction_bids_round_latest_idx on public.auction_bids(room_id,player_id,round_no,created_at desc);

create or replace function private.place_auction_bid(p_room_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_member public.room_members;
 v_leader uuid; v_current numeric; v_next numeric; v_spent numeric; v_count integer; v_overseas integer;
begin
 if v_uid is null then raise exception 'Sign in before bidding'; end if;
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.status<>'live' or v_room.current_player_id<>p_player_id then raise exception 'This player is not currently open for bidding'; end if;
 if v_room.bid_deadline is not null and v_room.bid_deadline<=now() then raise exception 'Bidding timer has expired'; end if;
 select * into v_member from public.room_members where room_id=p_room_id and user_id=v_uid for update;
 if not found or v_member.franchise_code is null then raise exception 'Choose a franchise before bidding'; end if;
 select * into v_player from public.auction_players where id=p_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'This lot is closed'; end if;
 select bidder_user_id,amount_cr into v_leader,v_current from public.auction_bids
 where room_id=p_room_id and player_id=p_player_id and round_no=v_player.reauction_count
 order by created_at desc,id desc limit 1;
 if v_leader=v_uid then raise exception 'You already hold the highest bid'; end if;
 if v_current is null then v_next:=v_player.base_price_cr;
 elsif v_current<1 then v_next:=v_current+0.05;
 elsif v_current<2 then v_next:=v_current+0.10;
 elsif v_current<5 then v_next:=v_current+0.20;
 else v_next:=v_current+0.25; end if;
 select coalesce(sum(sold_price_cr),0),count(*),count(*) filter(where is_overseas)
 into v_spent,v_count,v_overseas from public.auction_players where room_id=p_room_id and sold_to=v_uid;
 if v_spent+v_next>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if v_count>=v_room.squad_limit then raise exception 'Your squad is full'; end if;
 if v_player.is_overseas and v_overseas>=v_room.overseas_limit then raise exception 'Overseas player limit reached'; end if;
 insert into public.auction_bids(room_id,player_id,bidder_user_id,amount_cr,round_no)
 values(p_room_id,p_player_id,v_uid,v_next,v_player.reauction_count);
 update public.auction_rooms set bid_deadline=now()+interval '20 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('amount_cr',v_next,'leader_user_id',v_uid,'round_no',v_player.reauction_count,'deadline',now()+interval '20 seconds');
end $$;

create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can close a lot'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>now() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'Active lot is not valid'; end if;
 select * into v_bid from public.auction_bids where room_id=p_room_id and player_id=v_player.id and round_no=v_player.reauction_count order by created_at desc,id desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end,'round_no',v_player.reauction_count);
end $$;

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can advance the auction'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then select * into v_player from public.auction_players where room_id=p_room_id and status='unsold' and reauction_count=0 order by player_order limit 1 for update; end if;
 if not found then update public.auction_rooms set status='completed',updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live',reauction_count=case when status='unsold' then 1 else reauction_count end where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id,'round_no',case when v_player.status='unsold' then 1 else 0 end);
end $$;

create or replace function public.place_auction_bid(p_room_id uuid,p_player_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.place_auction_bid(p_room_id,p_player_id) $$;
create or replace function public.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select private.close_auction_lot(p_room_id,p_force_unsold) $$;
create or replace function public.next_auction_lot(p_room_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.next_auction_lot(p_room_id) $$;
grant execute on function private.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function private.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function private.next_auction_lot(uuid) to authenticated;
grant execute on function public.place_auction_bid(uuid,uuid) to authenticated;
grant execute on function public.close_auction_lot(uuid,boolean) to authenticated;
grant execute on function public.next_auction_lot(uuid) to authenticated;