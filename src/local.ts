// The auction run on one phone, for when there is no internet. Mirrors the rules in supabase/migrations.
import { BID_SECONDS, jumpBid, JUMPS, keptBy, nextBid, RETAIN_LIMIT, RESULT_SECONDS, type Player } from './auction';
import { DEFAULT_PURSE, MAX_MANAGERS, SQUAD_LIMIT } from './settings';
import { teamsFor, type Kind, type PoolEntry } from './vehicles';
import type { LotPlayer, Member, RoomData, Trade } from './types';

export const LOCAL_ID = 'local';
const OVERSEAS_LIMIT = 8;

const iso = (ms: number) => new Date(ms).toISOString();
const at = (value: string | null) => (value ? Date.parse(value) : 0);
const paise = (value: number) => Math.round(value * 100);

function member(data: RoomData, name: string, team: string): Member {
  const display = name.trim().slice(0, 32);
  if (!display) throw new Error('Enter a name for the manager.');
  if (!teamsFor(data.room.kind).some((f) => f.short === team)) throw new Error('Choose a team.');
  if (data.members.some((m) => m.franchise_code === team)) throw new Error('That team is taken.');
  if (data.members.length >= (data.room.max_managers ?? MAX_MANAGERS)) throw new Error('The room is full.');
  return { room_id: LOCAL_ID, user_id: `local-${Math.max(0, ...data.members.map((m) => Number(m.user_id.slice(6)))) + 1}`, display_name: display, franchise_code: team };
}

export function addManager(data: RoomData, name: string, team: string): RoomData {
  if (data.room.status !== 'lobby') throw new Error('The auction has already started.');
  return { ...data, members: [...data.members, member(data, name, team)] };
}

/** In the lobby a manager may move to any free team. Their picks from the old team are dropped. */
export function changeTeam(data: RoomData, userId: string, team: string): RoomData {
  if (data.room.status !== 'lobby') throw new Error('Teams are locked once the auction starts.');
  if (!teamsFor(data.room.kind).some((f) => f.short === team)) throw new Error('Choose a team.');
  if (data.members.some((m) => m.franchise_code === team && m.user_id !== userId)) throw new Error('That team is taken.');
  return { ...data, members: data.members.map((m) => (m.user_id === userId ? { ...m, franchise_code: team, retained: [] } : m)) };
}

/** Mirrors set_team_name, trimmed to the same length. */
export function setTeamName(data: RoomData, userId: string, name: string): RoomData {
  const team_name = name.trim().slice(0, 30) || null;
  return { ...data, members: data.members.map((m) => (m.user_id === userId ? { ...m, team_name } : m)) };
}

/** The host removes a manager. Their bids are dropped and their players leave the auction with them. */
export function removeManager(data: RoomData, userId: string, now: number): RoomData {
  const { room } = data;
  if (userId === room.host_user_id) throw new Error('The host cannot be removed.');
  if (room.status === 'completed') throw new Error('The auction has ended.');
  return {
    ...data,
    room: { ...room, bid_deadline: room.bid_deadline && !room.paused_at ? iso(now + BID_SECONDS * 1000) : room.bid_deadline },
    members: data.members.filter((m) => m.user_id !== userId),
    bids: data.bids.filter((b) => b.bidder_user_id !== userId),
    players: data.players.filter((p) => p.sold_to !== userId),
    trades: data.trades?.filter((t) => t.from_user !== userId && t.to_user !== userId),
  };
}

/** A manager picks which of their own team's players to keep. */
export function setRetained(data: RoomData, userId: string, ids: string[]): RoomData {
  if (data.room.status !== 'lobby' || !data.room.pool_size) throw new Error('Retentions are closed.');
  const me = data.members.find((m) => m.user_id === userId);
  const picked = data.players.filter((p) => ids.includes(p.source_player_id));
  if (!me || picked.length !== ids.length || picked.some((p) => p.retained_by !== me.franchise_code)) throw new Error('You can only retain your team’s players.');
  if (paise(picked.reduce((sum, p) => sum + (p.actual_sold_price_cr ?? 0), 0)) > paise(data.room.purse_cr)) throw new Error('Not enough purse remaining.');
  if (picked.length > RETAIN_LIMIT) throw new Error(`You can retain up to ${RETAIN_LIMIT} players.`);
  if (picked.length > data.room.squad_limit) throw new Error('Your squad is full.');
  if (picked.filter((p) => p.is_overseas).length > data.room.overseas_limit) throw new Error('Overseas player limit reached.');
  return { ...data, members: data.members.map((m) => (m === me ? { ...m, retained: ids } : m)) };
}

