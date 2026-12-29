import { useCallback, useEffect, useRef, useState } from 'react';
import { REACTIONS } from './auction';
import { replyOrder } from './replyOrder';
import { supabase } from './supabase';
import type { Bid, LotPlayer, Member, Room, RoomData } from './types';

export type Reaction = { key: string; userId: string; emoji: string; x: number };

const POLL_MS = 2000; // the clock is only 7 seconds, so a dropped realtime message must not linger

/** Keeps one room in sync (realtime, with polling as a fallback) and drives the auction: closes expired lots and calls the next one. */
export function useRoom(roomId: string, userId: string, onError: (message: string) => void, onGone: () => void) {
  const [data, setData] = useState<RoomData | null>(null);
  const [online, setOnline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const clockOffset = useRef(0);
  const replies = useRef(replyOrder());
  const lastClose = useRef(0);
  const lastNext = useRef(0);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const room = useRef<ReturnType<NonNullable<typeof supabase>['channel']>>();

  const refresh = useCallback(async () => {
    if (!supabase || !roomId) return;
    const isNewer = replies.current.begin();
    const [room, members, players, bids] = await Promise.all([
      supabase.from('auction_rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('room_members').select('*').eq('room_id', roomId).order('joined_at'),
      supabase.from('auction_players').select('*').eq('room_id', roomId).order('player_order'),
      supabase.from('auction_bids').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(150),
    ]);
    const failed = room.error || members.error || players.error || bids.error;
    if (failed) throw new Error(failed.message);
    if (!isNewer()) return;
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
    replies.current.reset();
    if (!supabase || !roomId || !userId) return;
    const client = supabase;
    const sync = () => { refresh().catch(() => {}); };
    refresh().catch((e: Error) => onError(e.message));

    const sent = Date.now();
    client.rpc('server_now').then(({ data: serverTime }) => {
      if (serverTime) clockOffset.current = new Date(serverTime as string).getTime() - (sent + Date.now()) / 2;
    });

    const channel = client.channel(`auction-${roomId}`, { config: { broadcast: { self: true } } });
    room.current = channel;
    channel.on('broadcast', { event: 'react' }, ({ payload }) => {
      if (!REACTIONS.includes(payload?.emoji)) return;
      const reaction = { key: crypto.randomUUID(), userId: String(payload.userId), emoji: payload.emoji as string, x: 8 + Math.random() * 84 };
      setReactions((list) => [...list.slice(-19), reaction]);
      window.setTimeout(() => setReactions((list) => list.filter((r) => r.key !== reaction.key)), 2500);
    });
    channel.on('broadcast', { event: 'closed' }, sync);
    for (const table of ['auction_rooms', 'room_members', 'auction_players', 'auction_bids']) {
      const column = table === 'auction_rooms' ? 'id' : 'room_id';
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${column}=eq.${roomId}` }, sync);
    }
    channel.subscribe((status) => {
      setOnline(status === 'SUBSCRIBED');
      if (status === 'SUBSCRIBED') sync();
    });
    // Do not stack up requests on a slow network. One stuck for 10 seconds no longer holds up the next.
    let waitingSince = 0;
    const poll = window.setInterval(() => {
      if (Date.now() - waitingSince < 10000) return;
      waitingSince = Date.now();
      refresh().catch(() => {}).finally(() => { waitingSince = 0; });
    }, POLL_MS);
    return () => {
      window.clearInterval(poll);
      client.removeChannel(channel);
      room.current = undefined;
      setReactions([]);
      setOnline(false);
    };
  }, [roomId, userId, refresh, onError]);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, []);

  const deadline = data?.room.bid_deadline ? new Date(data.room.bid_deadline).getTime() : null;
// While paused, both countdowns stand still at the moment of the pause.
  const paused = data?.room.paused_at ? new Date(data.room.paused_at).getTime() : null;
  const msLeft = deadline === null ? null : Math.max(0, deadline - (paused ?? now + clockOffset.current));

  // The host settles an expired lot immediately; everyone else steps in if the host is away.
  useEffect(() => {
    if (!supabase || !data || msLeft !== 0 || data.room.status !== 'live' || data.room.paused_at) return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - deadline! < 3000) return;
    if (now - lastClose.current < 2000) return;
    lastClose.current = now;
    // A failure here means someone else closed it first; the refresh shows the result.
    supabase.rpc('close_auction_lot', { p_room_id: data.room.id, p_force_unsold: false })
      .then(() => refresh().catch(() => {}));
  }, [now, msLeft, deadline, data, userId, refresh]);

  const nextAt = data?.room.next_lot_at ? new Date(data.room.next_lot_at).getTime() : null;
  const msToNext = nextAt === null ? null : Math.max(0, nextAt - (paused ?? now + clockOffset.current));

  // Once the result has been on screen, the host calls the next player; others cover an absent host.
  useEffect(() => {
    if (!supabase || !data || data.room.status !== 'live' || data.room.current_player_id || data.room.paused_at || msToNext !== 0) return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - nextAt! < 2000) return;
    if (now - lastNext.current < 2000) return;
    lastNext.current = now;
    supabase.rpc('next_auction_lot', { p_room_id: data.room.id }).then(() => refresh().catch(() => {}));
  }, [now, msToNext, nextAt, data, userId, refresh]);

  const react = useCallback((emoji: string) => {
    void room.current?.send({ type: 'broadcast', event: 'react', payload: { emoji, userId } });
  }, [userId]);

  /** Tells everyone at once that the room is gone; the poll covers anyone who misses it. */
  const announceClose = useCallback(async () => {
    await room.current?.send({ type: 'broadcast', event: 'closed', payload: {} });
  }, []);

  return { announceClose, data, online, msLeft, msToNext, refresh, reactions, react };
}
