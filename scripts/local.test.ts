// Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import heroPhotos from '../src/hero-photos.json';
import { readdirSync, readFileSync } from 'node:fs';
import { allPlayers, drawPool, franchises, type Player } from '../src/auction';
import { setTeamName, addManager, answerTrade, bid, changeTeam, offerTrade, endAuction, newLocalGame, pickNext, removeManager, reopen, setPaused, setRetained, start, tick } from '../src/local';
import { awards } from '../src/awards';
import { cr } from '../src/format';
import { budgetWarning } from '../src/budget';
import { coalesce } from '../src/coalesce';
import { asEntry, drawVehicles, garages, teamsFor, vehicles } from '../src/vehicles';
import { heroById, heroes, heroScore } from '../src/heroes';
import { roomSettings } from '../src/settings';
import { needsPlayers } from '../src/sync';
import { keptBy, lotCount } from '../src/auction';
import { tier } from '../src/tier';
import { teamOf, who } from '../src/format';

const player = (id: number, extra: Partial<Player> = {}): Player => ({
  id, name: `Player ${id}`, country: 'India', role: 'Batter', base: 2, batting: 'RHB', bowling: '—', overseas: false,
  actualSoldPrice: 5, actualTeam: 'CSK', how: 'auction', form: null, ...extra,
});
const two = (pool = [player(1), player(2)]) => addManager(newLocalGame('Test', 'Asha', 'CSK', pool), 'Ravi', 'MI');
const ids = (g: ReturnType<typeof two>) => g.members.map((m) => m.user_id);

test('needs two managers, each with their own team', () => {
  const solo = newLocalGame('Test', 'Asha', 'CSK', [player(1)]);
  assert.throws(() => start(solo, 0), /two managers/);
  assert.throws(() => addManager(solo, 'Ravi', 'CSK'), /taken/);
  assert.throws(() => addManager(solo, '  ', 'MI'), /name/);
});

test('bids climb in the server increments and reset the 7 second clock', () => {
  let g = start(two(), 0);
  const [a, b] = ids(g);
  const lot = g.room.current_player_id!;
  g = bid(g, a, lot, 2, 1000);
  assert.throws(() => bid(g, a, lot, 2.2, 1500), /highest bid/);
  assert.throws(() => bid(g, b, lot, 2, 1500), /2\.2/);
  g = bid(g, b, lot, 2.2, 2000);
  assert.equal(Date.parse(g.room.bid_deadline!), 9000);
  assert.equal(g.bids[0].amount_cr, 2.2); // newest first
  assert.throws(() => bid(g, a, lot, 2.4, 9000), /expired/);
});

test('sells to the leader, waits 3 seconds, then brings the next player', () => {
  let g = start(two(), 0);
  const [a] = ids(g);
  g = bid(g, a, g.room.current_player_id!, 2, 1000);
  assert.equal(tick(g, 7999), g);
  g = tick(g, 8000);
  assert.equal(g.players[0].status, 'sold');
  assert.equal(g.players[0].sold_to, a);
  assert.equal(g.players[0].sold_price_cr, 2);
  assert.equal(tick(g, 10999), g);
  g = tick(g, 11000);
  assert.equal(g.players[1].status, 'live');
});

test('an unsold player never comes back, and the auction ends after the last lot', () => {
  let g = start(two([player(1)]), 0);
  g = tick(g, 7000);
  assert.equal(g.players[0].status, 'unsold');
  g = tick(g, 10000);
  assert.equal(g.room.status, 'completed');
});

test('refuses bids over the purse, squad or overseas limits', () => {
  const g = start(two([player(1, { overseas: true })]), 0);
  const [a] = ids(g);
  const lot = g.room.current_player_id!;
  const limit = (room: object) => () => bid({ ...g, room: { ...g.room, ...room } }, a, lot, 2, 1);
  assert.throws(limit({ purse_cr: 1 }), /purse/);
  assert.throws(limit({ squad_limit: 0 }), /squad/i);
  assert.throws(limit({ overseas_limit: 0 }), /Overseas/);
});

