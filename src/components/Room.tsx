import { useRef, useState, type FormEvent } from 'react';
import { awards, GARAGE_SIZE, TEAM_SIZE, type Scored } from '../awards';
import { BID_SECONDS, jumpBid, JUMPS, lotCount, nextBid, playerById, RESULT_SECONDS } from '../auction';
import type { LotPlayer, Member, RoomData } from '../types';
import { HostBadge, OwnerBadge, useIsOwner, useRunsRoom } from './Brand';
import { Confetti, Gavel } from './Effects';
import { Paddle, teamStyle } from './Paddle';
import { PlayerPhoto } from './PlayerPhoto';
import { RetainSheet } from './RetainSheet';
import { Reactions, UpNext } from './Extras';
import type { Reaction } from '../useRoom';
import { useSounds } from '../useSounds';
import { budgetWarning, SQUAD_TARGET } from '../budget';
import { MyTeam, Rivals } from './Teams';
import { Trades } from './Trades';

import { tier } from '../tier';
import { cr, tagOf, teamOf, total, who } from '../format';
import { heroById, heroScore } from '../heroes';
import { MAX_MANAGERS } from '../settings';
import { isCards, noun, side, teamsFor, vehicleById } from '../vehicles';

type Props = {
  data: RoomData; userId: string; msLeft: number | null; msToNext: number | null; busy: boolean;
  onLock: (locked: boolean) => void; onName: (memberId: string, name: string) => void;
  onStart: () => void; onRetain: (memberId: string, ids: string[]) => void;
  onTeam: (memberId: string, team: string) => void; onKick: (memberId: string) => void; onEnd: () => void; onBid: (playerId: string, amount: number, bidderId?: string) => void;
  onUnsold: () => void; onPause: (paused: boolean) => void; onPickNext: (playerId: string) => void;
  onOffer: (from: string, give: string, get: string, cash: number) => void; onAnswer: (tradeId: string, accept: boolean) => void;
  reactions: Reaction[]; onReact: (emoji: string) => void; onCopy: () => void; onExit: () => void; onClose: () => void;
  /** Set when the auction runs on this one phone, with no internet. */
  local?: { onAddManager: (name: string, team: string) => void };
};

/** The Discord server where managers talk during an auction. */
const VOICE_CHAT = 'https://discord.gg/WzGqG8w8T';

