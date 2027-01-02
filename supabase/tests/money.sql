-- Bidding and purse checks against the real migrations. Run with: bash scripts/db-test.sh
\set ON_ERROR_STOP 1
create or replace function be(i int) returns void language sql as $$ select set_config('test.uid','00000000-0000-0000-0000-00000000000'||i,false) $$;
-- Passes only if the statement is refused with a message containing `why`.
create or replace function refused(sql text, why text) returns void language plpgsql as $$
declare msg text;
begin
 begin execute sql; exception when others then msg := sqlerrm; end;
 if msg is null or position(why in msg)=0 then raise exception 'expected "%" from: % (got %)', why, sql, coalesce(msg,'success'); end if;
end $$;
-- Ends the open lot and brings out the next one.
create or replace function finish_lot(room uuid) returns void language plpgsql as $$
begin
 update public.auction_rooms set bid_deadline=clock_timestamp()-interval '1 second' where id=room;
 perform public.close_auction_lot(room,false);
 update public.auction_rooms set next_lot_at=clock_timestamp()-interval '1 second' where id=room;
 perform public.next_auction_lot(room);
end $$;
create or replace function lot(room uuid) returns uuid language sql as $$ select current_player_id from public.auction_rooms where id=room $$;

insert into auth.users(id,email) select ('00000000-0000-0000-0000-00000000000'||i)::uuid, 'u'||i||'@x' from generate_series(1,3) i;

select be(1);
select create_auction_room('money','Host',
 '[{"id":"a","name":"A","base":2,"overseas":true},{"id":"b","name":"B","base":2,"overseas":true},{"id":"c","name":"C","base":2},{"id":"d","name":"D","base":2},{"id":"e","name":"E","base":0.5}]',
 10, 2, 1)->>'room_id' as room \gset
select invite_code as code from auction_rooms where id=:'room' \gset
select join_auction_room(:'code','Host','CSK');
select be(2); select join_auction_room(:'code','Two','MI');
select be(1); select start_auction(:'room');

-- Increments and jumps
select refused(format('select place_auction_bid(%L,%L,1.9)', :'room', lot(:'room')), 'Someone bid first');
select place_auction_bid(:'room', lot(:'room'), 2);
select refused(format('select place_auction_bid(%L,%L,2.2)', :'room', lot(:'room')), 'highest bid');
select be(2); select place_auction_bid(:'room', lot(:'room'), 2.2);
-- The purse boundary: 10 Cr is allowed to the paisa, not beyond.
select be(1); select place_auction_bid(:'room', lot(:'room'), 7.2);  -- jump of 5
select be(2); select refused(format('select place_auction_bid(%L,%L,17.2)', :'room', lot(:'room')), 'Not enough purse');
select place_auction_bid(:'room', lot(:'room'), 7.45);
select be(1); select finish_lot(:'room');
-- Manager 2 spent 7.45 on an overseas player, so 2.55 is left.
select be(2); select refused(format('select place_auction_bid(%L,%L,7)', :'room', lot(:'room')), 'Not enough purse');
select refused(format('select place_auction_bid(%L,%L,2)', :'room', lot(:'room')), 'Overseas');
select be(1); select place_auction_bid(:'room', lot(:'room'), 2); select finish_lot(:'room');
select be(2); select place_auction_bid(:'room', lot(:'room'), 2); select finish_lot(:'room');
do $$ begin
 assert (select sum(sold_price_cr) from public.auction_players where sold_to='00000000-0000-0000-0000-000000000002') = 9.45, 'manager 2 total';
 assert (select sum(sold_price_cr) from public.auction_players where sold_to='00000000-0000-0000-0000-000000000001') = 2, 'manager 1 total';
end $$;
-- Manager 2 cannot afford the next one; manager 1 can, and buys it.
select be(2); select refused(format('select place_auction_bid(%L,%L,2)', :'room', lot(:'room')), 'Not enough purse');
select be(1); select place_auction_bid(:'room', lot(:'room'), 2); select finish_lot(:'room');
-- Manager 1 still has money but holds 2 players, the squad limit.
select refused(format('select place_auction_bid(%L,%L,0.5)', :'room', lot(:'room')), 'squad is full');

-- Money cannot be made from nothing: a retention price below zero is refused.
select be(1);
select refused($q$select create_auction_room('cheat','Host','[{"id":"k","name":"K","base":1,"actualSoldPrice":-500}]')$q$, 'prices_not_negative');
-- A retention price or team sent by the browser is replaced with the one on record (Virat Kohli, id 20).
select create_auction_room('cheap','Host','[{"id":"20","name":"Virat Kohli","base":2,"actualSoldPrice":0,"actualTeam":"CSK","retainedBy":"CSK"}]')->>'room_id' as cheap \gset
do $$ begin
 assert (select retained_by='RCB' and actual_sold_price_cr=21 from public.auction_players where source_player_id='20'), 'browser price was trusted';