test('pause holds the clock; a reopened game comes back paused with a full clock', () => {
  let g = start(two(), 0);
  g = setPaused(g, true, 5000);
  assert.equal(tick(g, 60000), g);
  g = setPaused(g, false, 60000);
  assert.equal(Date.parse(g.room.bid_deadline!), 63000);
  const back = reopen(g, 500000);
  assert.ok(back.room.paused_at);
  assert.equal(Date.parse(back.room.bid_deadline!) - Date.parse(back.room.paused_at!), 7000);
});

test('jump bids add 5 or 10 crore and still respect the purse', () => {
  let g = start(two(), 0);
  const [a, b] = ids(g);
  const lot = g.room.current_player_id!;
  g = bid(g, a, lot, 7, 1000); // opening price 2, plus 5
  assert.equal(g.bids[0].amount_cr, 7);
  g = bid(g, b, lot, 17, 2000);
  assert.equal(g.bids[0].amount_cr, 17);
  assert.throws(() => bid(g, a, lot, 20, 2500), /Someone bid first/);
  assert.throws(() => bid({ ...g, room: { ...g.room, purse_cr: 20 } }, a, lot, 27, 2500), /purse/);
});

test('each game draws a different set of players', () => {
  const first = drawPool(50);
  const next = drawPool(50, new Set(first.map((p) => p.id)));
  assert.equal(new Set(first.map((p) => p.id)).size, 50);
  assert.equal(next.length, 50);
  assert.ok(next.every((p) => !first.some((q) => q.id === p.id)));
  assert.equal(drawPool(allPlayers.length).length, allPlayers.length);
});

test('a quarter of every draw opens in lakhs, and those prices read as lakhs', () => {
  for (const size of [20, 50, 100, 200]) {
    const drawn = drawPool(size);
    const lakhs = drawn.filter((p) => p.base < 1).length;
    assert.equal(drawn.length, size);
    assert.ok(lakhs >= Math.round(size / 4), `${lakhs} of ${size}`);
  }
  assert.equal(cr(0.3), '₹30 Lakh');
  assert.equal(cr(0.95), '₹95 Lakh');
  assert.equal(cr(1), '₹1.00 Cr');
  assert.equal(cr(0), '₹0.00 Cr');
});

test('only the players a manager picks are retained, and the queue is cut to size', () => {
  const pool = [
    player(1, { how: 'retained', actualTeam: 'CSK', actualSoldPrice: 12 }),
    player(2, { how: 'traded', actualTeam: 'RR', actualSoldPrice: 8 }),
    player(3), player(4),
  ];
  const lobby = addManager(newLocalGame('Test', 'Asha', 'CSK', pool, 2), 'Ravi', 'MI');
  assert.throws(() => setRetained(lobby, 'local-1', ['2']), /your team/);
  assert.throws(() => setRetained({ ...lobby, room: { ...lobby.room, purse_cr: 10 } }, 'local-1', ['1']), /purse/);
  assert.equal(start(lobby, 0).players[0].status, 'live'); // nothing is kept unless picked
  const g = start(setRetained(lobby, 'local-1', ['1']), 0);
  assert.equal(g.players[0].sold_to, 'local-1');
  assert.equal(g.players[0].sold_price_cr, 12);
  // RR has no manager, so its player is auctioned; player 4 falls outside the queue of two.
  assert.deepEqual(g.players.map((p) => p.source_player_id), ['1', '2', '3']);
  assert.equal(g.room.current_player_id, 'lot-2');
});

test('warns only when the money cannot fill the squad to 20', () => {
  assert.equal(budgetWarning(0, 130), null);
  assert.equal(budgetWarning(20, 0), null);
  assert.equal(budgetWarning(5, 15)?.need, 15);
});

test('a burst of changes causes one download now and only one more after it', async () => {
  let runs = 0, release = () => {};
  const refresh = coalesce(() => { runs++; return new Promise<void>((done) => { release = done; }); });
  const first = refresh();
  const burst = Array.from({ length: 400 }, () => refresh());
  assert.equal(runs, 1);
  release(); await first; await new Promise((r) => setTimeout(r));
  assert.equal(runs, 2); // the change that arrived mid-download is not lost
  release(); await Promise.all(burst);
  assert.equal(runs, 2);
});

