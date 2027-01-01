import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

export type OpenRoom = { code: string; name: string; host: string; managers: number; status: 'lobby' | 'live'; mine: boolean; max?: number; kind?: 'cricket' | 'car' | 'bike' | 'marvel' };

/** Auctions their hosts chose to show, newest first. Choosing one fills in the join form. */
export function OpenRooms({ onPick }: { onPick: (code: string) => void }) {
  const [rooms, setRooms] = useState<OpenRoom[]>([]);

  useEffect(() => {
    if (!supabase) return;
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      supabase!.rpc('list_open_rooms').then(({ data }) => { if (!gone && data) setRooms(data as OpenRoom[]); });
    };
    load();
    const timer = window.setInterval(load, 10000);
    return () => { gone = true; window.clearInterval(timer); };
  }, []);

  if (rooms.length === 0) return null;
  return (
    <section className="sheet open-rooms">
      <h2>Open auctions</h2>
      <ul>
        {rooms.map((r) => (
          <li key={r.code}>
            <span>
              <b>{r.kind === 'car' ? '🚗 ' : r.kind === 'bike' ? '🏍️ ' : r.kind === 'marvel' ? '🦸 ' : '🏏 '}{r.name}</b>
              <small>{r.mine ? 'Created by you' : `Created by ${r.host}`}. {r.managers} of {r.max ?? 15} managers, {r.status === 'live' ? 'auction running' : 'not started'}.</small>
            </span>
            <button type="button" className="primary" disabled={!r.mine && r.managers >= (r.max ?? 15)} onClick={() => onPick(r.code)}>
              {r.mine ? 'Return' : 'Join'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
