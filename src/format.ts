import type { LotPlayer, Member } from './types';
import { teamsFor, type Kind } from './vehicles';

/** Amounts are held in crore. Under one crore they read in lakhs. */
export const cr = (value: number) => {
  const lakhs = Math.round(Number(value || 0) * 100);
  return lakhs > 0 && lakhs < 100 ? `₹${lakhs} Lakh` : `₹${Number(value || 0).toFixed(2)} Cr`;
};
const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
};
/** The franchise in a cricket room, the garage in a car or bike room, or the manager's own name in a Marvel room. */
export const teamOf = (member?: Member, kind?: Kind) => {
  const team = teamsFor(kind).find((f) => f.short === member?.franchise_code);
  return team && member && kind === 'marvel' ? { ...team, name: member.display_name, tag: initials(member.display_name) } : team;
};
export const tagOf = (member?: Member, kind?: Kind) => {
  const team = teamOf(member, kind);
  return team?.tag ?? team?.short ?? '';
};
/** A manager with their team's short name. A Marvel team is the manager, so the name stands alone. */
export const who = (member?: Member, kind?: Kind) => (kind === 'marvel' ? `${member?.display_name}` : `${member?.display_name} (${tagOf(member, kind)})`);
export const total = (players: LotPlayer[]) => players.reduce((sum, p) => sum + Number(p.sold_price_cr ?? 0), 0);
