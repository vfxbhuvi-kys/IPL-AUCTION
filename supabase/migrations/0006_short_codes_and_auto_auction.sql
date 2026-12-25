-- 4-character join codes, a 7-second clock that starts by itself, and lots that
-- close and advance without the host.

-- When the next player may be called, set as a lot closes so the result stays on screen.
alter table public.auction_rooms add column if not exists next_lot_at timestamptz;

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
 insert into public.auction_players(room_id,source_player_id,player_name,country,role,base_price_cr,is_overseas,batting,bowling,player_order,actual_sold_price_cr,actual_winner,auction_set)
 select v_room.id,coalesce(nullif(t.x->>'id',''),t.ord::text),trim(t.x->>'name'),coalesce(nullif(t.x->>'country',''),'Unknown'),coalesce(nullif(t.x->>'role',''),'All-rounder'),(t.x->>'base')::numeric,coalesce((t.x->>'overseas')::boolean,false),coalesce(t.x->>'batting',''),coalesce(t.x->>'bowling',''),t.ord::integer,nullif(t.x->>'actualSoldPrice','')::numeric,nullif(t.x->>'actualTeam',''),nullif(t.x->>'set','')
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
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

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
 if p_expected_cr is not null and p_expected_cr<>v_next then raise exception 'Someone bid first. The price is now % Cr', v_next; end if;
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

-- Any member's device may close an expired lot: sold to the top bid, otherwise unsold.
create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if p_force_unsold and v_room.host_user_id<>v_uid then raise exception 'Only the host can mark a player unsold'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and (v_room.bid_deadline is null or v_room.bid_deadline>clock_timestamp()) then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id and room_id=p_room_id for update;
 if not found or v_player.status<>'live' then raise exception 'Active lot is not valid'; end if;
 select * into v_bid from public.auction_bids where room_id=p_room_id and player_id=v_player.id and round_no=v_player.reauction_count order by amount_cr desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else update public.auction_players set status='unsold' where id=v_player.id; end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,next_lot_at=clock_timestamp()+interval '3 seconds',updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end);
end $$;

create or replace function private.next_auction_lot(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or not exists(select 1 from public.room_members m where m.room_id=p_room_id and m.user_id=v_uid) then raise exception 'You are not in this room'; end if;
 if v_room.status<>'live' or v_room.current_player_id is not null then raise exception 'Close the current lot first'; end if;
 if v_room.next_lot_at>clock_timestamp() then raise exception 'The next player is not due yet'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then select * into v_player from public.auction_players where room_id=p_room_id and status='unsold' and reauction_count=0 order by player_order limit 1 for update; end if;
 if not found then update public.auction_rooms set status='completed',next_lot_at=null,updated_at=now() where id=p_room_id; return jsonb_build_object('complete',true); end if;
 update public.auction_players set status='live',reauction_count=case when status='unsold' then 1 else reauction_count end where id=v_player.id;
 update public.auction_rooms set current_player_id=v_player.id,bid_deadline=clock_timestamp()+interval '7 seconds',next_lot_at=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('complete',false,'player_id',v_player.id);
end $$;

-- Auctions already running were waiting for a first bid; give their lot a clock.
update public.auction_rooms set bid_deadline=clock_timestamp()+interval '7 seconds'
where status='live' and current_player_id is not null and bid_deadline is null;
