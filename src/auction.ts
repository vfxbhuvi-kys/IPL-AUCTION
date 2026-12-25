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

export type Franchise = { name: string; short: string; color: string; ink: string };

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
];

/** Mirrors the increments in the place_auction_bid database function. */
export function nextBid(current: number) {
  const step = current < 1 ? 0.05 : current < 2 ? 0.1 : current < 5 ? 0.2 : 0.25;
  return Math.round((current + step) * 100) / 100;
}
