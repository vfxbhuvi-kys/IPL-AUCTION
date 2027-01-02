// The car and bike auctions. Rebuild the list with scripts/build-vehicles.cjs.
import { franchises, type Franchise, type Player } from './auction';
import { heroes, type Hero } from './heroes';
import data from './vehicles.json';

export type Kind = 'cricket' | 'car' | 'bike' | 'marvel';
type Vehicle = {
  id: string; kind: 'car' | 'bike'; name: string; brand: string; country: string; type: string;
  /** Approximate engine or motor power and top speed (km/h). */
  hp: number; speed: number;
  /** Opening price in the game, in crore. Not a market quote. */
  base: number;
  photo: { src: string; page: string; author: string; licence: string };
};

export const vehicles = data as Vehicle[];
export const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

/** Cars, bikes and Marvel characters are drawn as cards: no overseas limit, retentions or sets. */
export const isCards = (kind?: Kind) => kind === 'car' || kind === 'bike' || kind === 'marvel';
export const noun = (kind?: Kind) => (kind === 'car' ? 'car' : kind === 'bike' ? 'bike' : kind === 'marvel' ? 'character' : 'player');
/** What a manager's side is called. */
export const side = (kind?: Kind) => (kind === 'car' || kind === 'bike' ? 'garage' : 'team');

/** A shuffled draw of one kind, taking those that were not in the last game first. */
export function drawVehicles(kind: 'car' | 'bike' | 'marvel', size: number, lastGame: Set<string> = new Set(), random: () => number = Math.random) {
  const cards: (Vehicle | Hero)[] = kind === 'marvel' ? heroes : vehicles.filter((v) => v.kind === kind);
  const shuffled = cards
    .map((v) => ({ v, at: random() + (lastGame.has(v.id) ? 1 : 0) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.v);
  return shuffled.slice(0, size).map((v) => ({ v, at: random() })).sort((a, b) => a.at - b.at).map((x) => x.v);
}

/**
 * A card in the shape the auction rooms store. For a vehicle the type is the role and the brand takes the
 * batting column. For a character the side is the role and the main power takes the country column.
 */
export const asEntry = (v: Vehicle | Hero) => ({
  id: v.id, name: v.name, base: v.base, bowling: '', overseas: false, actualSoldPrice: null, actualTeam: null,
  ...(v.kind === 'marvel' ? { country: v.power, role: v.side, batting: '' } : { country: v.country, role: v.type, batting: v.brand }),
});
export type PoolEntry = Player | ReturnType<typeof asEntry>;

// The garages use the franchise codes, so the database treats a car or bike room like any other.
const GARAGES: [string, string, string, string][] = [
  ['Redline Garage', 'RED', '#FFCB05', '#15183A'], ['Blue Piston Works', 'BLU', '#0A63B8', '#FFFFFF'],
  ['Crimson Torque', 'CRM', '#C4121F', '#FFFFFF'], ['Midnight Drift', 'MID', '#452C73', '#FFFFFF'],
  ['Orange Apex', 'APX', '#F2641A', '#15183A'], ['Pink Slipstream', 'SLP', '#DB2F86', '#FFFFFF'],
  ['Cobalt Cylinders', 'CBT', '#1E3C96', '#FFFFFF'], ['Scarlet Revs', 'REV', '#E5383F', '#15183A'],
  ['Carbon Crew', 'CRB', '#1B2A41', '#FFFFFF'], ['Turbo Teal', 'TRB', '#3FC1D0', '#15183A'],
  ['Navy Nitro', 'NOS', '#2B3A67', '#FFFFFF'], ['Sky Throttle', 'SKY', '#2F9BE3', '#15183A'],
  ['Violet V12', 'V12', '#6F2C91', '#FFFFFF'], ['Purple Gearbox', 'GBX', '#6A2C83', '#FFFFFF'],
  ['Amber Exhaust', 'AMB', '#E8702A', '#15183A'],
];
export const garages: Franchise[] = GARAGES.map(([name, tag, color, ink], i) => ({ short: franchises[i].short, tag, name, color, ink }));

// A Marvel team is named after its manager, so a free seat is known only by its colour.
const COLOURS = ['Gold', 'Blue', 'Crimson', 'Indigo', 'Orange', 'Pink', 'Cobalt', 'Scarlet', 'Carbon', 'Teal', 'Navy', 'Sky', 'Violet', 'Purple', 'Amber',
  'Lime', 'Maroon', 'Olive', 'Bronze', 'Slate', 'Magenta', 'Forest', 'Coral', 'Steel', 'Plum'];
// Seats 16 to 25 have no franchise behind them; their codes match private.seat_ok in the database.
const EXTRA = ['#6fae1f', '#8c1c2c', '#7a7a1c', '#a66a2c', '#5b6675', '#c21c9c', '#1f6b3a', '#f2685f', '#4a7fa5', '#6d2e63'];
const seats: Franchise[] = COLOURS.map((name, i) => {
  const base = garages[i] ?? { short: `M${i + 1}`, color: EXTRA[i - garages.length], ink: '#FFFFFF' };
  return { ...base, name, tag: String(i + 1) };
});

export const teamsFor = (kind?: Kind) => (kind === 'marvel' ? seats : isCards(kind) ? garages : franchises);
