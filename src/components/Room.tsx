import { useRef, useState } from 'react';
import { franchises, nextBid, playerById, type Franchise } from '../auction';
import type { LotPlayer, Member, RoomData } from '../types';
import { Confetti, Gavel } from './Effects';
import { Paddle, teamStyle } from './Paddle';

const BID_SECONDS = 20;
export const cr = (value: number) => `₹${Number(value || 0).toFixed(2)} Cr`;
const teamOf = (member?: Member) => franchises.find((f) => f.short === member?.franchise_code);
const total = (players: LotPlayer[]) => players.reduce((sum, p) => sum + Number(p.sold_price_cr ?? 0), 0);

type Props = {
  data: RoomData; userId: string; msLeft: number | null; busy: boolean;
  onStart: () => void; onBid: (playerId: string, amount: number) => void;
  onUnsold: () => void; onNext: () => void; onCopy: () => void; onExit: () => void;
};

export function Room(props: Props) {
  const { data, userId, onCopy, onExit } = props;
  const { room, members } = data;
  return (
    <>
      <div className="room-bar">
        <div>
          <h1>{room.name}</h1>
          <p>{members.length} of 10 managers. {room.host_user_id === userId ? 'You are the host.' : ''}</p>
        </div>
        <button className="ticket" onClick={onCopy}>
          <span>Invite code</span><b>{room.invite_code}</b><span>Copy</span>
        </button>
        <button className="quiet" onClick={onExit} title="Your seat is kept. Rejoin with the same code.">Exit to home</button>
      </div>
      {room.status === 'lobby' ? <Lobby {...props} /> : <Floor {...props} />}
    </>
  );
}

function Lobby({ data, userId, busy, onStart }: Props) {
  const { room, members } = data;
  const isHost = room.host_user_id === userId;
  const seated = members.filter((m) => m.franchise_code).length;
  return (
    <section className="lobby">
      <h2>Who’s at the table</h2>
      <ul className="seats">
        {franchises.map((f) => {
          const member = members.find((m) => m.franchise_code === f.short);
          return (
            <li key={`${f.short}-${member?.user_id ?? 'open'}`} className={member ? 'taken' : ''}>
              <Paddle team={f} size="large" />
              <b>{member ? member.display_name : 'Open'}</b>
              <small>{f.name}</small>
            </li>
          );
        })}
      </ul>
      {isHost
        ? <button className="primary" disabled={busy || seated < 2} onClick={onStart}>{seated < 2 ? 'Waiting for one more manager' : 'Start the auction'}</button>
        : <p className="hint">The host starts the auction once everyone is in.</p>}
    </section>
  );
}

function Floor(props: Props) {
  const { data, userId } = props;
  const { room, players } = data;
  const live = players.find((p) => p.id === room.current_player_id);
  const lastLive = useRef('');
  if (live) lastLive.current = live.id;
  return (
    <div className="floor">
      <div className="floor-main">
        {live ? <Lot key={`${live.id}-${live.reauction_count}`} player={live} {...props} />
          : room.status === 'completed' ? <Finished {...props} /> : <Between {...props} lastId={lastLive.current} />}
        <Purses data={data} userId={userId} />
      </div>
      <Catalogue data={data} />
    </div>
  );
}

