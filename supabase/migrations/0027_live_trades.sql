-- Managers can trade from the moment the auction starts. Mirrored in src/local.ts.
create or replace function private.check_trade(v_room public.auction_rooms, v_from uuid, v_to uuid, p_give uuid, p_get uuid, p_cash numeric)
returns void language plpgsql set search_path='' as $$
declare v_give public.auction_players; v_get public.auction_players; v_open public.auction_players; v_lead public.auction_bids;
begin
 if v_room.status='lobby' then raise exception 'Trades open once the auction starts'; end if;
 if v_room.kind not in ('cricket','marvel') then raise exception 'Only cricket and Marvel auctions have trades'; end if;
 select * into v_give from public.auction_players where id=p_give and room_id=v_room.id and sold_to=v_from;
 if not found then raise exception 'You can only give your own player'; end if;
 select * into v_get from public.auction_players where id=p_get and room_id=v_room.id and sold_to=v_to;
 if not found or v_to=v_from then raise exception 'Choose a player from another manager'; end if;
 if p_cash is null or p_cash<0 then raise exception 'Enter the money as zero or more'; end if;
 if p_cash>v_get.sold_price_cr then raise exception 'You cannot add more than was paid for their player'; end if;
 -- The leading bid on the open lot already has its money and place spoken for.
 select * into v_open from public.auction_players where id=v_room.current_player_id;
 select * into v_lead from public.auction_bids where player_id=v_open.id and round_no=v_open.reauction_count order by amount_cr desc limit 1;
 if (select coalesce(sum(sold_price_cr),0) from public.auction_players where room_id=v_room.id and sold_to=v_from)+p_cash+(case when v_lead.bidder_user_id=v_from then v_lead.amount_cr else 0 end)>v_room.purse_cr then raise exception 'Not enough purse remaining'; end if;
 if exists(select 1 from (values (v_from,p_give,v_get.is_overseas),(v_to,p_get,v_give.is_overseas)) side(who,leaving,arrives)
   where side.arrives and (select count(*) from public.auction_players where room_id=v_room.id and sold_to=side.who and is_overseas and id<>side.leaving)+(case when v_lead.bidder_user_id=side.who and v_open.is_overseas then 1 else 0 end)>=v_room.overseas_limit)
 then raise exception 'That would break the overseas limit'; end if;
end $$;