test('a failed download does not block the next one', async () => {
  let runs = 0;
  const refresh = coalesce(async () => { if (++runs === 1) throw new Error('offline'); });
  await assert.rejects(refresh(), /offline/);
  await refresh();
  assert.equal(runs, 2);
});

test('all fifteen teams can have a manager', () => {
  let g = newLocalGame('Test', 'Host', franchises[0].short, [player(1)]);
  for (const f of franchises.slice(1)) g = addManager(g, f.name, f.short);
  assert.equal(g.members.length, 15);
});

test('a manager can move to a free team in the lobby, which drops their picks', () => {
  const pool = [player(1, { how: 'retained', actualTeam: 'CSK' }), player(2)];
  let g = addManager(newLocalGame('Test', 'Asha', 'CSK', pool, 2), 'Ravi', 'MI');
  g = setRetained(g, 'local-1', ['1']);
  assert.throws(() => changeTeam(g, 'local-1', 'MI'), /taken/);
  g = changeTeam(g, 'local-1', 'RCB');
  assert.equal(g.members[0].franchise_code, 'RCB');
  assert.deepEqual(g.members[0].retained, []);
  assert.throws(() => changeTeam(start(g, 0), 'local-1', 'CSK'), /locked/);
});

test('removing a manager takes their players and bids out of the auction, and never reuses their seat number', () => {
  let g = addManager(two(), 'Meena', 'RCB');
  g = start(g, 0);
  g = bid(g, 'local-2', g.room.current_player_id!, 2, 1000);
  g = tick(g, 8000);
  assert.throws(() => removeManager(g, 'local-1', 9000), /host/);
  g = removeManager(g, 'local-2', 9000);
  assert.equal(g.bids.length, 0);
  assert.deepEqual(g.players.map((p) => p.id), ['lot-2']); // the player they bought is gone for good
  g = { ...g, room: { ...g.room, status: 'lobby' } };
  assert.equal(addManager(g, 'New', 'MI').members.at(-1)!.user_id, 'local-4');
});

test('the host picks who comes next, and the others keep their order', () => {
  let g = start(two([player(1), player(2), player(3), player(4)]), 0);
  assert.throws(() => pickNext(g, 'lot-1'), /waiting/);
  g = pickNext(g, 'lot-4');
  assert.deepEqual(g.players.map((p) => p.id), ['lot-1', 'lot-4', 'lot-2', 'lot-3']);
  assert.deepEqual(g.players.map((p) => p.player_order), [1, 2, 3, 4]);
  g = tick(tick(g, 7000), 10000);
  assert.equal(g.room.current_player_id, 'lot-4');
});

test('an unsold player cannot be picked again', () => {
  const g = tick(tick(start(two([player(1), player(2), player(3)]), 0), 7000), 10000);
  assert.throws(() => pickNext(g, 'lot-1'), /waiting/);
});

test('awards name the best players in each squad, and the best eleven wins', () => {
  const form = (runs: number, wickets: number) => ({ matches: 10, runs, strikeRate: 140, wickets, economy: wickets ? 9 : 0 });
  const stats = new Map([
    player(1, { form: form(500, 0) }), player(2, { form: form(0, 20), role: 'Bowler' }),
    player(3, { form: form(200, 8), role: 'All-rounder' }), player(4, { form: null }),
  ].map((p) => [String(p.id), p]));
  const g = two([player(1), player(2), player(3), player(4)]);
  const sold = (owners: string[]) => ({ ...g, players: g.players.map((p, i) => ({ ...p, status: 'sold' as const, sold_to: owners[i], sold_price_cr: 2, role: stats.get(p.source_player_id)!.role })) });
  const result = awards(sold(['local-1', 'local-2', 'local-2', 'local-1']), stats);
  assert.deepEqual(result.teams.map((t) => [t.member.user_id, t.points]), [['local-2', 900], ['local-1', 500]]);
  const [second, first] = result.teams;
  assert.equal(second.batter!.player.id, 'lot-3');
  assert.equal(second.bowler!.player.id, 'lot-2');
  assert.equal(second.allRounder!.player.id, 'lot-3');
  assert.equal(second.best!.player.id, 'lot-2');
  assert.equal(first.bowler, undefined);
  assert.equal(result.best!.player.id, 'lot-1'); // 500 points, level with lot-2 and listed first
});