function Lot({ player, data, userId, msLeft, busy, onBid, onUnsold }: Props & { player: LotPlayer }) {
  const { room, members, players, bids } = data;
  const lotBids = bids
    .filter((b) => b.player_id === player.id && b.round_no === player.reauction_count)
    .sort((a, b) => Number(b.amount_cr) - Number(a.amount_cr));
  const leader = lotBids[0];
  const leaderMember = members.find((m) => m.user_id === leader?.bidder_user_id);
  const price = Number(leader?.amount_cr ?? player.base_price_cr);
  const ask = leader ? nextBid(price) : price;

  const mine = members.find((m) => m.user_id === userId);
  const myTeam = teamOf(mine);
  const squad = players.filter((p) => p.sold_to === userId);
  const closed = msLeft === 0;
  const blocked =
    !myTeam ? 'You have no franchise' :
    closed ? 'Bidding closed' :
    leader?.bidder_user_id === userId ? 'You’re leading' :
    squad.length >= room.squad_limit ? 'Squad full' :
    player.is_overseas && squad.filter((p) => p.is_overseas).length >= room.overseas_limit ? 'Overseas limit reached' :
    Math.round((total(squad) + ask) * 100) > Math.round(Number(room.purse_cr) * 100) ? 'Not enough purse' : '';
  const secondsLeft = msLeft === null ? null : Math.ceil(msLeft / 1000);
  const leadTeam = teamOf(leaderMember);
  const real = playerById.get(player.source_player_id);
  const form = real?.form;

  return (
    <article className="lot">
      <header>
        <span>Lot {player.player_order} of {players.length}{player.reauction_count > 0 && ', second time round'}</span>
        <span>{player.role}, {player.country}{player.is_overseas && ' (overseas)'}</span>
      </header>
      <h2>{player.player_name}</h2>
      <p className="style-line">
        {[player.batting === 'LHB' ? 'Left-hand bat' : player.batting === 'RHB' ? 'Right-hand bat' : '',
          player.bowling && player.bowling !== '—' ? player.bowling.toLowerCase() : ''].filter(Boolean).join(', ')}. Base price {cr(player.base_price_cr)}.
      </p>

      {form ? (
        <dl className="form" aria-label="IPL 2026 season">
          <div><dt>Matches in 2026</dt><dd>{form.matches}</dd></div>
          {(form.runs > 0 || player.role !== 'Bowler') && <div><dt>Runs</dt><dd>{form.runs}</dd></div>}
          {form.runs > 0 && <div><dt>Strike rate</dt><dd>{form.strikeRate.toFixed(1)}</dd></div>}
          {(form.wickets > 0 || player.role === 'Bowler') && <div><dt>Wickets</dt><dd>{form.wickets}</dd></div>}
          {form.economy > 0 && <div><dt>Economy</dt><dd>{form.economy.toFixed(2)}</dd></div>}
        </dl>
      ) : <p className="style-line">Did not play in IPL 2026.</p>}

      <div className="price" style={leadTeam && teamStyle(leadTeam)}>
        <span>{leader ? 'Highest bid' : 'Opens at'}</span>
        {leadTeam && <span className="raised" key={leader.id}><Paddle team={leadTeam} /></span>}
        <strong key={price}>{cr(price)}</strong>
        <span className="holder">{leaderMember ? `${leaderMember.display_name} (${leaderMember.franchise_code})` : 'No bids yet'}</span>
      </div>

      <div className={`clock ${secondsLeft !== null && secondsLeft <= 5 ? 'urgent' : ''}`}>
        <div className="balls" aria-hidden="true">
          {Array.from({ length: BID_SECONDS }, (_, i) => <i key={i} className={secondsLeft === null || i < secondsLeft ? 'left' : ''} />)}
        </div>
        <span role="timer">{secondsLeft === null ? 'Clock starts with the first bid' : secondsLeft === 0 ? 'Hammer down' : `${secondsLeft}s left`}</span>
      </div>

      <div className="actions">
        <button className="bid" style={myTeam && teamStyle(myTeam)} disabled={busy || !!blocked} onClick={() => onBid(player.id, ask)}>
          {blocked || <><span>Bid</span> <b>{cr(ask)}</b></>}
        </button>
        {room.host_user_id === userId && !leader && <button className="quiet" disabled={busy} onClick={onUnsold}>Mark unsold</button>}
      </div>

      {player.actual_sold_price_cr !== null && (
        <details>
          <summary>Peek at the real IPL 2027 deal</summary>
          {player.actual_winner}, {cr(player.actual_sold_price_cr)}{real && ` (${real.how === 'auction' ? 'bought at auction' : real.how})`}.
        </details>
      )}
    </article>
  );
}

