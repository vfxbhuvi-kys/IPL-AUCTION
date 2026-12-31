// The car and bike auctions. Rebuild the list with scripts/build-vehicles.cjs.
import { franchises, type Franchise, type Player } from './auction';
import data from './vehicles.json';

export type Kind = 'cricket' | 'car' | 'bike';
export type Vehicle = {
  id: string; kind: 'car' | 'bike'; name: string; brand: string; country: string; type: string;
  /** Approximate engine or motor power and top speed (km/h). */
  hp: number; speed: number;
  /** Opening price in the game, in crore. Not a market quote. */
  base: number;
  photo: { src: string; page: string; author: string; licence: string };
};

export const vehicles = data as Vehicle[];
export const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

export const isVehicle = (kind?: Kind) => kind === 'car' || kind === 'bike';
export const noun = (kind?: Kind) => (kind === 'car' ? 'car' : kind === 'bike' ? 'bike' : 'player');

/** A shuffled draw of one kind, taking those that were not in the last game first. */
export function drawVehicles(kind: 'car' | 'bike', size: number, lastGame: Set<string> = new Set(), random: () => number = Math.random) {
  const shuffled = vehicles.filter((v) => v.kind === kind)
    .map((v) => ({ v, at: random() + (lastGame.has(v.id) ? 1 : 0) }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.v);
  return shuffled.slice(0, size).map((v) => ({ v, at: random() })).sort((a, b) => a.at - b.at).map((x) => x.v);
}

/** A vehicle in the shape the auction rooms store: the type is the role and the brand takes the batting column. */
export const asEntry = (v: Vehicle) => ({
  id: v.id, name: v.name, country: v.country, role: v.type, base: v.base, batting: v.brand, bowling: '',
  overseas: false, actualSoldPrice: null, actualTeam: null,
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

export const teamsFor = (kind?: Kind) => (isVehicle(kind) ? garages : franchises);