test('a manager can retain eight players but not nine', () => {
  const pool = Array.from({ length: 9 }, (_, i) => player(i + 1, { how: 'retained', actualTeam: 'CSK', actualSoldPrice: 1 }));
  const g = newLocalGame('Test', 'Asha', 'CSK', pool, 9);
  const ids = pool.map((p) => String(p.id));
  assert.equal(setRetained(g, 'local-1', ids.slice(0, 8)).members[0].retained!.length, 8);
  assert.throws(() => setRetained(g, 'local-1', ids), /up to 8/);
});

test('the host can end the auction early, and the open lot goes to its top bidder', () => {
  let g = start(two([player(1), player(2), player(3)]), 0);
  g = bid(g, 'local-2', 'lot-1', 2, 1000);
  g = endAuction(setPaused(g, true, 2000));
  assert.equal(g.room.status, 'completed');
  assert.deepEqual([g.room.current_player_id, g.room.bid_deadline, g.room.next_lot_at, g.room.paused_at], [null, null, null, null]);
  assert.deepEqual(g.players.map((p) => p.status), ['sold', 'unsold', 'unsold']);
  assert.equal(g.players[0].sold_to, 'local-2');
  assert.equal(g.players[0].sold_price_cr, 2);
  assert.equal(tick(g, 60000), g);
  assert.throws(() => endAuction(g), /not running/);
});

test('ending with no bid on the open lot leaves that player unsold', () => {
  const g = endAuction(start(two(), 0));
  assert.deepEqual(g.players.map((p) => p.status), ['unsold', 'unsold']);
  assert.throws(() => endAuction(two()), /not running/);
});

test('a car or bike draw holds only that kind, each with a photo, new ones first', () => {
  for (const kind of ['car', 'bike'] as const) {
    const first = drawVehicles(kind, 30);
    assert.equal(new Set(first.map((v) => v.id)).size, 30);
    assert.ok(first.every((v) => v.kind === kind && v.photo.src && v.photo.licence && v.base > 0 && v.hp > 0 && v.speed > 0));
    const next = drawVehicles(kind, 30, new Set(first.map((v) => v.id)));
    assert.ok(next.every((v) => !first.some((w) => w.id === v.id)));
  }
  assert.equal(new Set(vehicles.map((v) => v.id)).size, vehicles.length);
});

test('every garage uses a team code the database accepts', () => {
  assert.deepEqual(garages.map((g) => g.short), franchises.map((f) => f.short));
  assert.equal(new Set(garages.map((g) => g.tag)).size, garages.length);
  assert.equal(teamsFor('cricket'), franchises);
  assert.equal(teamsFor('bike'), garages);
});

test('a car auction is won by the best five cars on power plus top speed', () => {
  const pool = drawVehicles('car', 7);
  let g = addManager(newLocalGame('Test', 'Asha', 'CSK', pool.map(asEntry), null, 'car'), 'Ravi', 'MI');
  assert.equal(g.room.kind, 'car');
  g = { ...g, players: g.players.map((p, i) => ({ ...p, status: 'sold' as const, sold_to: i < 6 ? 'local-1' : 'local-2', sold_price_cr: 1 })) };
  const result = awards(g);
  const points = pool.slice(0, 6).map((v) => v.hp + v.speed).sort((a, b) => b - a);
  const total = result.teams.find((t) => t.member.user_id === 'local-1')!.points;
  assert.equal(total, points.slice(0, 5).reduce((a, b) => a + b, 0));
  assert.equal(result.best!.points, Math.max(...pool.map((v) => v.hp + v.speed)));
});