/** `pool` is already in lot order. */
export function newLocalGame(roomName: string, hostName: string, team: string, pool: PoolEntry[], retainSize: number | null = null, kind: Kind = 'cricket',
  { purse, maxManagers, squadLimit = SQUAD_LIMIT }: { purse: number; maxManagers: number; squadLimit?: number } = { purse: DEFAULT_PURSE, maxManagers: MAX_MANAGERS }): RoomData {
  const empty: RoomData = {
    room: {
      id: LOCAL_ID, kind, invite_code: 'LOCAL', name: roomName.trim() || 'Auction Arena', host_user_id: 'local-1', status: 'lobby',
      purse_cr: purse, max_managers: maxManagers, squad_limit: squadLimit, overseas_limit: OVERSEAS_LIMIT,
      pool_size: retainSize, current_player_id: null, bid_deadline: null, next_lot_at: null, paused_at: null,
    },
    members: [], bids: [],
    players: pool.map((p, i) => ({
      id: `lot-${p.id}`, source_player_id: String(p.id), player_name: p.name, country: p.country, role: p.role,
      base_price_cr: p.base, is_overseas: p.overseas, batting: p.batting, bowling: p.bowling, status: 'upcoming',
      sold_to: null, sold_price_cr: null, player_order: i + 1, reauction_count: 0,
      actual_sold_price_cr: p.actualSoldPrice, actual_winner: p.actualTeam,
      retained_by: retainSize ? keptBy(p as Player) : null,
    })),
  };
  return addManager(empty, hostName, team);
}

function openLot(data: RoomData, player: LotPlayer, now: number): RoomData {
  return {
    ...data,
    room: { ...data.room, status: 'live', current_player_id: player.id, bid_deadline: iso(now + BID_SECONDS * 1000), next_lot_at: null },
    players: data.players.map((p) => p.id !== player.id ? p
      : { ...p, status: 'live' }),
  };
}

export function start(data: RoomData, now: number): RoomData {
  if (data.room.status !== 'lobby') throw new Error('The auction has already started.');
  if (data.members.length < 2) throw new Error('At least two managers must join before starting.');
  const ready = data.room.pool_size ? retain(data, data.room.pool_size) : data;
  return openLot(ready, ready.players.find((p) => p.status === 'upcoming')!, now);
}

/** Mirrors start_auction: picked players join their team's manager, and the queue is cut to size. */
function retain(data: RoomData, size: number): RoomData {
  let order = 0;
  const players: LotPlayer[] = [];
  for (const p of data.players) {
    const owner = data.members.find((m) => m.franchise_code === p.retained_by && m.retained?.includes(p.source_player_id));
    if (owner) players.push({ ...p, status: 'sold', sold_to: owner.user_id, sold_price_cr: p.actual_sold_price_cr, player_order: 0 });
    else if (order < size) players.push({ ...p, player_order: ++order });
  }
  return { ...data, players };
}

const topBid = (data: RoomData, player: LotPlayer) => data.bids
  .filter((b) => b.player_id === player.id && b.round_no === player.reauction_count)
  .sort((a, b) => b.amount_cr - a.amount_cr)[0];

export function bid(data: RoomData, userId: string, playerId: string, amount: number, now: number): RoomData {
  const { room } = data;
  const player = data.players.find((p) => p.id === playerId);
  if (room.status !== 'live' || room.current_player_id !== playerId || !player) throw new Error('This player is not open for bidding.');
  if (room.paused_at) throw new Error('The auction is paused.');
  if (at(room.bid_deadline) <= now) throw new Error('Bidding timer has expired.');
  if (!data.members.some((m) => m.user_id === userId)) throw new Error('You are not in this room.');
  const leader = topBid(data, player);
  if (leader?.bidder_user_id === userId) throw new Error('You already hold the highest bid.');
  const next = leader ? nextBid(leader.amount_cr) : player.base_price_cr;
  const price = leader?.amount_cr ?? player.base_price_cr;
  if (![next, ...JUMPS.map((j) => jumpBid(price, j))].some((a) => paise(a) === paise(amount))) throw new Error(`Someone bid first. The price is now ${next} Cr.`);
  const squad = data.players.filter((p) => p.sold_to === userId);
  if (paise(squad.reduce((sum, p) => sum + (p.sold_price_cr ?? 0), 0) + amount) > paise(room.purse_cr)) throw new Error('Not enough purse remaining.');
  if (squad.length >= room.squad_limit) throw new Error('Your squad is full.');
  if (player.is_overseas && squad.filter((p) => p.is_overseas).length >= room.overseas_limit) throw new Error('Overseas player limit reached.');
  return {
    ...data,
    room: { ...room, bid_deadline: iso(now + BID_SECONDS * 1000) },
    bids: [{ id: `bid-${data.bids.length + 1}`, player_id: playerId, bidder_user_id: userId, amount_cr: amount, round_no: player.reauction_count }, ...data.bids],
  };
}