end $$;
select refused($q$select create_auction_room('fake','Host','[{"id":"nobody","name":"N","base":1,"actualSoldPrice":1,"retainedBy":"CSK"}]')$q$, 'cannot be retained');

-- One network can make 20 accounts an hour.
do $$ begin
 for i in 1..20 loop assert public.allow_signup('1.2.3.4'), 'refused too early'; end loop;
 assert not public.allow_signup('1.2.3.4'), 'no limit';
 assert public.allow_signup('5.6.7.8'), 'another network was refused';
 assert not has_function_privilege('anon','public.allow_signup(text)','execute') and not has_function_privilege('authenticated','public.allow_signup(text)','execute'), 'browsers can call it';
end $$;

-- An account that bought players can be deleted, and its players go with it.
delete from auth.users where id='00000000-0000-0000-0000-000000000002';
do $$ begin
 assert not exists(select 1 from public.auction_players where sold_to='00000000-0000-0000-0000-000000000002'), 'bought players left behind';
end $$;


-- Trading mid-auction: money held by a leading bid cannot be spent again.
\echo live trading
select be(1);
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000005','u5@x');
select create_auction_room('mid','Host','[{"id":"x","name":"X","base":2},{"id":"y","name":"Y","base":5},{"id":"z","name":"Z","base":6}]',10,25,8)->>'room_id' as m \gset
select invite_code as mc from auction_rooms where id=:'m' \gset
select join_auction_room(:'mc','Host','CSK'); select be(5); select join_auction_room(:'mc','Five','MI');
select be(1); select start_auction(:'m');
select place_auction_bid(:'m', lot(:'m'), 2); select finish_lot(:'m');
select be(5); select place_auction_bid(:'m', lot(:'m'), 5); select be(1); select finish_lot(:'m');
select id as x from auction_players where room_id=:'m' and source_player_id='x' \gset
select id as y from auction_players where room_id=:'m' and source_player_id='y' \gset
select place_auction_bid(:'m', lot(:'m'), 6);
select refused(format('select offer_trade(%L,%L,%L,2.5)', :'m', :'x', :'y'), 'Not enough purse');
select offer_trade(:'m', :'x', :'y', 2);
select id as midoffer from auction_trades where room_id=:'m' \gset
select be(5); select answer_trade(:'m', :'midoffer', true);
select be(1); select finish_lot(:'m');
do $$ begin
 assert (select sum(sold_price_cr) from public.auction_players p join public.auction_rooms r on r.id=p.room_id where r.name='mid' and p.sold_to='00000000-0000-0000-0000-000000000001') = 10, 'spent more than the purse, or less than expected';
end $$;

-- Trading after the auction: money moves from one purse to the other.
\echo trading
select be(1);
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000004','u4@x');
select create_auction_room('swap','Host','[{"id":"p","name":"P","base":2},{"id":"q","name":"Q","base":5,"overseas":true}]',10,2,1)->>'room_id' as t \gset
select invite_code as tc from auction_rooms where id=:'t' \gset
select join_auction_room(:'tc','Host','CSK'); select be(4); select join_auction_room(:'tc','Four','MI');
select be(1); select start_auction(:'t');
select place_auction_bid(:'t', lot(:'t'), 2); select finish_lot(:'t');
select be(4); select place_auction_bid(:'t', lot(:'t'), 5);
select be(1);
select id as p from auction_players where room_id=:'t' and source_player_id='p' \gset
select id as q from auction_players where room_id=:'t' and source_player_id='q' \gset
select finish_lot(:'t');
select refused(format('select offer_trade(%L,%L,%L,0)', :'t', :'q', :'p'), 'own player');
select refused(format('select offer_trade(%L,%L,%L,5.01)', :'t', :'p', :'q'), 'more than was paid');
select offer_trade(:'t', :'p', :'q', 1.5);
select id as offer from auction_trades where room_id=:'t' \gset
select refused(format('select answer_trade(%L,%L,true)', :'t', :'offer'), 'Only the other manager');
select be(4); select answer_trade(:'t', :'offer', true);
select refused(format('select answer_trade(%L,%L,true)', :'t', :'offer'), 'no longer open');
do $$ begin
 assert (select sum(sold_price_cr) from public.auction_players where sold_to='00000000-0000-0000-0000-000000000001' and source_player_id='q') = 3.5, 'buyer side';
 assert (select sum(sold_price_cr) from public.auction_players where sold_to='00000000-0000-0000-0000-000000000004' and source_player_id='p') = 3.5, 'seller side';
 assert not has_table_privilege('authenticated','public.auction_trades','insert') or (select relrowsecurity from pg_class where relname='auction_trades'), 'trades are writable';