test('every drawable character is scored and priced', () => {
  assert.ok(heroes.length >= 80);
  assert.equal(new Set(heroes.map((h) => h.id)).size, heroes.length);
  assert.equal(new Set(heroes.map((h) => h.name)).size, heroes.length);
  for (const h of heroes) {
    assert.ok([h.strength, h.speed, h.intelligence, h.fighting].every((n) => n >= 1 && n <= 100), h.name);
    assert.ok(h.base > 0 && h.power && h.side, h.name);
  }
});

test('a marvel draw is shuffled without repeats, new characters first', () => {
  const first = drawVehicles('marvel', 30);
  assert.equal(new Set(first.map((h) => h.id)).size, 30);
  const next = drawVehicles('marvel', 30, new Set(first.map((h) => h.id)));
  assert.ok(next.every((h) => !first.some((w) => w.id === h.id)));
});

test('a marvel team is called by its manager’s name only', () => {
  const g = newLocalGame('Test', 'Siddharth Raja', 'CSK', drawVehicles('marvel', 2).map(asEntry), null, 'marvel');
  const team = teamOf(g.members[0], 'marvel')!;
  assert.equal(team.name, 'Siddharth Raja');
  assert.equal(team.tag, 'SR');
  assert.equal(who(g.members[0], 'marvel'), 'Siddharth Raja');
  assert.equal(who(g.members[0], 'car'), 'Siddharth Raja (RED)');
  assert.deepEqual(teamsFor('marvel').slice(0, 15).map((t) => t.short), franchises.map((f) => f.short)); // the rest are Marvel-only seats
});

test('a marvel auction is won by the best five characters on their four scores', () => {
  const pool = drawVehicles('marvel', 7);
  let g = addManager(newLocalGame('Test', 'Asha', 'CSK', pool.map(asEntry), null, 'marvel'), 'Ravi', 'MI');
  g = { ...g, players: g.players.map((p, i) => ({ ...p, status: 'sold' as const, sold_to: i < 6 ? 'local-1' : 'local-2', sold_price_cr: 1 })) };
  const sum = (h: (typeof heroes)[number]) => h.strength + h.speed + h.intelligence + h.fighting;
  const result = awards(g);
  const points = (pool as typeof heroes).slice(0, 6).map(sum).sort((a, b) => b - a);
  assert.equal(result.teams.find((t) => t.member.user_id === 'local-1')!.points, points.slice(0, 5).reduce((a, b) => a + b, 0));
});

test('a car, bike or marvel host sets the amount and the number of managers', () => {
  for (const kind of ['car', 'bike', 'marvel'] as const) {
    assert.deepEqual(roomSettings(kind, '500', 4, 10), { purse: 500, maxManagers: 4, squadLimit: kind === 'marvel' ? 10 : 25 });
  }
  assert.deepEqual(roomSettings('cricket', '500', 4, 7), { purse: 130, maxManagers: 15, squadLimit: 25 });
});

test('a blank or impossible setting is brought back into range', () => {
  assert.deepEqual(roomSettings('car', '', 1), { purse: 130, maxManagers: 2, squadLimit: 25 });
  assert.deepEqual(roomSettings('car', 'abc', 99), { purse: 130, maxManagers: 15, squadLimit: 25 });
  assert.deepEqual(roomSettings('car', '0', 5.7), { purse: 1, maxManagers: 5, squadLimit: 25 });
  assert.equal(roomSettings('car', '99999999', 2).purse, 10000);
  assert.equal(roomSettings('car', '12.345', 2).purse, 12.35);
});

test('the chosen amount and manager limit hold in a game on one phone', () => {
  let g = newLocalGame('Test', 'Asha', 'CSK', drawVehicles('car', 2).map(asEntry), null, 'car', { purse: 1, maxManagers: 2 });
  g = addManager(g, 'Ravi', 'MI');
  assert.throws(() => addManager(g, 'Meena', 'RCB'), /full/);
  g = start(g, 0);
  assert.equal(g.room.purse_cr, 1);
  const lot = g.players.find((p) => p.id === g.room.current_player_id)!;
  assert.throws(() => bid(g, g.members[0].user_id, lot.id, lot.base_price_cr + 5, 100), /purse/);
});

