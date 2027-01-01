import { useRef, type CSSProperties } from 'react';
import { REACTIONS, setName } from '../auction';
import type { LotPlayer, RoomData } from '../types';
import type { Reaction } from '../useRoom';
import { isCards } from '../vehicles';

/** Which set is being sold and which comes after it. */
export function UpNext({ data, lastPlayer }: { data: RoomData; lastPlayer?: LotPlayer }) {
  const live = data.players.find((p) => p.id === data.room.current_player_id);
  const upcoming = data.players.filter((p) => p.status === 'upcoming');
  const queue = live ? [live, ...upcoming] : upcoming;
  // Cars, bikes and characters are fully shuffled, so they have no sets to announce.
  if (data.room.status !== 'live' || queue.length === 0 || isCards(data.room.kind)) return null;

  const set = (p: LotPlayer) => setName(p.role, p.bowling);
  const now = set(queue[0]);
  const change = queue.findIndex((p) => set(p) !== now);
  const inSet = change === -1 ? queue.length : change;
  const starting = !live && lastPlayer && set(lastPlayer) !== now;
  return (
    <p className={`upnext ${starting ? 'starting' : ''}`} key={now} role="status">
      {starting ? <b>Up next: {now}</b> : <>
        <span><b>{now}</b>, {live ? (inSet === 1 ? 'last of the set' : `${inSet - 1} more after this`) : `${inSet} to come`}</span>
        {change !== -1 && <span>Then {set(queue[change])}</span>}
      </>}
    </p>
  );
}

export function Reactions({ data, reactions, onReact }: { data: RoomData; reactions: Reaction[]; onReact: (emoji: string) => void }) {
  const last = useRef(0);
  const react = (emoji: string) => {
    if (Date.now() - last.current < 600) return;
    last.current = Date.now();
    onReact(emoji);
  };
  return (
    <>
      <div className="reactions" role="group" aria-label="React">
        {REACTIONS.map((emoji) => <button key={emoji} onClick={() => react(emoji)}>{emoji}</button>)}
      </div>
      <div className="floaters" aria-live="polite">
        {reactions.map((r) => (
          <span key={r.key} style={{ '--x': `${r.x}%` } as CSSProperties}>
            <i>{r.emoji}</i>
            <small>{data.members.find((m) => m.user_id === r.userId)?.display_name}</small>
          </span>
        ))}
      </div>
    </>
  );
}