end $$;

-- Rooms untouched for 30 days are removed when a new one is made; newer ones stay.
update auction_rooms set updated_at=now()-interval '31 days' where id=:'t';
update auction_rooms set updated_at=now()-interval '29 days' where id=:'room';
select be(1); select create_auction_room('new','Host','[{"id":"z","name":"Z","base":1}]');
select refused(format('select 1/count(*) from auction_rooms where id=%L', :'t'), 'division by zero');
do $$ begin assert exists(select 1 from public.auction_rooms where name='money'), 'a 29 day old room was removed'; end $$;
\echo ALL MONEY CHECKS PASSED

-- Lockdown: outsiders see nothing, nobody writes directly, long text and room floods are refused.
\echo lockdown
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000009','out@x');
select be(9);
set role authenticated;
do $$ begin
 assert (select count(*) from public.auction_rooms)=0 and (select count(*) from public.room_members)=0 and (select count(*) from public.auction_players)=0
   and (select count(*) from public.auction_bids)=0 and (select count(*) from public.auction_trades)=0, 'an outsider can read a room';
end $$;
reset role;
do $$ declare t text; r text; begin
 foreach t in array array['auction_rooms','room_members','auction_players','auction_bids','auction_trades','player_prices'] loop
  foreach r in array array['anon','authenticated'] loop
   assert not has_table_privilege(r,'public.'||t,'insert') and not has_table_privilege(r,'public.'||t,'update') and not has_table_privilege(r,'public.'||t,'delete') and not has_table_privilege(r,'public.'||t,'truncate'), r||' can write '||t;
  end loop;
 end loop;
end $$;
select refused(format('select create_auction_room(%L,''H'',''[{"id":"a","name":"A","base":1}]'')', repeat('x',61)), 'room_name_length');
select refused(format('select create_auction_room(''t'',''H'',''[{"id":"a","name":"%s","base":1}]'')', repeat('x',81)), 'player_text_length');
do $$ begin
 for i in 1..20 loop perform public.create_auction_room('flood','H','[{"id":"a","name":"A","base":1}]'); end loop;
end $$;
select refused($q$select create_auction_room('flood','H','[{"id":"a","name":"A","base":1}]')$q$, 'Too many rooms');
\echo ALL LOCKDOWN CHECKS PASSED

-- The host can stop new managers coming in. People already in the room can still rejoin.
\echo locking
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000006','u6@x'),('00000000-0000-0000-0000-000000000007','u7@x'),('00000000-0000-0000-0000-000000000008','u8@x');
select be(6); select create_auction_room('door','Host','[{"id":"a","name":"A","base":1},{"id":"b","name":"B","base":1}]')->>'room_id' as d \gset
select invite_code as dc from auction_rooms where id=:'d' \gset
select join_auction_room(:'dc','Host','CSK'); select be(7); select join_auction_room(:'dc','Seven','MI');
select refused(format('select set_room_locked(%L,true)', :'d'), 'Only the host');
select be(6); select start_auction(:'d'); select set_room_locked(:'d',true);
select be(8); select refused(format('select join_auction_room(%L,''Eight'',''RCB'')', :'dc'), 'not letting new managers');
select be(7); select join_auction_room(:'dc','Seven','MI');
select be(6); select set_room_locked(:'d',false); select be(8); select join_auction_room(:'dc','Eight','RCB');
\echo ALL LOCKING CHECKS PASSED

-- The owner has the host's controls in any room they have joined. Other managers do not.
\echo owner powers
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','bhuvanesh@players.auction-arena.invalid'),
 ('00000000-0000-0000-0000-00000000000b','ub@x'),('00000000-0000-0000-0000-00000000000c','uc@x');
create or replace function who(c text) returns void language sql as $$ select set_config('test.uid','00000000-0000-0000-0000-00000000000'||c,false) $$;
select who('b'); select create_auction_room('own','Host','[{"id":"a","name":"A","base":1},{"id":"b","name":"B","base":1},{"id":"c","name":"C","base":1}]')->>'room_id' as o \gset
select invite_code as oc from auction_rooms where id=:'o' \gset
select join_auction_room(:'oc','Host','CSK'); select who('c'); select join_auction_room(:'oc','Third','MI');
select who('a'); select refused(format('select start_auction(%L)', :'o'), 'Only the host');  -- not in the room yet
select who('b'); select set_room_locked(:'o',true);
select who('a'); select join_auction_room(:'oc','Bhuvanesh','RCB');  -- the owner can still come in
select who('c'); select refused(format('select start_auction(%L)', :'o'), 'Only the host');
select who('a'); select start_auction(:'o');
select set_auction_paused(:'o',true); select set_auction_paused(:'o',false);
select id as nextup from auction_players where room_id=:'o' and source_player_id='c' \gset
select pick_next_player(:'o',:'nextup');
select close_auction_lot(:'o',true);
select set_room_locked(:'o',false);
select who('b'); select refused(format('select kick_manager(%L,%L)', :'o', '00000000-0000-0000-0000-00000000000a'), 'owner cannot be removed');
select who('a');
select refused(format('select kick_manager(%L,%L)', :'o', '00000000-0000-0000-0000-00000000000b'), 'host cannot be removed');
select kick_manager(:'o','00000000-0000-0000-0000-00000000000c');
select end_auction(:'o');
select close_auction_room(:'o');
do $$ begin assert not exists(select 1 from public.auction_rooms where name='own'), 'owner could not close the room'; end $$;
\echo ALL OWNER CHECKS PASSED

