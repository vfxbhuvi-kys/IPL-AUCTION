import type { LotPlayer, Member } from './types';
import { teamsFor, type Kind } from './vehicles';

/** Amounts are held in crore. Under one crore they read in lakhs. */
export const cr = (value: number) => {
  const lakhs = Math.round(Number(value || 0) * 100);
  return lakhs > 0 && lakhs < 100 ? `₹${lakhs} Lakh` : `₹${Number(value || 0).toFixed(2)} Cr`;
};
/** The franchise in a cricket room, or the garage in a car or bike room. */
export const teamOf = (member?: Member, kind?: Kind) => teamsFor(kind).find((f) => f.short === member?.franchise_code);
export const tagOf = (member?: Member, kind?: Kind) => {
  const team = teamOf(member, kind);
  return team?.tag ?? team?.short ?? '';
};
export const total = (players: LotPlayer[]) => players.reduce((sum, p) => sum + Number(p.sold_price_cr ?? 0), 0);