/** Shown after the hammer falls: the last result, stamped, until the host calls the next player. */
function Between({ data, userId, busy, onNext, lastId }: Props & { lastId: string }) {
  const { room, members, players, bids } = data;
  // After a page reload nothing was seen live, so fall back to the most recent sale.
  const lastSale = bids.map((bid) => players.find((p) => p.id === bid.player_id)).find((p) => p?.status === 'sold');
  const last = players.find((p) => p.id === lastId) ?? lastSale;
  const buyer = members.find((m) => m.user_id === last?.sold_to);
  const team = teamOf(buyer);
  return (
    <article className="lot result">
      {last ? (
        <>
          {last.status === 'sold' && <><Gavel /><Confetti color={team?.color ?? '#ffd23f'} /></>}
          <span className={`stamp ${last.status}`}>{last.status === 'sold' ? 'Sold' : 'Unsold'}</span>
          <h2>{last.player_name}</h2>
          <p>{last.status === 'sold' ? `To ${buyer?.display_name} (${buyer?.franchise_code}) for ${cr(Number(last.sold_price_cr))}.` : 'No bids.'}</p>
        </>
      ) : <h2>Ready for the next player</h2>}
      {room.host_user_id === userId
        ? <button className="primary" disabled={busy} onClick={onNext}>Call the next player</button>
        : <p className="hint">Waiting for the host to call the next player.</p>}
    </article>
  );
}

function Finished({ data }: Props) {
  const sold = data.players.filter((p) => p.status === 'sold');
  const exportCsv = () => {
    const rows = [['Player', 'Country', 'Role', 'Franchise', 'Manager', 'Sold price (Cr)', 'Overseas'],
      ...sold.map((p) => {
        const m = data.members.find((x) => x.user_id === p.sold_to);
        return [p.player_name, p.country, p.role, m?.franchise_code ?? '', m?.display_name ?? '', Number(p.sold_price_cr).toFixed(2), p.is_overseas ? 'Yes' : 'No'];
      })];
    // Leading =+-@ would be run as a formula by spreadsheet apps.
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `auction-${data.room.invite_code}.csv` });
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <article className="lot result">
      <h2>That’s the auction</h2>
      <p>{sold.length} players sold for {cr(total(sold))}.</p>
      <button className="primary" onClick={exportCsv}>Download results (CSV)</button>
    </article>
  );
}

function Purses({ data, userId }: { data: RoomData; userId: string }) {
  const { room, members, players } = data;
  return (
    <section className="purses">
      <h3>Purses and squads</h3>
      {members.map((member) => {
        const team: Franchise | undefined = teamOf(member);
        if (!team) return null;
        const squad = players.filter((p) => p.sold_to === member.user_id);
        const left = Number(room.purse_cr) - total(squad);
        return (
          <details key={member.user_id} style={teamStyle(team)} className={member.user_id === userId ? 'you' : ''}>
            <summary>
              <Paddle team={team} />
              <span className="who"><b>{member.display_name}{member.user_id === userId && ' (you)'}</b>
                <small>{squad.length}/{room.squad_limit} players, {squad.filter((p) => p.is_overseas).length}/{room.overseas_limit} overseas</small></span>
              <strong>{cr(left)}</strong>
              <span className="meter"><i style={{ width: `${Math.max(0, (left / Number(room.purse_cr)) * 100)}%` }} /></span>
            </summary>
            {squad.length === 0 ? <p className="hint">No players yet.</p> : (
              <ul>{squad.map((p) => <li key={p.id}><span>{p.player_name}</span><span>{cr(Number(p.sold_price_cr))}</span></li>)}</ul>
            )}
          </details>
        );
      })}
    </section>
  );
}

const ROLES = ['All', 'Batter', 'Bowler', 'All-rounder', 'WK-Batter'];

function Catalogue({ data }: { data: RoomData }) {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('All');
  const query = search.trim().toLowerCase();
  const waiting = data.players.filter((p) => p.status === 'upcoming' || (p.status === 'unsold' && p.reauction_count === 0));
  const shown = waiting.filter((p) => (role === 'All' || p.role === role) && `${p.player_name} ${p.country}`.toLowerCase().includes(query));
  return (
    <aside className="catalogue">
      <h3>Still to come <span>{waiting.length}</span></h3>
      <input type="search" aria-label="Search players" placeholder="Search name or country" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="chips">
        {ROLES.map((r) => <button key={r} aria-pressed={role === r} onClick={() => setRole(r)}>{r === 'WK-Batter' ? 'Keeper' : r}</button>)}
      </div>
      <ol>
        {shown.map((p) => (
          <li key={p.id}>
            <span><b>{p.player_name}</b><small>{p.country}, {p.role}{p.status === 'unsold' && ', returning'}</small></span>
            <span>{cr(p.base_price_cr)}</span>
          </li>
        ))}
      </ol>
      {shown.length === 0 && <p className="hint">No players match.</p>}
    </aside>
  );
}