test('the lot count stays at or above the lot number after a manager is removed', () => {
  const players = [{ player_order: 0 }, { player_order: 3 }, { player_order: 4 }];
  assert.equal(lotCount(players), 4);
  assert.equal(lotCount([]), 0);
});

test('the player list is downloaded again when the room changes without a new bid', () => {
  const seen = { key: 'r|live|lot1', updatedAt: 't1', bidId: 'b1' };
  assert.equal(needsPlayers(null, seen), true);
  assert.equal(needsPlayers(seen, { ...seen }), false);
  assert.equal(needsPlayers(seen, { ...seen, updatedAt: 't2', bidId: 'b2' }), false); // a bid
  assert.equal(needsPlayers(seen, { ...seen, updatedAt: 't2' }), true); // the host picked the next player
  assert.equal(needsPlayers(seen, { ...seen, key: 'r|live|lot2' }), true);
});

test('only MCU characters are drawn, while older rooms still know the rest', () => {
  const names = new Set(heroes.map((h) => h.name));
  assert.ok(names.has('Iron Man') && names.has('Jean Grey') && names.has('Deadpool'));
  for (const name of ['Storm', 'Rogue', 'Venom', 'Morbius', 'Carnage', 'Apocalypse']) assert.ok(!names.has(name), name);
  assert.equal(heroes.length, 175);
  assert.equal(heroById.get('hero-storm')?.name, 'Storm');
});

test('a card is ranked by its opening price', () => {
  assert.deepEqual([7, 5, 2, 1.5, 1, 0.75, 0.3].map((price) => tier(price)), ['Legendary', 'Legendary', 'Rare', 'Uncommon', 'Uncommon', 'Common', 'Common']);
});

test('on one phone the purse can be spent to the last paisa and no further', () => {
  let g = newLocalGame('Test', 'Asha', 'CSK', [player(1, { base: 3 }), player(2, { base: 2 }), player(3, { base: 2.05 })], null, 'cricket', { purse: 5, maxManagers: 15 });
  g = start(addManager(g, 'Ravi', 'MI'), 0);
  const [a] = ids(g);
  g = tick(bid(g, a, g.room.current_player_id!, 3, 100), 8000);
  g = tick(g, 12000);
  g = tick(bid(g, a, g.room.current_player_id!, 2, 12100), 20000);
  assert.equal(g.players.filter((p) => p.sold_to === a).reduce((sum, p) => sum + p.sold_price_cr!, 0), 5);
  g = tick(g, 24000);
  assert.throws(() => bid(g, a, g.room.current_player_id!, 2.05, 24100), /purse/);
});

test('the database price list matches every player', () => {
  // Every migration in order, so a later price update wins.
  const sql = readdirSync('supabase/migrations').sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
  const listed = [...new Map([...sql.matchAll(/\('(\d+)','(\w+)',([\d.]+)\)/g)].map(([, id, team, price]) => [id, `${id} ${team} ${Number(price)}`])).values()];
  const expected = allPlayers.map((p) => `${p.id} ${p.actualTeam} ${p.actualSoldPrice}`);
  assert.deepEqual(listed.sort(), expected.sort());
});

/** Two finished squads: Asha holds the first lot (bought for 2), Ravi the second (bought for 5, overseas). */
const traded = (kind: 'cricket' | 'marvel' | 'car' = 'cricket') => {
  let g = newLocalGame('Test', 'Asha', 'CSK', [player(1), player(2, { base: 5, overseas: true })], null, kind, { purse: 10, maxManagers: 15 });
  g = start(addManager(g, 'Ravi', 'MI'), 0);
  const [a, b] = ids(g);
  g = tick(tick(bid(g, a, g.room.current_player_id!, 2, 100), 8000), 12000);
  g = tick(tick(bid(g, b, g.room.current_player_id!, 5, 12100), 20000), 24000);
  return { g, a, b, mine: 'lot-1', theirs: 'lot-2' };
};
const spent = (g: ReturnType<typeof two>, user: string) => g.players.filter((p) => p.sold_to === user).reduce((sum, p) => sum + p.sold_price_cr!, 0);

