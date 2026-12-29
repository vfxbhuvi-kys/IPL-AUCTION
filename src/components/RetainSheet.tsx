import { useEffect, useState } from 'react';
import { RETAIN_LIMIT } from '../auction';
import { cr, teamOf } from '../format';
import type { LotPlayer, Member, RoomData } from '../types';
import { Paddle, teamStyle } from './Paddle';
import { PlayerPhoto } from './PlayerPhoto';

type Props = { data: RoomData; member: Member; busy: boolean; onRetain: (memberId: string, ids: string[]) => void };

const price = (p: LotPlayer) => Number(p.actual_sold_price_cr);

/** A full-screen room where a manager stamps the players to keep. */
export function RetainSheet({ data, member, busy, onRetain }: Props) {
  const [open, setOpen] = useState(false);
  const { room, players } = data;
  const team = teamOf(member);
  const mine = players.filter((p) => p.retained_by === member.franchise_code).sort((a, b) => price(b) - price(a));
  const picked = member.retained ?? [];
  const chosen = mine.filter((p) => picked.includes(p.source_player_id));
  const left = Number(room.purse_cr) - chosen.reduce((sum, p) => sum + price(p), 0);
  const overseas = chosen.filter((p) => p.is_overseas).length;

  // The page behind must not scroll while the sheet is over it.
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  if (!team) return null;
  if (mine.length === 0) return <p className="hint retain-none">{team.name} have no past squad to retain from.</p>;

  return (
    <>
      <button type="button" className="retain-open" style={teamStyle(team)} onClick={() => setOpen(true)}>
        <Paddle team={team} />
        <span><b>{member.display_name}: retain players</b><small>{chosen.length} of {RETAIN_LIMIT} kept, {cr(left)} left to bid</small></span>
      </button>
      {open && (
        <div className="sheet-over" role="dialog" aria-modal="true" aria-label={`Retain ${team.name} players`} style={teamStyle(team)}>
          <header>
            <Paddle team={team} />
            <span><b>{team.name}</b><small>Keep up to {RETAIN_LIMIT} players. Keeping none is fine.</small></span>
          </header>
          <ul>
            {mine.map((p) => {
              const on = picked.includes(p.source_player_id);
              const why = on ? '' : price(p) > left + 0.001 ? 'Not enough purse' : chosen.length >= RETAIN_LIMIT ? `${RETAIN_LIMIT} already kept` : chosen.length >= room.squad_limit ? 'Squad full'
                : p.is_overseas && overseas >= room.overseas_limit ? 'Overseas full' : '';
              return (
                <li key={p.id} className={on ? 'kept' : ''}>
                  <PlayerPhoto player={p} />
                  {on && <span className="kept-stamp" aria-hidden="true">Kept</span>}
                  <button type="button" aria-pressed={on} disabled={busy || !!why}
                    onClick={() => onRetain(member.user_id, on ? picked.filter((id) => id !== p.source_player_id) : [...picked, p.source_player_id])}>
                    <b>{p.player_name}</b>
                    <small>{p.role}{p.is_overseas && ', overseas'}</small>
                    <em>{why || cr(price(p))}</em>
                  </button>
                </li>
              );
            })}
          </ul>
          <footer>
            <span><small>Left to bid</small><b>{cr(left)}</b></span>
            <button type="button" className="primary" onClick={() => setOpen(false)}>Done, {chosen.length} of {RETAIN_LIMIT} kept</button>
          </footer>
        </div>
      )}
    </>
  );
}
