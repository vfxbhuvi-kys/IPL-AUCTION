import type { Kind } from './vehicles';
import { isCards } from './vehicles';

export const DEFAULT_PURSE = 130;
export const MAX_MANAGERS = 15;
export const MIN_PURSE = 1;
export const TOP_PURSE = 10000;

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** What a new room starts with. Only car, bike and Marvel hosts choose; cricket stays at the usual figures. */
export function roomSettings(kind: Kind, amount: string, managers: number) {
  if (!isCards(kind)) return { purse: DEFAULT_PURSE, maxManagers: MAX_MANAGERS };
  const typed = amount.trim() === '' || !Number.isFinite(Number(amount)) ? DEFAULT_PURSE : Number(amount);
  return {
    purse: Math.round(within(typed, MIN_PURSE, TOP_PURSE) * 100) / 100,
    maxManagers: within(Math.trunc(managers), 2, MAX_MANAGERS),
  };
}
