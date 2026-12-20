-- Room limits, stronger invite codes, official 2027 sale references, and correct round closure.
alter table public.auction_players
  add column if not exists actual_sold_price_cr numeric,
  add column if not exists actual_winner text,
  add column if not exists auction_set text;

create or replace function private.create_auction_room(
  p_name text,p_display_name text,p_players jsonb,
  p_purse numeric default 130,p_squad_limit integer default 25,p_overseas_limit integer default 8
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_code text;
begin
 if v_uid is null then raise exception 'Sign in before creating a room'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_players is null or jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>500 then raise exception 'Player pool must contain 1–500 players'; end if;
 if p_purse<=0 or p_squad_limit not between 1 and 30 or p_overseas_limit not between 0 and 10 then raise exception 'Invalid auction settings'; end if;
 loop
   v_code:=upper(substr(encode(public.gen_random_bytes(6),'hex'),1,12));
   exit when not exists(select 1 from public.auction_rooms where invite_code=v_code);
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

create or replace function private.join_auction_room(p_code text,p_display_name text,p_franchise_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_member public.room_members; v_count integer;
begin
 if v_uid is null then raise exception 'Sign in before joining'; end if;
 if coalesce(length(trim(p_display_name)),0) not between 1 and 32 then raise exception 'Enter a display name (1–32 characters)'; end if;
 if p_franchise_code not in ('CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG') then raise exception 'Choose a valid franchise'; end if;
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

create or replace function private.start_auction(p_room_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_members integer;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can start the auction'; end if;
 if v_room.status<>'lobby' then raise exception 'Auction is not in the lobby'; end if;
 select count(*) into v_members from public.room_members where room_id=p_room_id and franchise_code is not null;
 if v_members<2 then raise exception 'At least two managers must join before starting'; end if;
 select * into v_player from public.auction_players where room_id=p_room_id and status='upcoming' order by player_order limit 1 for update;
 if not found then raise exception 'No players in this auction'; end if;
 update public.auction_rooms set status='live',current_player_id=v_player.id,bid_deadline=null,updated_at=now() where id=p_room_id;
 update public.auction_players set status='live' where id=v_player.id;
 return jsonb_build_object('player_id',v_player.id);
end $$;

create or replace function private.close_auction_lot(p_room_id uuid,p_force_unsold boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_room public.auction_rooms; v_player public.auction_players; v_bid public.auction_bids;
begin
 select * into v_room from public.auction_rooms where id=p_room_id for update;
 if not found or v_room.host_user_id<>v_uid then raise exception 'Only the host can close a lot'; end if;
 if v_room.status<>'live' or v_room.current_player_id is null then raise exception 'No active lot'; end if;
 if not p_force_unsold and v_room.bid_deadline is not null and v_room.bid_deadline>now() then raise exception 'Wait for the bidding timer to finish'; end if;
 select * into v_player from public.auction_players where id=v_room.current_player_id for update;
 select * into v_bid from public.auction_bids where player_id=v_player.id and round_no=v_player.reauction_count order by created_at desc limit 1;
 if p_force_unsold and v_bid.id is not null then raise exception 'A player with a valid bid cannot be marked unsold'; end if;
 if v_bid.id is not null then
   update public.auction_players set status='sold',sold_to=v_bid.bidder_user_id,sold_price_cr=v_bid.amount_cr where id=v_player.id;
 else
   update public.auction_players set status='unsold' where id=v_player.id;
 end if;
 update public.auction_rooms set current_player_id=null,bid_deadline=null,updated_at=now() where id=p_room_id;
 return jsonb_build_object('status',case when v_bid.id is not null then 'sold' else 'unsold' end);
end $$;
