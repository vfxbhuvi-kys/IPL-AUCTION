import { franchises } from './auction';
import type { LotPlayer, Member } from './types';

/** Amounts are held in crore. Under one crore they read in lakhs. */
export const cr = (value: number) => {
  const lakhs = Math.round(Number(value || 0) * 100);
  return lakhs > 0 && lakhs < 100 ? `₹${lakhs} Lakh` : `₹${Number(value || 0).toFixed(2)} Cr`;
};
export const teamOf = (member?: Member) => franchises.find((f) => f.short === member?.franchise_code);
export const total = (players: LotPlayer[]) => players.reduce((sum, p) => sum + Number(p.sold_price_cr ?? 0), 0);