test('an accepted trade swaps the players and moves the money from one purse to the other', () => {
  const { g, a, b, mine, theirs } = traded();
  const offered = offerTrade(g, a, mine, theirs, 1.5);
  assert.equal(offered.players.find((p) => p.id === mine)!.sold_to, a); // nothing moves until accepted
  const done = answerTrade(offered, offered.trades![0].id, true);
  assert.equal(done.players.find((p) => p.id === mine)!.sold_to, b);
  assert.equal(done.players.find((p) => p.id === theirs)!.sold_to, a);
  assert.equal(spent(done, a), 3.5);
  assert.equal(spent(done, b), 3.5);
  assert.equal(done.trades![0].status, 'accepted');
});

test('a rejected trade changes nothing', () => {
  const { g, a, mine, theirs } = traded('marvel');
  const offered = offerTrade(g, a, mine, theirs, 0);
  const done = answerTrade(offered, offered.trades![0].id, false);
  assert.deepEqual(done.players, g.players);
  assert.throws(() => answerTrade(done, done.trades![0].id, true), /no longer open/);
});

test('trades are for started cricket and marvel auctions, within the purse', () => {
  const { g, a, mine, theirs } = traded();
  assert.throws(() => offerTrade({ ...g, room: { ...g.room, status: 'lobby' } }, a, mine, theirs, 0), /once the auction starts/);
  assert.throws(() => offerTrade(traded('car').g, a, mine, theirs, 0), /cricket and Marvel/);
  assert.throws(() => offerTrade(g, a, theirs, mine, 0), /own player/);
  assert.throws(() => offerTrade(g, a, mine, theirs, 5.01), /more than was paid/);
  assert.throws(() => offerTrade(g, a, mine, theirs, -1), /money/);
  assert.throws(() => offerTrade({ ...g, room: { ...g.room, purse_cr: 4 } }, a, mine, theirs, 2.5), /purse/);
  assert.throws(() => offerTrade({ ...g, room: { ...g.room, overseas_limit: 0 } }, a, mine, theirs, 0), /overseas/);
});

test('players bought at the real auction can be retained too', () => {
  assert.equal(keptBy(player(1, { how: 'auction', actualTeam: 'MI' })), 'MI');
});

/** Mid-auction: Asha and Ravi own one player each and the third lot is open. */
const midway = () => {
  let g = newLocalGame('Test', 'Asha', 'CSK', [player(1), player(2, { base: 5 }), player(3, { base: 6, overseas: true })], null, 'cricket', { purse: 10, maxManagers: 15 });
  g = start(addManager(g, 'Ravi', 'MI'), 0);
  const [a, b] = ids(g);
  g = tick(tick(bid(g, a, g.room.current_player_id!, 2, 100), 8000), 12000);
  g = tick(tick(bid(g, b, g.room.current_player_id!, 5, 12100), 20000), 24000);
  return { g, a, b };
};

test('managers can trade while the auction is running, and pause does not stop it', () => {
  const { g, a, b } = midway();
  const offered = offerTrade(setPaused(g, true, 24100), a, 'lot-1', 'lot-2', 1);
  const done = answerTrade(offered, offered.trades![0].id, true);
  assert.equal(done.players.find((p) => p.id === 'lot-2')!.sold_to, a);
  assert.equal(spent(done, b), 4);
});

test('money and places held by a leading bid cannot be traded away', () => {
  const { g, a } = midway();
  const leading = bid(g, a, 'lot-3', 6, 24100); // 2 spent and 6 bid leaves 2 of 10
  assert.throws(() => offerTrade(leading, a, 'lot-1', 'lot-2', 2.5), /purse/);
  assert.equal(offerTrade(leading, a, 'lot-1', 'lot-2', 2).trades!.length, 1);
  // Accepted later, after more of the purse has gone on the open lot, the old offer is refused.
  const offered = offerTrade(g, a, 'lot-1', 'lot-2', 3);
  assert.throws(() => answerTrade(bid(offered, a, 'lot-3', 6, 24100), 'trade-1', true), /purse/);
});