/** Sold to the top bid, otherwise unsold. `force` is the host skipping a player nobody has bid on. */
export function closeLot(data: RoomData, now: number, force = false): RoomData {
  const player = data.players.find((p) => p.id === data.room.current_player_id);
  if (!player || data.room.status !== 'live' || data.room.paused_at) throw new Error('No active lot.');
  const leader = topBid(data, player);
  if (force && leader) throw new Error('A player with a bid cannot be marked unsold.');
  if (!force && at(data.room.bid_deadline) > now) throw new Error('Wait for the bidding timer to finish.');
  return {
    ...data,
    room: { ...data.room, current_player_id: null, bid_deadline: null, next_lot_at: iso(now + RESULT_SECONDS * 1000) },
    players: data.players.map((p) => p.id !== player.id ? p
      : leader ? { ...p, status: 'sold', sold_to: leader.bidder_user_id, sold_price_cr: leader.amount_cr }
        : { ...p, status: 'unsold' }),
  };
}

/**
 * The host chooses who is auctioned after the current lot. The pick takes the front place in the queue
 * and those ahead of it move back one. Mirrors pick_next_player.
 */
export function pickNext(data: RoomData, playerId: string): RoomData {
  if (data.room.status !== 'live') throw new Error('The auction is not running.');
  const picked = data.players.find((p) => p.id === playerId);
  if (picked?.status !== 'upcoming') throw new Error('That player is not waiting to be auctioned.');
  const queue = data.players.filter((p) => p.status === 'upcoming').sort((a, b) => a.player_order - b.player_order);
  const order = new Map([picked, ...queue.filter((p) => p !== picked)].map((p, i) => [p.id, queue[i].player_order]));
  return {
    ...data,
    players: data.players
      .map((p) => (order.has(p.id) ? { ...p, player_order: order.get(p.id)! } : p))
      .sort((a, b) => a.player_order - b.player_order),
  };
}

function nextLot(data: RoomData, now: number): RoomData {
  const next = data.players.find((p) => p.status === 'upcoming');
  if (next) return openLot(data, next, now);
  return { ...data, room: { ...data.room, status: 'completed', next_lot_at: null } };
}

/** The host stops the auction. The open lot goes to its top bidder; everyone still waiting is unsold. Mirrors end_auction. */
export function endAuction(data: RoomData): RoomData {
  if (data.room.status !== 'live') throw new Error('The auction is not running.');
  const open = data.players.find((p) => p.id === data.room.current_player_id);
  const leader = open && topBid(data, open);
  return {
    ...data,
    room: { ...data.room, status: 'completed', current_player_id: null, bid_deadline: null, next_lot_at: null, paused_at: null },
    players: data.players.map((p) => leader && p.id === open!.id
      ? { ...p, status: 'sold', sold_to: leader.bidder_user_id, sold_price_cr: leader.amount_cr }
      : p.status === 'upcoming' || p.status === 'live' ? { ...p, status: 'unsold' } : p),
  };
}

/** Moves the auction on when a clock runs out. Returns the same object when nothing is due. */
export function tick(data: RoomData, now: number): RoomData {
  const { room } = data;
  if (room.status !== 'live' || room.paused_at) return data;
  if (room.current_player_id) return at(room.bid_deadline) <= now ? closeLot(data, now) : data;
  return at(room.next_lot_at) <= now ? nextLot(data, now) : data;
}

