import { franchises } from './auction';
import type { LotPlayer, Member } from './types';

export const cr = (value: number) => `₹${Number(value || 0).toFixed(2)} Cr`;
export const teamOf = (member?: Member) => franchises.find((f) => f.short === member?.franchise_code);
export const total = (players: LotPlayer[]) => players.reduce((sum, p) => sum + Number(p.sold_price_cr ?? 0), 0);