-- Watching: sees the room, cannot bid, takes no seat, and is allowed in when joins are stopped.
\echo watching
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000d','ud@x'),('00000000-0000-0000-0000-00000000000e','ue@x'),('00000000-0000-0000-0000-00000000000f','uf@x');
select who('d'); select create_auction_room('watch','Host','[{"id":"a","name":"A","base":1},{"id":"b","name":"B","base":1}]',50,7,8)->>'room_id' as w \gset
select invite_code as wc from auction_rooms where id=:'w' \gset
select join_auction_room(:'wc','Host','CSK'); select set_room_limit(:'w',2);
select who('e'); select watch_auction_room(:'wc','Viewer');
select who('f'); select join_auction_room(:'wc','Two','MI');  -- the watcher took no seat
select who('d'); select start_auction(:'w'); select set_room_locked(:'w',true);
select who('e'); select refused(format('select place_auction_bid(%L,%L,1)', :'w', lot(:'w')), 'Choose a franchise');
select refused(format('select join_auction_room(%L,''Viewer'',''RCB'')', :'wc'), 'not letting new managers');
select refused(format('select change_my_team(%L,''RCB'')', :'w'), 'locked once');
select who('c'); select watch_auction_room(:'wc','Late viewer');
set role authenticated;
do $$ begin assert (select count(*) from public.auction_players where room_id in (select id from public.auction_rooms where name='watch'))=2, 'a watcher cannot see the players'; end $$;
reset role;
select who('d'); select set_room_locked(:'w',false);
select who('e'); select refused(format('select join_auction_room(%L,''Viewer'',''RCB'')', :'wc'), 'already has 2 managers');
\echo ALL WATCHING CHECKS PASSED

-- Team names: each manager names only their own, up to 30 characters.
\echo team names
select who('d'); select set_team_name(:'w','  Earth Defenders  ');
do $$ begin assert (select team_name from public.room_members m join public.auction_rooms r on r.id=m.room_id where r.name='watch' and m.user_id='00000000-0000-0000-0000-00000000000d')='Earth Defenders', 'not saved'; end $$;
select refused(format('select set_team_name(%L,%L)', :'w', repeat('x',31)), 'team_name_length');
select who('9'); select refused(format('select set_team_name(%L,''Spy'')', :'w'), 'You are not in this room');
\echo ALL TEAM NAME CHECKS PASSED

-- Marvel rooms seat 25; cricket stays at 15.
\echo big rooms
insert into auth.users(id,email) select ('10000000-0000-0000-0000-0000000000'||lpad(i::text,2,'0'))::uuid, 'big'||i||'@x' from generate_series(1,26) i;
create or replace function big(i int) returns void language sql as $$ select set_config('test.uid','10000000-0000-0000-0000-0000000000'||lpad(i::text,2,'0'),false) $$;
select big(1); select create_auction_room('big','Host','[{"id":"a","name":"A","base":1}]',50,7,8)->>'room_id' as g \gset
select invite_code as gc from auction_rooms where id=:'g' \gset
select refused(format('select set_room_limit(%L,25)', :'g'), 'max_managers');  -- still a cricket room
select set_room_kind(:'g','marvel'); select set_room_limit(:'g',25);
do $$
declare codes text[]:=array['CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG','DCH','PWI','RPS','KTK','GL','M16','M17','M18','M19','M20','M21','M22','M23','M24','M25'];
        c text:=(select invite_code from public.auction_rooms where name='big');
begin
 for i in 1..25 loop perform big(i); perform public.join_auction_room(c,'P'||i,codes[i]); end loop;
end $$;
select big(26); select refused(format('select join_auction_room(%L,''Late'',''M25'')', :'gc'), 'already has 25 managers');
select big(2); select change_my_team(:'g','MI');
select refused(format('select change_my_team(%L,''M26'')', :'g'), 'valid franchise');
select who('d'); select refused(format('select join_auction_room(%L,''D'',''M16'')', :'wc'), 'valid franchise');
\echo ALL BIG ROOM CHECKS PASSED
