// End-of-auction awards, scored on each player's IPL 2026 season.
import { playerById, type Player } from './auction';
import type { LotPlayer, Member, RoomData } from './types';
import { isVehicle, vehicleById } from './vehicles';

/** Only the best eleven count, so a bigger squad does not win by size alone. */
export const TEAM_SIZE = 11;
export const GARAGE_SIZE = 5;

export type Scored = { player: LotPlayer; batting: number; bowling: number; points: number };
export type TeamAwards = {
  member: Member; points: number; left: number;
  batter?: Scored; bowler?: Scored; allRounder?: Scored; best?: Scored;
};

/** Runs weighted by strike rate, and 25 a wicket weighted by economy. No season played scores nothing. */
function score(player: LotPlayer, stats: Map<string, Player>): Scored {
  const form = stats.get(player.source_player_id)?.form;
  const batting = form ? Math.round(form.runs * (form.strikeRate / 140)) : 0;
  const bowling = form && form.economy > 0 ? Math.round(form.wickets * 25 * (9 / form.economy)) : 0;
  return { player, batting, bowling, points: batting + bowling };
}

/** For a vehicle, `batting` holds its power and `bowling` its top speed. */
function scoreVehicle(player: LotPlayer): Scored {
  const v = vehicleById.get(player.source_player_id);
  const batting = v?.hp ?? 0;
  const bowling = v?.speed ?? 0;
  return { player, batting, bowling, points: batting + bowling };
}

/** The highest scorer on `key`, if anyone scored at all. */
const top = (list: Scored[], key: 'batting' | 'bowling' | 'points') =>
  list.reduce<Scored | undefined>((best, s) => (s[key] > (best?.[key] ?? 0) ? s : best), undefined);

export function awards(data: RoomData, stats: Map<string, Player> = playerById) {
  const vehicle = isVehicle(data.room.kind);
  const size = vehicle ? GARAGE_SIZE : TEAM_SIZE;
  const sold = data.players.filter((p) => p.status === 'sold').map((p) => (vehicle ? scoreVehicle(p) : score(p, stats)));
  const teams: TeamAwards[] = data.members.map((member) => {
    const squad = sold.filter((s) => s.player.sold_to === member.user_id);
    const eleven = squad.map((s) => s.points).sort((a, b) => b - a).slice(0, size);
    return {
      member,
      points: eleven.reduce((sum, n) => sum + n, 0),
      left: Number(data.room.purse_cr) - squad.reduce((sum, s) => sum + Number(s.player.sold_price_cr), 0),
      batter: top(squad, 'batting'),
      bowler: top(squad, 'bowling'),
      allRounder: top(squad.filter((s) => s.player.role === 'All-rounder'), 'points'),
      best: top(squad, 'points'),
    };
  });
  // Level on points: the team with more money left ranks higher.
  teams.sort((a, b) => b.points - a.points || b.left - a.left);
  return { teams, best: top(sold, 'points') };
}
