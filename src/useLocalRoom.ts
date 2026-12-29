import { useEffect, useState } from 'react';
import { BID_SECONDS } from './auction';
import { reopen, tick } from './local';
import type { RoomData } from './types';

const KEY = 'auction-local-game';

function load(): RoomData | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? reopen(JSON.parse(saved) as RoomData, Date.now()) : null;
  } catch { return null; }
}

/** The auction kept on this phone: saved after every change and driven by its own clock. */
export function useLocalRoom(open: boolean, onError: (message: string) => void) {
  const [data, setData] = useState(load);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!data) return;
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch { onError('This phone could not save the auction. Keep the page open.'); }
  }, [data, onError]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      setData((game) => game && tick(game, Date.now()));
    }, 250);
    return () => window.clearInterval(timer);
  }, [open]);

  const change = (rule: (game: RoomData, now: number) => RoomData) => {
    if (!data) return;
    const time = Date.now();
    try { setData(rule(data, time)); setNow(time); }
    catch (e) { onError(e instanceof Error ? e.message : 'That did not work. Try again.'); }
  };

  const create = (game: RoomData) => setData(game);
  const resume = () => setData((game) => game && reopen(game, Date.now()));

  const close = () => {
    localStorage.removeItem(KEY);
    setData(null);
  };

  const { bid_deadline = null, next_lot_at = null, paused_at = null } = data?.room ?? {};
  const left = (until: string | null) => until === null ? null
    : Math.max(0, Date.parse(until) - (paused_at ? Date.parse(paused_at) : now));
  // `now` can trail a fresh bid by a quarter second, so never show more than a full clock.
  const msLeft = left(bid_deadline);

  return { data, msLeft: msLeft === null ? null : Math.min(msLeft, BID_SECONDS * 1000), msToNext: left(next_lot_at), change, create, resume, close };
}
