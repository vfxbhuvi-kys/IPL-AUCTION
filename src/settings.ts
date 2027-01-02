import type { Kind } from './vehicles';
import { isCards } from './vehicles';

export const DEFAULT_PURSE = 130;
export const MAX_MANAGERS = 15;
/** Marvel rooms have more seats than the fifteen franchises and garages. */
export const maxManagersFor = (kind: Kind) => (kind === 'marvel' ? 25 : MAX_MANAGERS);
export const VOICE_CHAT = 'https://discord.gg/WzGqG8w8T';
export const SQUAD_LIMIT = 25;
export const MARVEL_SQUAD = 7;
export const defaultPurse = (kind: Kind) => (kind === 'marvel' ? 50 : DEFAULT_PURSE);
export const MIN_PURSE = 1;
export const TOP_PURSE = 10000;

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** What a new room starts with. Car, bike and Marvel hosts choose money and seats; Marvel hosts also choose the team size. */
export function roomSettings(kind: Kind, amount: string, managers: number, squad = MARVEL_SQUAD) {
  if (!isCards(kind)) return { purse: DEFAULT_PURSE, maxManagers: MAX_MANAGERS, squadLimit: SQUAD_LIMIT };
  const typed = amount.trim() === '' || !Number.isFinite(Number(amount)) ? defaultPurse(kind) : Number(amount);
  return {
    purse: Math.round(within(typed, MIN_PURSE, TOP_PURSE) * 100) / 100,
    maxManagers: within(Math.trunc(managers), 2, maxManagersFor(kind)),
    squadLimit: kind === 'marvel' ? within(Math.trunc(squad), 1, SQUAD_LIMIT) : SQUAD_LIMIT,
  };
}
