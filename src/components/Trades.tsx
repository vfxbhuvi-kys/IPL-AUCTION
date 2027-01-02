import { useState, type FormEvent } from 'react';
import { cr, who } from '../format';
import type { RoomData } from '../types';
import { noun } from '../vehicles';

type Props = {
  data: RoomData; userId: string; busy: boolean;
  /** One phone is passed around, so any manager can offer and answer on it. */
  shared: boolean;
  onOffer: (from: string, give: string, get: string, cash: number) => void;
  onAnswer: (tradeId: string, accept: boolean) => void;
};

/** One player for another, with money added if the offer says so. */
export function Trades({ data, userId, busy, shared, onOffer, onAnswer }: Props) {
  const { room, members, players } = data;
  const [picked, setPicked] = useState(userId);
  const [give, setGive] = useState('');
  const [get, setGet] = useState('');
  const [cash, setCash] = useState('');
  const from = shared ? picked : userId;
  const item = noun(room.kind);
  const member = (id: string) => members.find((m) => m.user_id === id);
  const player = (id: string) => players.find((p) => p.id === id);
  const mine = players.filter((p) => p.sold_to === from);
  const others = players.filter((p) => p.sold_to && p.sold_to !== from);
  if (!member(from) || !players.some((p) => p.sold_to)) return null;
  const waiting = (data.trades ?? []).filter((t) => t.status === 'pending' && (shared || t.to_user === userId)).length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onOffer(from, give, get, Number(cash || 0));
  };

  const title = `Trade ${item}s`;
  const body = (
    <>
      <form onSubmit={submit}>
        {shared && <label>Offer from
          <select value={from} onChange={(e) => { setPicked(e.target.value); setGive(''); setGet(''); }}>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}
          </select>
        </label>}
        <label>You give
          <select required value={give} onChange={(e) => setGive(e.target.value)}>
            <option value="">Choose your {item}</option>
            {mine.map((p) => <option key={p.id} value={p.id}>{p.player_name}, {cr(Number(p.sold_price_cr))}</option>)}
          </select>
        </label>
        <label>You get
          <select required value={get} onChange={(e) => setGet(e.target.value)}>
            <option value="">Choose their {item}</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.player_name}, {cr(Number(p.sold_price_cr))} ({member(p.sold_to!)?.display_name})</option>)}
          </select>
        </label>
        <label>Money you add (₹ Cr)
          <input type="number" inputMode="decimal" min="0" step="0.05" placeholder="0" value={cash} onChange={(e) => setCash(e.target.value)} />
        </label>
        <button className="primary" disabled={busy || !give || !get}>Send offer</button>
      </form>
      <ul>
        {(data.trades ?? []).map((t) => (
          <li key={t.id}>
            <span><b>{who(member(t.from_user), room.kind)}</b> offers {player(t.give_player)?.player_name}
              {Number(t.cash_cr) > 0 && ` and ${cr(Number(t.cash_cr))}`} for {player(t.get_player)?.player_name} from {member(t.to_user)?.display_name}.</span>
            {t.status !== 'pending' ? <em>{t.status === 'accepted' ? 'Accepted' : 'Rejected'}</em> : <span className="row">
              {(shared || t.to_user === userId) && <button type="button" className="primary" disabled={busy} onClick={() => onAnswer(t.id, true)}>Accept</button>}
              {(shared || t.to_user === userId || t.from_user === userId) && <button type="button" className="secondary" disabled={busy} onClick={() => onAnswer(t.id, false)}>{!shared && t.from_user === userId ? 'Cancel' : 'Reject'}</button>}
            </span>}
          </li>
        ))}
      </ul>
    </>
  );

  // During the auction it stays folded away, so the bidding is not pushed off the screen.
  return room.status === 'completed'
    ? <section className="trades"><h3>{title}</h3>{body}</section>
    : <details className="trades sheet"><summary>{title}{waiting > 0 && <b> ({waiting} waiting for an answer)</b>}</summary>{body}</details>;
}