export function Room(props: Props) {
  const { data, userId, onCopy, onExit } = props;
  const { room, members } = data;
  const sound = useSounds(data, props.msLeft);
  const isHost = useRunsRoom(room, userId);
  const isOwner = useIsOwner();
  const close = () => {
    if (window.confirm(props.local ? 'End this auction and delete it from this phone?' : 'Close the room? Everyone is removed and the auction is deleted.')) props.onClose();
  };
  return (
    <div className={`room ${room.status}`}>
      <div className="room-bar">
        <div className="room-title">
          <h1>{room.name}</h1>
          <p>{members.length} of {room.max_managers ?? MAX_MANAGERS} managers{data.watchers?.length ? `, ${data.watchers.length} watching` : ''}. {room.host_user_id === userId && <HostBadge />}</p>
        </div>
        {!props.local && (
          <button className="ticket" onClick={onCopy}>
            <span className="wide">Invite code</span><b>{room.invite_code}</b><span>Copy</span>
          </button>
        )}
        {room.status === 'live' && isHost && (
          <button className="control" disabled={props.busy} onClick={() => props.onPause(!room.paused_at)}>{room.paused_at ? '▶' : '⏸'}<span className="wide"> {room.paused_at ? 'Resume' : 'Pause'}</span></button>
        )}
        {room.status === 'live' && isHost && (
          <button className="control" disabled={props.busy} onClick={() => {
            if (window.confirm(`End the auction now and show the final results? A ${noun(room.kind)} with a bid goes to the top bidder. This cannot be undone.`)) props.onEnd();
          }}>End auction</button>
        )}
        {isHost && !props.local && room.status !== 'completed' && (
          <button className="control" disabled={props.busy} aria-pressed={!!room.locked} title={room.locked ? 'New managers cannot join' : 'New managers can join'}
            onClick={() => props.onLock(!room.locked)}>{room.locked ? '🔒' : '🔓'}<span> {room.locked ? 'Allow joins' : 'Stop joins'}</span></button>
        )}
        {room.status !== 'lobby' && !props.local && (
          <a className="control discord" target="_blank" rel="noreferrer" href={VOICE_CHAT} aria-label="Join voice chat on Discord">🎙️<span className="wide"> Voice chat</span></a>
        )}
        <button className="control" onClick={sound.toggle} aria-pressed={!sound.muted} aria-label={sound.muted ? 'Sound off' : 'Sound on'}>{sound.muted ? '🔇' : '🔊'}<span className="wide"> {sound.muted ? 'Sound off' : 'Sound on'}</span></button>
        <button className="quiet" onClick={onExit} title={props.local ? 'The auction is saved on this phone.' : 'Your seat is kept. Rejoin with the same code.'}>Exit<span className="wide"> to home</span></button>
        {isHost && <button className="control danger" disabled={props.busy} onClick={close}>Close room</button>}
      </div>
      {isHost && room.status !== 'completed' && members.length > 1 && (
        <details className="manage">
          <summary>Remove a manager</summary>
          <ul>
            {members.filter((m) => m.user_id !== room.host_user_id && m.user_id !== userId && !isOwner(m.user_id)).map((m) => (
              <li key={m.user_id}>
                <span>{who(m, room.kind)}</span>
                <button className="control danger" disabled={props.busy} onClick={() => {
                  if (window.confirm(`Remove ${m.display_name}? Their ${noun(room.kind)}s leave the auction with them and they cannot rejoin this room.`)) props.onKick(m.user_id);
                }}>Remove</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {room.status === 'lobby' ? <Lobby {...props} /> : <Floor {...props} />}
    </div>
  );
}

function Lobby({ data, userId, busy, onStart, onRetain, onTeam, onName, local }: Props) {
  const { room, members } = data;
  const isHost = useRunsRoom(room, userId);
  const seated = members.filter((m) => m.franchise_code).length;
  const me = local ? undefined : members.find((m) => m.user_id === userId);
  const myTeam = teamOf(me, room.kind);
  const teams = teamsFor(room.kind);
  return (
    <section className="lobby">
      <h2>Who’s at the table</h2>
      {local ? <AddManager data={data} onAdd={local.onAddManager} /> : <a className="whatsapp" target="_blank" rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`Join my ${room.kind ?? 'cricket'} auction "${room.name}". Room code: ${room.invite_code}\n${window.location.origin}/?room=${room.invite_code}`)}`}>
        Invite on WhatsApp
      </a>}
      {!local && <a className="discord" target="_blank" rel="noreferrer" href={VOICE_CHAT}>Join voice chat on Discord</a>}
      {me && myTeam && (
        <div className="my-banner" style={teamStyle(myTeam)}>
          <Paddle team={myTeam} />
          <span><b>You are {myTeam.name}</b><small>Tap any free {room.kind === 'marvel' ? 'colour' : side(room.kind)} to switch.</small></span>
        </div>
      )}
      {room.kind === 'marvel' && (local ? members : members.filter((m) => m.user_id === userId)).map((m) => (
        <TeamName key={m.user_id} label={local ? `${m.display_name}’s team name` : 'Your team name'} saved={m.team_name ?? ''} busy={busy} onSave={(name) => onName(m.user_id, name)} />
      ))}
      <ul className="seats">
        {teams.map((f) => {
          const member = members.find((m) => m.franchise_code === f.short);
          const seat = <>
            <Paddle team={teamOf(member, room.kind) ?? f} size="large" />
            <b>{member ? member.display_name : me ? 'Free' : 'Open'}</b>
            {member?.user_id === room.host_user_id && <HostBadge />}
            <OwnerBadge userId={member?.user_id} />
            <small>{member && room.kind === 'marvel' ? member.team_name : f.name}</small>
          </>;
          return (
            <li key={`${f.short}-${member?.user_id ?? 'open'}`} className={member ? (member === me ? 'taken mine-seat' : 'taken') : ''}>
              {me && !member
                ? <button type="button" disabled={busy} aria-label={`Switch to ${f.name}`} onClick={() => onTeam(me.user_id, f.short)}>{seat}</button>
                : seat}
            </li>
          );
        })}
      </ul>
      {local && (
        <ul className="switcher">
          {members.map((m) => (
            <li key={m.user_id}>
              <b>{m.display_name}</b>
              <select aria-label={`${m.display_name}’s team`} value={m.franchise_code ?? ''} onChange={(e) => onTeam(m.user_id, e.target.value)}>
                {teams.filter((f) => f.short === m.franchise_code || !members.some((x) => x.franchise_code === f.short))
                  .map((f) => <option key={f.short} value={f.short}>{f.name}</option>)}
              </select>
            </li>
          ))}
        </ul>
      )}
      {room.pool_size && members.filter((m) => local || m.user_id === userId).map((m) => (
        <RetainSheet key={`${m.user_id}-${m.franchise_code}`} data={data} member={m} busy={busy} onRetain={onRetain} />
      ))}
      {isHost
        ? <button className="primary" disabled={busy || seated < 2} onClick={onStart}>{seated < 2 ? 'Waiting for one more manager' : 'Start the auction'}</button>
        : <p className="hint">{data.watchers?.some((m) => m.user_id === userId) ? 'You are watching. ' : ''}The host starts the auction once everyone is in.</p>}
    </section>
  );
}

function TeamName({ label, saved, busy, onSave }: { label: string; saved: string; busy: boolean; onSave: (name: string) => void }) {
  const [name, setName] = useState(saved);
  return (
    <form className="team-name" onSubmit={(e) => { e.preventDefault(); onSave(name); }}>
      <label>{label}<input value={name} maxLength={30} placeholder="For example, Earth Defenders" onChange={(e) => setName(e.target.value)} /></label>
      <button className="control" disabled={busy || name.trim() === saved}>{name.trim() === saved && saved ? 'Saved' : 'Save'}</button>
    </form>
  );
}

function AddManager({ data, onAdd }: { data: RoomData; onAdd: (name: string, team: string) => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState('');
  const open = teamsFor(data.room.kind).filter((f) => !data.members.some((m) => m.franchise_code === f.short));
  const team = open.find((f) => f.short === picked) ?? open[0];
  if (!team || data.members.length >= (data.room.max_managers ?? MAX_MANAGERS)) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    onAdd(name, team.short);
    setName('');
  };
  return (
    <form className="add-manager" onSubmit={submit}>
      <input aria-label="Friend’s name" placeholder="Friend’s name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
      <select aria-label="Friend’s team" value={team.short} onChange={(e) => setPicked(e.target.value)}>
        {open.map((f) => <option key={f.short} value={f.short}>{f.name}</option>)}
      </select>
      <button className="control" disabled={!name.trim()}>Add manager</button>
    </form>
  );
}

function Floor(props: Props) {
  const { data, userId } = props;
  const { room, players } = data;
  const runs = useRunsRoom(room, userId);
  const live = players.find((p) => p.id === room.current_player_id);
  const lastLive = useRef('');
  // Phones show one of these three at a time under the bidding.
  const [tab, setTab] = useState('mine');
  if (live) lastLive.current = live.id;
  const leaderId = data.bids.filter((b) => b.player_id === live?.id && b.round_no === live.reauction_count)
    .sort((a, b) => Number(b.amount_cr) - Number(a.amount_cr))[0]?.bidder_user_id;
  return (
    <div className={`room-body show-${tab}`}>
      <div className="floor">
        <MyTeam data={data} userId={userId} />
        <div className="stage">
          {room.paused_at && <p className="paused" role="status">Auction paused{runs ? '' : ' by the host'}</p>}
          <UpNext data={data} lastPlayer={players.find((p) => p.id === lastLive.current)} />
          {live ? <Lot key={`${live.id}-${live.reauction_count}`} player={live} {...props} />
            : room.status === 'completed' ? <Finished {...props} /> : <Between {...props} lastId={lastLive.current} />}
          {room.status === 'live' && (room.kind ?? 'cricket') !== 'car' && room.kind !== 'bike' && (
            <Trades data={data} userId={userId} shared={!!props.local} busy={props.busy} onOffer={props.onOffer} onAnswer={props.onAnswer} />
          )}
          {room.status !== 'completed' && !props.local && <Reactions data={data} reactions={props.reactions} onReact={props.onReact} />}
        </div>
        <Rivals data={data} userId={userId} leaderId={leaderId}
          onKick={runs && room.status === 'live' ? props.onKick : undefined} busy={props.busy} />
      </div>
      <nav className="tabs" aria-label="Show">
        {[['mine', `My ${side(room.kind)}`], ['rivals', `Other ${side(room.kind)}s`], ['catalogue', 'Still to come']].map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      <Catalogue data={data} busy={props.busy}
        onPickNext={runs && room.status === 'live' ? props.onPickNext : undefined} />
    </div>
  );
}

const BADGE = { cricket: '🏏', car: '🚗', bike: '🏍️', marvel: '⚡' };

function Lot({ player, data, userId, msLeft, busy, onBid, onUnsold, local }: Props & { player: LotPlayer }) {
  const { room, members, players, bids } = data;
  const runs = useRunsRoom(room, userId);
  const lotBids = bids
    .filter((b) => b.player_id === player.id && b.round_no === player.reauction_count)
    .sort((a, b) => Number(b.amount_cr) - Number(a.amount_cr));
  const leader = lotBids[0];
  const leaderMember = members.find((m) => m.user_id === leader?.bidder_user_id);
  const price = Number(leader?.amount_cr ?? player.base_price_cr);
  const ask = leader ? nextBid(price) : price;

  const closed = msLeft === 0;
  /** Why this manager cannot bid right now, or an empty string. */
  const blockedFor = (managerId: string, amount: number) => {
    const myTeam = teamOf(members.find((m) => m.user_id === managerId), room.kind);
    const squad = players.filter((p) => p.sold_to === managerId);
    return !myTeam ? 'You have no franchise' :
    room.paused_at ? 'Paused' :
    closed ? 'Bidding closed' :
    leader?.bidder_user_id === managerId ? 'You’re leading' :
    squad.length >= room.squad_limit ? 'Squad full' :
    player.is_overseas && squad.filter((p) => p.is_overseas).length >= room.overseas_limit ? 'Overseas limit reached' :
    Math.round((total(squad) + amount) * 100) > Math.round(Number(room.purse_cr) * 100) ? 'Not enough purse' : '';
  };
  // One phone is shared by everyone, so each manager gets a button.
  const bidders = local ? members : members.filter((m) => m.user_id === userId);
  const secondsLeft = msLeft === null ? BID_SECONDS : Math.ceil(msLeft / 1000);
  const fraction = msLeft === null ? 1 : Math.min(1, msLeft / (BID_SECONDS * 1000));
  const leadTeam = teamOf(leaderMember, room.kind);
  const vehicle = vehicleById.get(player.source_player_id);
  const hero = heroById.get(player.source_player_id);
  const real = playerById.get(player.source_player_id);
  const form = real?.form;

  return (
    <article className="lot">
      <header>
        <span>Lot {player.player_order} of {lotCount(players)}</span>
        <span>{player.role}{!hero && `, ${player.country}`}{player.is_overseas && ' (overseas)'}</span>
      </header>

      <div className="showcase">
        <div className="tcard">
          <PlayerPhoto player={player} />
          <span className="tcard-tier">{tier(Number(player.base_price_cr), hero && heroScore(hero))}</span>
          <span className="tcard-badge" aria-hidden="true">{BADGE[room.kind ?? 'cricket']}</span>
          <span className="tcard-price">{cr(player.base_price_cr)}</span>
        </div>
        <div className="profile">
          <h2>{player.player_name}</h2>
          <p className="style-line">
            {hero ? `Main power: ${hero.power}` : vehicle ? vehicle.brand : [player.batting === 'LHB' ? 'Left-hand bat' : player.batting === 'RHB' ? 'Right-hand bat' : '',
              player.bowling && player.bowling !== '—' ? player.bowling.toLowerCase() : ''].filter(Boolean).join(', ')}
          </p>
          <p className="style-line">Base price <b>{cr(player.base_price_cr)}</b></p>
          {hero ? (
            <dl className="form" aria-label="Powers, out of 100">
              <div><dt>Strength</dt><dd>{hero.strength}</dd></div>
              <div><dt>Speed</dt><dd>{hero.speed}</dd></div>
              <div><dt>Intelligence</dt><dd>{hero.intelligence}</dd></div>
              <div><dt>Fighting</dt><dd>{hero.fighting}</dd></div>
            </dl>
          ) : vehicle ? (
            <dl className="form" aria-label="Figures">
              <div><dt>Power (hp)</dt><dd>{vehicle.hp}</dd></div>
              <div><dt>Top speed (km/h)</dt><dd>{vehicle.speed}</dd></div>
            </dl>
          ) : form ? (
            <dl className="form" aria-label="IPL 2026 season">
              <div><dt>Matches</dt><dd>{form.matches}</dd></div>
              <div><dt>Runs</dt><dd>{form.runs}</dd></div>
              <div><dt>Strike rate</dt><dd>{form.runs > 0 ? form.strikeRate.toFixed(1) : '–'}</dd></div>
              <div><dt>Wickets</dt><dd>{form.wickets}</dd></div>
              <div><dt>Economy</dt><dd>{form.economy > 0 ? form.economy.toFixed(2) : '–'}</dd></div>
            </dl>
          ) : <p className="style-line">Did not play in IPL 2026, so there are no season figures.</p>}
          {form && <small className="season">IPL 2026 season</small>}
          {vehicle && <small className="season">Approximate figures. The price is a game value.</small>}
          {hero && <small className="season">Scores out of 100 and the price are made up for this game.</small>}
        </div>
      </div>

      <div className="bidding">
        <i className={`timebar ${secondsLeft <= 3 ? 'urgent' : ''}`} aria-hidden="true"><i style={{ width: `${fraction * 100}%` }} /></i>
        <div className="price" style={leadTeam && teamStyle(leadTeam)}>
          {leader && <i className="flash" key={leader.id} aria-hidden="true" />}
          <span>{leader ? 'Highest bid' : 'Opens at'}</span>
          {leadTeam && <span className="raised" key={leader.id}><Paddle team={leadTeam} /></span>}
          <strong key={price}>{cr(price)}</strong>
          <span className="holder">{leaderMember ? who(leaderMember, room.kind) : 'No bids yet'}</span>
        </div>
        <div className={`clock ${secondsLeft <= 3 ? 'urgent' : ''}`} role="timer" aria-label={`${secondsLeft} seconds left`}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" />
            <circle className="run" cx="50" cy="50" r="44" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - fraction * 100} />
          </svg>
          <b key={secondsLeft}>{secondsLeft}</b>
        </div>
      </div>

      <ol className="trail" aria-label="Recent bids">
        {lotBids.slice(0, 4).map((bid) => {
          const team = teamOf(members.find((m) => m.user_id === bid.bidder_user_id), room.kind);
          return <li key={bid.id} style={team && teamStyle(team)}><b>{team?.tag ?? team?.short}</b> {cr(Number(bid.amount_cr))}</li>;
        })}
      </ol>

      <div className={local ? 'actions shared' : 'actions'}>
        {bidders.map((manager) => {
          const team = teamOf(manager, room.kind);
          const blocked = blockedFor(manager.user_id, ask);
          const squad = players.filter((p) => p.sold_to === manager.user_id);
          // What winning at this price would leave for the places still empty.
          const warning = !blocked && !isCards(room.kind) && budgetWarning(squad.length + 1, Number(room.purse_cr) - total(squad) - ask);
          return (
            <div key={manager.user_id} className="bidder" style={team && teamStyle(team)}>
              {local && <small>{who(manager, room.kind)}</small>}
              <button className="bid" disabled={busy || !!blocked} onClick={() => onBid(player.id, ask, manager.user_id)}>
                {blocked || <><span>Bid</span> <b>{cr(ask)}</b></>}
              </button>
              {warning && <p className="warn" role="alert">⚠️ <b>{warning.quote}</b> Win this and you have {cr(warning.each)} each for {warning.need} more to reach {SQUAD_TARGET}.</p>}
              <div className="jumps">
                {JUMPS.map((jump) => {
                  const amount = jumpBid(price, jump);
                  return (
                    <button key={jump} className="jump" disabled={busy || !!blockedFor(manager.user_id, amount)}
                      onClick={() => onBid(player.id, amount, manager.user_id)}>
                      <b>+{jump} Cr</b><small>{cr(amount)}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {data.watchers?.some((m) => m.user_id === userId) && <p className="hint">You are watching.</p>}
        {runs && !leader && <button className="quiet" disabled={busy || !!room.paused_at} onClick={onUnsold}>Skip: mark unsold</button>}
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

/** The last result, stamped, while the next player is on the way. */
function Between({ data, msToNext, lastId }: Props & { lastId: string }) {
  const { members, players, bids } = data;
  // After a page reload nothing was seen live, so fall back to the most recent sale.
  const lastSale = bids.map((bid) => players.find((p) => p.id === bid.player_id)).find((p) => p?.status === 'sold');
  const last = players.find((p) => p.id === lastId) ?? lastSale;
  const buyer = members.find((m) => m.user_id === last?.sold_to);
  const team = teamOf(buyer, data.room.kind);
  const item = noun(data.room.kind);
  const seconds = Math.min(RESULT_SECONDS, Math.ceil((msToNext ?? 0) / 1000));
  return (
    <article className="lot result">
      {last ? (
        <>
          {last.status === 'sold' && <><Gavel /><Confetti color={team?.color ?? '#ffd23f'} /></>}
          <span className={`stamp ${last.status}`}>{last.status === 'sold' ? 'Sold' : 'Unsold'}</span>
          <PlayerPhoto player={last} />
          <h2>{last.player_name}</h2>
          <p>{last.status === 'sold' ? `To ${who(buyer, data.room.kind)} for ${cr(Number(last.sold_price_cr))}.` : 'No bids.'}</p>
        </>
      ) : <h2>Ready for the next {item}</h2>}
      <p className="hint" role="status">{data.room.paused_at ? 'Paused' : seconds > 0 ? `Next ${item} in ${seconds}…` : `Bringing out the next ${item}…`}</p>
    </article>
  );
}

function Awards({ data }: { data: RoomData }) {
  const { teams, best } = awards(data);
  if (!best) return null;
  const { kind } = data.room;
  const cards = isCards(kind);
  const marvel = kind === 'marvel';
  const owner = data.members.find((m) => m.user_id === best.player.sold_to);
  const line = (label: string, pick: Scored | undefined, points: number | undefined) => (
    <div><dt>{label}</dt><dd>{pick ? <>{pick.player.player_name} <small>{points}</small></> : '–'}</dd></div>
  );
  return (
    <section className="awards">
      <h3>Winner: {who(teams[0].member, kind)}</h3>
      <div className="podium">
        {[teams[1], teams[0], teams[2]].map((t) => {
          const team = t && teamOf(t.member, kind);
          return t && team && (
            <div key={t.member.user_id} className={`place-${teams.indexOf(t) + 1}`} style={teamStyle(team)}>
              <Paddle team={team} />
              <strong>{t.points}</strong>
              <span>{(kind === 'marvel' && t.member.team_name) || t.member.display_name}</span>
            </div>
          );
        })}
      </div>
      <p>Best {noun(kind)} of the auction: <b>{best.player.player_name}</b>, {best.points} points ({marvel ? owner?.display_name : tagOf(owner, kind)}).</p>
      <ol>
        {teams.map((t) => {
          const team = teamOf(t.member, kind);
          return (
            <li key={t.member.user_id} style={team && teamStyle(team)}>
              <header><b>{who(t.member, kind)}</b><span>{t.points} points</span></header>
              <dl>
                {line(marvel ? 'Strongest' : cards ? 'Most powerful (hp)' : 'Best batter', t.batter, t.batter?.batting)}
                {line(marvel || cards ? (marvel ? 'Fastest' : 'Fastest (km/h)') : 'Best bowler', t.bowler, t.bowler?.bowling)}
                {!cards && line('Best all-rounder', t.allRounder, t.allRounder?.points)}
                {line('Best overall', t.best, t.best?.points)}
              </dl>
            </li>
          );
        })}
      </ol>
      <small>{marvel
        ? `A character scores strength, speed, intelligence and fighting added together. A team’s total is its best ${GARAGE_SIZE} characters.`
        : cards
        ? `A ${noun(kind)} scores its power in hp plus its top speed in km/h. A garage’s total is its best ${GARAGE_SIZE} ${noun(kind)}s.`
        : `Points come from IPL 2026: runs weighted by strike rate, plus 25 a wicket weighted by economy. A team’s total is its best ${TEAM_SIZE} players. Players who did not play in IPL 2026 score 0.`}</small>
    </section>
  );
}

function Finished({ data, userId, local, busy, onOffer, onAnswer }: Props) {
  const sold = data.players.filter((p) => p.status === 'sold');
  const { kind } = data.room;
  const exportCsv = () => {
    const columns = kind === 'marvel'
      ? ['Character', 'Main power', 'Side', 'Team', 'Sold price (Cr)']
      : isCards(kind)
      ? [noun(kind) === 'car' ? 'Car' : 'Bike', 'Country', 'Type', 'Garage', 'Manager', 'Sold price (Cr)']
      : ['Player', 'Country', 'Role', 'Franchise', 'Manager', 'Sold price (Cr)', 'Overseas'];
    const rows = [columns,
      ...sold.map((p) => {
        const m = data.members.find((x) => x.user_id === p.sold_to);
        const team = isCards(kind) ? teamOf(m, kind)?.name : m?.franchise_code;
        const price = Number(p.sold_price_cr).toFixed(2);
        // A Marvel team is its manager, so there is no separate manager column.
        if (kind === 'marvel') return [p.player_name, p.country, p.role, team ?? '', price];
        return [p.player_name, p.country, p.role, team ?? '', m?.display_name ?? '', price, p.is_overseas ? 'Yes' : 'No'].slice(0, columns.length);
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
      <p>{sold.length} {noun(kind)}{sold.length === 1 ? '' : 's'} sold for {cr(total(sold))}.</p>
      <Awards data={data} />
      {(data.room.kind ?? 'cricket') !== 'car' && data.room.kind !== 'bike' && (
        <Trades data={data} userId={userId} shared={!!local} busy={busy} onOffer={onOffer} onAnswer={onAnswer} />
      )}
      <button className="primary" onClick={exportCsv}>Download results (CSV)</button>
    </article>
  );
}

const ROLES = ['All', 'Batter', 'Bowler', 'All-rounder', 'WK-Batter'];

function Catalogue({ data, busy, onPickNext }: { data: RoomData; busy: boolean; onPickNext?: (playerId: string) => void }) {
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('All');
  const query = search.trim().toLowerCase();
  const waiting = data.players.filter((p) => p.status === 'upcoming');
  const next = data.players.filter((p) => p.status === 'upcoming').sort((a, b) => a.player_order - b.player_order)[0];
  const shown = waiting.filter((p) => (role === 'All' || p.role === role) && `${p.player_name} ${p.country}`.toLowerCase().includes(query));
  const { kind } = data.room;
  const roles = isCards(kind) ? ['All', ...new Set(data.players.map((p) => p.role).sort())] : ROLES;
  return (
    <aside className="catalogue">
      <h3>Still to come <span>{waiting.length}</span></h3>
      <input type="search" aria-label={`Search ${noun(kind)}s`} placeholder={kind === 'marvel' ? 'Search name or power' : 'Search name or country'} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="chips">
        {roles.map((r) => <button key={r} aria-pressed={role === r} onClick={() => setRole(r)}>{r === 'WK-Batter' ? 'Keeper' : r}</button>)}
      </div>
      <ol>
        {shown.map((p) => (
          <li key={p.id}>
            <PlayerPhoto player={p} />
            <span><b>{p.player_name}</b><small>{p.country}, {p.role}</small></span>
            <span>{cr(p.base_price_cr)}</span>
            {onPickNext && <button type="button" className="pick" disabled={busy || p.id === next?.id}
              aria-label={`Bid on ${p.player_name} next`} onClick={() => onPickNext(p.id)}>{p.id === next?.id ? 'Up next' : 'Bid next'}</button>}
          </li>
        ))}
      </ol>
      {shown.length === 0 && <p className="hint">No {noun(kind)}s match.</p>}
    </aside>
  );
}
