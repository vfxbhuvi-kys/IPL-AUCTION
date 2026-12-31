import { budgetWarning, SQUAD_TARGET } from '../budget';
import { cr, teamOf, total } from '../format';
import type { Member, RoomData } from '../types';
import { isVehicle, noun } from '../vehicles';
import { Paddle, teamStyle } from './Paddle';

const ROLES = [['Batter', 'Batters'], ['Bowler', 'Bowlers'], ['WK-Batter', 'Wicket-keepers'], ['All-rounder', 'All-rounders']];

function standing({ room, players }: RoomData, member: Member) {
  const squad = players.filter((p) => p.sold_to === member.user_id);
  const left = Number(room.purse_cr) - total(squad);
  return { squad, left, percent: Math.max(0, (left / Number(room.purse_cr)) * 100) };
}

export function MyTeam({ data, userId }: { data: RoomData; userId: string }) {
  const me = data.members.find((m) => m.user_id === userId);
  const { kind } = data.room;
  const vehicle = isVehicle(kind);
  const team = teamOf(me, kind);
  const yours = vehicle ? 'Your garage' : 'Your team';
  if (!me || !team) return <aside className="panel mine"><h3>{yours}</h3><p className="empty">You have no {vehicle ? 'garage' : 'franchise'}.</p></aside>;
  const { squad, left, percent } = standing(data, me);
  const warning = vehicle ? null : budgetWarning(squad.length, left);
  const groups = vehicle ? [...new Set(squad.map((p) => p.role))].map((role) => [role, role]) : ROLES;
  return (
    <aside className="panel mine" style={teamStyle(team)}>
      <div className="team-head">
        <Paddle team={team} />
        <span className="who"><b>{yours}</b><small>{team.name}</small></span>
      </div>
      <div className="purse"><small>Your purse</small><strong key={left}>{cr(left)}</strong></div>
      <span className="meter"><i style={{ width: `${percent}%` }} /></span>
      <p className="counts">{squad.length}/{data.room.squad_limit} {noun(kind)}s{!vehicle && `, ${squad.filter((p) => p.is_overseas).length}/${data.room.overseas_limit} overseas`}</p>
      {!vehicle && squad.length < SQUAD_TARGET && <p className="counts">{SQUAD_TARGET - squad.length} more to reach {SQUAD_TARGET}: about {cr(Math.max(0, left) / (SQUAD_TARGET - squad.length))} each.</p>}
      {warning && <p className="warn" role="status">⚠️ <b>{warning.quote}</b></p>}
      {groups.map(([role, label]) => {
        const group = squad.filter((p) => p.role === role);
        return (
          <section key={role}>
            <h4>{label} <span>{group.length}</span></h4>
            <ul>{group.map((p) => <li key={p.id}><span>{p.player_name}{p.player_order === 0 && <small> retained</small>}</span><span>{cr(Number(p.sold_price_cr))}</span></li>)}</ul>
          </section>
        );
      })}
    </aside>
  );
}

export function Rivals({ data, userId, leaderId, onKick, busy }: {
  data: RoomData; userId: string; leaderId?: string;
  /** Given to the host while the match runs. */
  onKick?: (memberId: string) => void; busy?: boolean;
}) {
  const { kind } = data.room;
  const others = data.members.filter((m) => m.user_id !== userId && teamOf(m, kind));
  const heading = isVehicle(kind) ? 'Other garages' : 'Other teams';
  return (
    <aside className="panel rivals">
      <h3>{heading}</h3>
      {others.length === 0 && <p className="empty">No {heading.toLowerCase()} yet.</p>}
      {others.map((member) => {
        const team = teamOf(member, kind)!;
        const { squad, left, percent } = standing(data, member);
        return (
          <section key={member.user_id} style={teamStyle(team)} className={member.user_id === leaderId ? 'leading' : ''}>
            <div className="team-head">
              <Paddle team={team} />
              <span className="who"><b>{member.display_name}</b><small>{squad.length} {noun(kind)}s{!isVehicle(kind) && `, ${squad.filter((p) => p.is_overseas).length} overseas`}</small></span>
              <strong>{cr(left)}</strong>
            </div>
            <span className="meter"><i style={{ width: `${percent}%` }} /></span>
            {onKick && <button type="button" className="kick" disabled={busy} onClick={() => {
              if (window.confirm(`Remove ${member.display_name}? Their ${noun(kind)}s leave the auction with them and they cannot rejoin this room.`)) onKick(member.user_id);
            }}>Remove {member.display_name}</button>}
            {squad.length === 0 ? <p className="empty">No {noun(kind)}s yet.</p> : (
              <ul>{squad.map((p) => <li key={p.id}><span>{p.player_name}</span><span>{cr(Number(p.sold_price_cr))}</span></li>)}</ul>
            )}
          </section>
        );
      })}
    </aside>
  );
}