export function setPaused(data: RoomData, paused: boolean, now: number): RoomData {
  const { room } = data;
  if (room.status !== 'live') throw new Error('The auction is not running.');
  if (paused) return { ...data, room: { ...room, paused_at: room.paused_at ?? iso(now) } };
  if (!room.paused_at) return data;
  const held = now - at(room.paused_at);
  return {
    ...data,
    room: {
      ...room, paused_at: null,
      // At least 3 seconds after resuming, as on the server.
      bid_deadline: room.bid_deadline && iso(Math.max(at(room.bid_deadline) + held, now + 3000)),
      next_lot_at: room.next_lot_at && iso(at(room.next_lot_at) + held),
    },
  };
}

/** A game opened again waits on pause, so no player is lost while the page was closed. */
export function reopen(data: RoomData, now: number): RoomData {
  if (data.room.status !== 'live') return data;
  return {
    ...data,
    room: {
      ...data.room, paused_at: iso(now),
      bid_deadline: data.room.current_player_id ? iso(now + BID_SECONDS * 1000) : null,
    },
  };
}

/** Mirrors private.check_trade: raises if the trade is not allowed. */
function checkTrade(data: RoomData, from: string, give: string, get: string, cash: number) {
  const { room, players } = data;
  if (room.status === 'lobby') throw new Error('Trades open once the auction starts.');
  if (room.kind === 'car' || room.kind === 'bike') throw new Error('Only cricket and Marvel auctions have trades.');
  const mine = players.find((p) => p.id === give && p.sold_to === from);
  if (!mine) throw new Error('You can only give your own player.');
  const theirs = players.find((p) => p.id === get && p.sold_to && p.sold_to !== from);
  if (!theirs) throw new Error('Choose a player from another manager.');
  if (!(cash >= 0)) throw new Error('Enter the money as zero or more.');
  if (paise(cash) > paise(theirs.sold_price_cr!)) throw new Error('You cannot add more than was paid for their player.');
  // The leading bid on the open lot already has its money and place spoken for.
  const open = players.find((p) => p.id === room.current_player_id);
  const lead = open && topBid(data, open);
  const spent = players.filter((p) => p.sold_to === from).reduce((sum, p) => sum + p.sold_price_cr!, 0);
  if (paise(spent + cash + (lead?.bidder_user_id === from ? lead.amount_cr : 0)) > paise(room.purse_cr)) throw new Error('Not enough purse remaining.');
  for (const [who, leaving, arrives] of [[from, mine, theirs], [theirs.sold_to!, theirs, mine]] as const) {
    if (arrives.is_overseas && players.filter((p) => p.sold_to === who && p.is_overseas && p !== leaving).length + (lead?.bidder_user_id === who && open!.is_overseas ? 1 : 0) >= room.overseas_limit) {
      throw new Error('That would break the overseas limit.');
    }
  }
  return { mine, theirs };
}

export function offerTrade(data: RoomData, from: string, give: string, get: string, cash: number): RoomData {
  const { theirs } = checkTrade(data, from, give, get, cash);
  const trades = data.trades ?? [];
  const trade: Trade = { id: `trade-${trades.length + 1}`, from_user: from, to_user: theirs.sold_to!, give_player: give, get_player: get, cash_cr: cash, status: 'pending' };
  return { ...data, trades: [...trades, trade] };
}

/** The money travels with the prices, so every purse sum keeps working unchanged. */
export function answerTrade(data: RoomData, tradeId: string, accept: boolean): RoomData {
  const trade = data.trades?.find((t) => t.id === tradeId && t.status === 'pending');
  if (!trade) throw new Error('That offer is no longer open.');
  let { players } = data;
  if (accept) {
    const { mine, theirs } = checkTrade(data, trade.from_user, trade.give_player, trade.get_player, trade.cash_cr);
    players = players.map((p) => p === theirs ? { ...p, sold_to: trade.from_user, sold_price_cr: (paise(mine.sold_price_cr!) + paise(trade.cash_cr)) / 100 }
      : p === mine ? { ...p, sold_to: trade.to_user, sold_price_cr: (paise(theirs.sold_price_cr!) - paise(trade.cash_cr)) / 100 } : p);
  }
  const moved = [trade.give_player, trade.get_player];
  return {
    ...data, players,
    trades: data.trades!.map((t) => t === trade ? { ...t, status: accept ? 'accepted' as const : 'rejected' as const }
      : accept && t.status === 'pending' && (moved.includes(t.give_player) || moved.includes(t.get_player)) ? { ...t, status: 'rejected' as const } : t),
  };
}