test('removing a manager also removes the offers about their players', () => {
  const { g, a, b } = midway();
  const offered = offerTrade(g, a, 'lot-1', 'lot-2', 0);
  assert.deepEqual(removeManager(offered, b, 24100).trades, []);
});

test('most Marvel characters open at 1 crore and only the weaker ones in lakhs', () => {
  for (const h of heroes) assert.equal(h.base, heroScore(h) >= 255 ? 1 : heroScore(h) >= 225 ? 0.5 : 0.2, h.name);
  assert.ok(heroes.filter((h) => h.base < 1).length <= heroes.length / 4, 'too many in lakhs');
  assert.deepEqual([320, 280, 200].map((score) => tier(1, score)), ['Legendary', 'Rare', 'Common']);
});

test('a Marvel room gives 50 crore and 7 characters unless the host changes it', () => {
  assert.deepEqual(roomSettings('marvel', '', 15), { purse: 50, maxManagers: 15, squadLimit: 7 });
  assert.equal(roomSettings('marvel', '', 15, 99).squadLimit, 25);
  let g = newLocalGame('Test', 'Asha', 'CSK', drawVehicles('marvel', 3).map(asEntry), null, 'marvel', { purse: 50, maxManagers: 15, squadLimit: 1 });
  g = start(addManager(g, 'Ravi', 'MI'), 0);
  const [a] = ids(g);
  g = tick(tick(bid(g, a, g.room.current_player_id!, g.players[0].base_price_cr, 100), 8000), 12000);
  assert.throws(() => bid(g, a, g.room.current_player_id!, g.players[1].base_price_cr, 12100), /full/);
});


test('a Marvel manager can name their team, and an empty name goes back to their own', () => {
  let g = addManager(newLocalGame('Test', 'Asha', 'CSK', drawVehicles('marvel', 2).map(asEntry), null, 'marvel'), 'Ravi', 'MI');
  const [a] = ids(g);
  g = setTeamName(g, a, '  Avengers of Chennai  ');
  assert.equal(teamOf(g.members[0], 'marvel')!.name, 'Avengers of Chennai');
  assert.equal(teamOf(g.members[0], 'marvel')!.tag, 'AO');
  assert.equal(who(g.members[0], 'marvel'), 'Avengers of Chennai (Asha)');
  assert.equal(who(setTeamName(g, a, '   ').members[0], 'marvel'), 'Asha');
  assert.equal(setTeamName(g, a, 'x'.repeat(50)).members[0].team_name!.length, 30);
});

test('a Marvel room seats up to 25 managers, other rooms 15', () => {
  assert.equal(teamsFor('marvel').length, 25);
  assert.equal(new Set(teamsFor('marvel').map((t) => t.short)).size, 25);
  assert.equal(teamsFor('cricket').length, 15);
  assert.equal(roomSettings('marvel', '', 99).maxManagers, 25);
  assert.equal(roomSettings('car', '', 99).maxManagers, 15);
  let g = newLocalGame('Test', 'M1', 'CSK', drawVehicles('marvel', 2).map(asEntry), null, 'marvel', { purse: 50, maxManagers: 25, squadLimit: 7 });
  for (const seat of teamsFor('marvel').slice(1)) g = addManager(g, seat.name, seat.short);
  assert.equal(g.members.length, 25);
});

test('every character photo belongs to a character and carries its free licence and credit', () => {
  const photos = Object.entries(heroPhotos);
  assert.ok(photos.length >= 20);
  for (const [id, photo] of photos) {
    assert.ok(heroById.has(id), id);
    assert.match(photo.src, /^https:\/\/(thumb|upload)\.wikimedia\.org\//, id);
    assert.match(photo.page, /^https:\/\/commons\.wikimedia\.org\//, id);
    assert.ok(photo.author && /^(CC|Public)/.test(photo.licence), id);
  }
});
