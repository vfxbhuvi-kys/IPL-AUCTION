import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import type { Bid, LotPlayer, Member, Room, RoomData } from './types';

const POLL_MS = 2000; // the clock is only 7 seconds, so a dropped realtime message must not linger

/** Keeps one room in sync (realtime, with polling as a fallback) and drives the auction: closes expired lots and calls the next one. */
export function useRoom(roomId: string, userId: string, onError: (message: string) => void, onGone: () => void) {
  const [data, setData] = useState<RoomData | null>(null);
  const [online, setOnline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const clockOffset = useRef(0);
  const request = useRef(0);
  const lastClose = useRef(0);
  const lastNext = useRef(0);

  const refresh = useCallback(async () => {
    if (!supabase || !roomId) return;
    const ticket = ++request.current;
    const [room, members, players, bids] = await Promise.all([
      supabase.from('auction_rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('room_members').select('*').eq('room_id', roomId).order('joined_at'),
      supabase.from('auction_players').select('*').eq('room_id', roomId).order('player_order'),
      supabase.from('auction_bids').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(150),
    ]);
    if (ticket !== request.current) return; // a newer refresh is already on its way
    const failed = room.error || members.error || players.error || bids.error;
    if (failed) throw new Error(failed.message);
    if (!room.data) { onGone(); return; }
    setData({
      room: room.data as Room,
      members: members.data as Member[],
      players: players.data as LotPlayer[],
      bids: bids.data as Bid[],
    });
  }, [roomId, onGone]);

  useEffect(() => {
    setData(null);
    if (!supabase || !roomId || !userId) return;
    const client = supabase;
    const sync = () => { refresh().catch(() => {}); };
    refresh().catch((e: Error) => onError(e.message));

    const sent = Date.now();
    client.rpc('server_now').then(({ data: serverTime }) => {
      if (serverTime) clockOffset.current = new Date(serverTime as string).getTime() - (sent + Date.now()) / 2;
    });

    const channel = client.channel(`auction-${roomId}`);
    for (const table of ['auction_rooms', 'room_members', 'auction_players', 'auction_bids']) {
      const column = table === 'auction_rooms' ? 'id' : 'room_id';
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${column}=eq.${roomId}` }, sync);
    }
    channel.subscribe((status) => {
      setOnline(status === 'SUBSCRIBED');
      if (status === 'SUBSCRIBED') sync();
    });
    const poll = window.setInterval(sync, POLL_MS);
    return () => {
      window.clearInterval(poll);
      client.removeChannel(channel);
      setOnline(false);
    };
  }, [roomId, userId, refresh, onError]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, []);

  const deadline = data?.room.bid_deadline ? new Date(data.room.bid_deadline).getTime() : null;
  const msLeft = deadline === null ? null : Math.max(0, deadline - (now + clockOffset.current));

  // The host settles an expired lot immediately; everyone else steps in if the host is away.
  useEffect(() => {
    if (!supabase || !data || msLeft !== 0 || data.room.status !== 'live') return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - deadline! < 3000) return;
    if (now - lastClose.current < 2000) return;
    lastClose.current = now;
    // A failure here means someone else closed it first; the refresh shows the result.
    supabase.rpc('close_auction_lot', { p_room_id: data.room.id, p_force_unsold: false })
      .then(() => refresh().catch(() => {}));
  }, [now, msLeft, deadline, data, userId, refresh]);

  const nextAt = data?.room.next_lot_at ? new Date(data.room.next_lot_at).getTime() : null;
  const msToNext = nextAt === null ? null : Math.max(0, nextAt - (now + clockOffset.current));

  // Once the result has been on screen, the host calls the next player; others cover an absent host.
  useEffect(() => {
    if (!supabase || !data || data.room.status !== 'live' || data.room.current_player_id || msToNext !== 0) return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - nextAt! < 2000) return;
    if (now - lastNext.current < 2000) return;
    lastNext.current = now;
    supabase.rpc('next_auction_lot', { p_room_id: data.room.id }).then(() => refresh().catch(() => {}));
  }, [now, msToNext, nextAt, data, userId, refresh]);

  return { data, online, msLeft, msToNext, refresh };
}
