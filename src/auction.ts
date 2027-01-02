import players from './players.json';

/** How each real IPL 2027 contract came about. */
export type Player = {
  id: number; name: string; country: string; role: string; base: number; batting: string; bowling: string; overseas: boolean;
  actualSoldPrice: number; actualTeam: string; how: string;
  form: { matches: number; runs: number; strikeRate: number; wickets: number; economy: number } | null;
};

// Every IPL 2027 squad, most expensive first. Rebuild with scripts/build-players.cjs.
// Data: iplt20players.com, CC BY 4.0 (match figures from Cricsheet, ODC-BY).
export const allPlayers = players as Player[];
export const playerById = new Map(allPlayers.map((p) => [String(p.id), p]));

/** Lot order: batters, fast bowlers, keepers, all-rounders, spinners, a few of each at a time. */
const SET_SIZE = 5;
const spins = (bowling: string) => /spin|orthodox|break/i.test(bowling);
const isSpin = (p: Player) => spins(p.bowling);

/** The name of the set a player belongs to. */
export function setName(role: string, bowling: string) {
  if (role === 'Bowler') return spins(bowling) ? 'Spin bowlers' : 'Fast bowlers';
  return role === 'Batter' ? 'Batters' : role === 'WK-Batter' ? 'Wicket-keepers' : 'All-rounders';
}

export const REACTIONS = ['👏', '🔥', '😮', '😂', '💸', '😭'];
const GROUPS: ((p: Player) => boolean)[] = [
  (p) => p.role === 'Batter',
  (p) => p.role === 'Bowler' && !isSpin(p),
  (p) => p.role === 'WK-Batter',
  (p) => p.role === 'All-rounder',
  (p) => p.role === 'Bowler' && isSpin(p),
];

function shuffled<T>(list: T[], random: () => number) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The share of every draw that opens in lakhs (a base price under one crore). */
const LAKH_SHARE = 0.25;

/**
 * A new draw for every game. It picks from a wider group of the best-paid players,
 * taking those who were not in the last game first. Lakh-priced players have their own
 * group, as they would rarely make the best-paid list.
 */
export function drawPool(size: number, lastGame: Set<number> = new Set(), random: () => number = Math.random) {
  const lakh = allPlayers.filter((p) => p.base < 1);
  const crore = allPlayers.filter((p) => p.base >= 1);
  const lakhCount = Math.min(lakh.length, Math.max(Math.round(size * LAKH_SHARE), size - crore.length));
  const pick = (group: Player[], count: number) => {
    const candidates = group.slice(0, Math.ceil(count * 2.4));
    const fresh = shuffled(candidates.filter((p) => !lastGame.has(p.id)), random);
    const repeat = shuffled(candidates.filter((p) => lastGame.has(p.id)), random);
    return [...fresh, ...repeat].slice(0, count);
  };
  return auctionOrder(shuffled([...pick(lakh, lakhCount), ...pick(crore, size - lakhCount)], random), random);
}

/** The team a manager can retain this player from: whoever has them for IPL 2027. */
export const keptBy = (p: Player): string | null => p.actualTeam || null;

/**
 * With retentions on, every player goes into the room: the draw first, then the rest as reserves.
 * Starting the auction hands kept players to their teams and cuts the queue back to size.
 */
export function withReserves(drawn: Player[], random: () => number = Math.random) {
  const inDraw = new Set(drawn.map((p) => p.id));
  return [...drawn, ...auctionOrder(shuffled(allPlayers.filter((p) => !inDraw.has(p.id)), random), random)];
}

/** A few of each kind at a time. Keeps the incoming order inside each group; which group opens is random. */
export function auctionOrder(pool: Player[], random: () => number = Math.random) {
  const queues = shuffled(GROUPS, random).map((fits) => pool.filter(fits));
  const ordered: Player[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) ordered.push(...q.splice(0, SET_SIZE));
  return ordered;
}

/** The most players a manager can keep. Mirrored in set_my_retentions. */
export const RETAIN_LIMIT = 8;

/** Mirrors the clock and result pause in the database functions. */
export const BID_SECONDS = 7;
export const RESULT_SECONDS = 3;

/** `tag` is set for car and bike garages, which have no logo and show it instead of the code. */
export type Franchise = { name: string; short: string; color: string; ink: string; tag?: string };

export const franchises: Franchise[] = [
  { short: 'CSK', name: 'Chennai Super Kings', color: '#FFCB05', ink: '#15183A' },
  { short: 'MI', name: 'Mumbai Indians', color: '#0A63B8', ink: '#FFFFFF' },
  { short: 'RCB', name: 'Royal Challengers Bengaluru', color: '#C4121F', ink: '#FFFFFF' },
  { short: 'KKR', name: 'Kolkata Knight Riders', color: '#452C73', ink: '#FFFFFF' },
  { short: 'SRH', name: 'Sunrisers Hyderabad', color: '#F2641A', ink: '#15183A' },
  { short: 'RR', name: 'Rajasthan Royals', color: '#DB2F86', ink: '#FFFFFF' },
  { short: 'DC', name: 'Delhi Capitals', color: '#1E3C96', ink: '#FFFFFF' },
  { short: 'PBKS', name: 'Punjab Kings', color: '#E5383F', ink: '#15183A' },
  { short: 'GT', name: 'Gujarat Titans', color: '#1B2A41', ink: '#FFFFFF' },
  { short: 'LSG', name: 'Lucknow Super Giants', color: '#3FC1D0', ink: '#15183A' },
  // Past franchises. New codes also need adding to join_auction_room in the database.
  { short: 'DCH', name: 'Deccan Chargers', color: '#2B3A67', ink: '#FFFFFF' },
  { short: 'PWI', name: 'Pune Warriors India', color: '#2F9BE3', ink: '#15183A' },
  { short: 'RPS', name: 'Rising Pune Supergiant', color: '#6F2C91', ink: '#FFFFFF' },
  { short: 'KTK', name: 'Kochi Tuskers Kerala', color: '#6A2C83', ink: '#FFFFFF' },
  { short: 'GL', name: 'Gujarat Lions', color: '#E8702A', ink: '#15183A' },
];

/** Big raises a manager can jump straight to, in crore. Mirrored in place_auction_bid. */
export const JUMPS = [5, 10];
export const jumpBid = (current: number, jump: number) => Math.round((current + jump) * 100) / 100;

/** Mirrors the increments in the place_auction_bid database function. */
export function nextBid(current: number) {
  const step = current < 1 ? 0.05 : current < 2 ? 0.1 : current < 5 ? 0.2 : 0.25;
  return Math.round((current + step) * 100) / 100;
}

/** The highest lot number in play. Removing a manager leaves gaps, so a count of players would fall short of it. */
export const lotCount = (players: { player_order: number }[]) => players.reduce((most, p) => Math.max(most, p.player_order), 0);
