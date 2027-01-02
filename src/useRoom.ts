import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REACTIONS } from './auction';
import { coalesce } from './coalesce';
import { needsPlayers, type Seen } from './sync';
import { supabase } from './supabase';
import type { Bid, LotPlayer, Member, Room, RoomData, Trade } from './types';

export type Reaction = { key: string; userId: string; emoji: string; x: number };

// Realtime carries the changes; polling is the safety net, and faster only while realtime is down.
const POLL_LIVE_MS = 5000;
const POLL_OFFLINE_MS = 2000;

/** Keeps one room in sync (realtime, with polling as a fallback) and drives the auction: closes expired lots and calls the next one. */
export function useRoom(roomId: string, userId: string, onError: (message: string) => void, onGone: () => void) {
  const [data, setData] = useState<RoomData | null>(null);
  const [online, setOnline] = useState(false);
  const [now, setNow] = useState(Date.now());
  const clockOffset = useRef(0);
  const wanted = useRef(roomId);
  wanted.current = roomId;
  // The player list is large and only changes when a lot opens or closes, so it is kept between downloads.
  const squad = useRef<{ seen: Seen | null; players: LotPlayer[]; trades: Trade[] }>({ seen: null, players: [], trades: [] });
  const lastClose = useRef(0);
  const lastNext = useRef(0);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const room = useRef<ReturnType<NonNullable<typeof supabase>['channel']>>();

  const refresh = useMemo(() => coalesce(async () => {
    if (!supabase || !roomId) return;
    const [room, members, bids] = await Promise.all([
      supabase.from('auction_rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('room_members').select('*').eq('room_id', roomId).order('joined_at'),
      supabase.from('auction_bids').select('id,player_id,bidder_user_id,amount_cr,round_no').eq('room_id', roomId).order('created_at', { ascending: false }).limit(60),
    ]);
    const failed = room.error || members.error || bids.error;
    if (failed) throw new Error(failed.message);
    if (wanted.current !== roomId) return;
    if (!room.data) { onGone(); return; }
    const { status, current_player_id, next_lot_at, updated_at = '' } = room.data as Room;
    const key = [roomId, status, current_player_id, next_lot_at, members.data!.map((m) => m.user_id).join()].join('|');
    const seen = { key, updatedAt: updated_at, bidId: bids.data![0]?.id ?? '' };
    if (needsPlayers(squad.current.seen, seen)) {
      const players = await supabase.from('auction_players').select('*').eq('room_id', roomId).order('player_order');
      if (players.error) throw new Error(players.error.message);
      if (wanted.current !== roomId) return;
      squad.current.players = players.data as LotPlayer[];
      // Offers only exist once the auction is over. Every offer and answer touches the room row.
      squad.current.trades = status === 'completed'
        ? ((await supabase.from('auction_trades').select('*').eq('room_id', roomId).order('created_at')).data ?? []) as Trade[]
        : [];
    }
    squad.current.seen = seen;
    setData({
      room: room.data as Room,
      members: members.data as Member[],
      players: squad.current.players,
      trades: squad.current.trades,
      bids: bids.data as Bid[],
    });
  }), [roomId, onGone]);

  useEffect(() => {
    setData(null);
    squad.current = { seen: null, players: [], trades: [] };
    if (!supabase || !roomId || !userId) return;
    const client = supabase;
    const sync = () => { refresh().catch(() => {}); };
    refresh().catch((e: Error) => onError(e.message));

    const syncClock = (tries: number) => {
      const sent = Date.now();
      client.rpc('server_now').then(({ data: serverTime }) => {
        if (serverTime) clockOffset.current = new Date(serverTime as string).getTime() - (sent + Date.now()) / 2;
        else if (tries > 1) window.setTimeout(() => syncClock(tries - 1), 2000);
      });
    };
    syncClock(3);

    const channel = client.channel(`auction-${roomId}`, { config: { broadcast: { self: true } } });
    room.current = channel;
    channel.on('broadcast', { event: 'react' }, ({ payload }) => {
      if (!REACTIONS.includes(payload?.emoji)) return;
      const reaction = { key: crypto.randomUUID(), userId: String(payload.userId), emoji: payload.emoji as string, x: 8 + Math.random() * 84 };
      setReactions((list) => [...list.slice(-19), reaction]);
      window.setTimeout(() => setReactions((list) => list.filter((r) => r.key !== reaction.key)), 2500);
    });
    channel.on('broadcast', { event: 'closed' }, sync);
    // Every bid, sale and new lot also updates the room row, so players and bids need no subscription.
    for (const table of ['auction_rooms', 'room_members']) {
      const column = table === 'auction_rooms' ? 'id' : 'room_id';
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${column}=eq.${roomId}` }, sync);
    }
    let live = false;
    channel.subscribe((status) => {
      live = status === 'SUBSCRIBED';
      setOnline(status === 'SUBSCRIBED');
      if (status === 'SUBSCRIBED') sync();
    });
    let lastPoll = Date.now();
    const poll = window.setInterval(() => {
      if (document.hidden || Date.now() - lastPoll < (live ? POLL_LIVE_MS : POLL_OFFLINE_MS)) return;
      lastPoll = Date.now();
      sync();
    }, 1000);
    // A phone coming back from the lock screen catches up at once.
    const wake = () => { if (!document.hidden) sync(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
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

  // Phones other than the host's wait their turn, so ten of them do not all make the same call.
  const turn = data ? data.members.filter((m) => m.user_id !== data.room.host_user_id).findIndex((m) => m.user_id === userId) : 0;
  const patience = 2500 + Math.max(0, turn) * 1200;

  // The host settles an expired lot immediately; everyone else steps in if the host is away.
  useEffect(() => {
    if (!supabase || !data || msLeft !== 0 || data.room.status !== 'live' || data.room.paused_at) return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - deadline! < patience) return;
    if (now - lastClose.current < 2000) return;
    lastClose.current = now;
    // A failure here means someone else closed it first; the refresh shows the result.
    supabase.rpc('close_auction_lot', { p_room_id: data.room.id, p_force_unsold: false })
      .then(() => refresh().catch(() => {}));
  }, [now, msLeft, deadline, data, userId, refresh, patience]);

  const nextAt = data?.room.next_lot_at ? new Date(data.room.next_lot_at).getTime() : null;
  const msToNext = nextAt === null ? null : Math.max(0, nextAt - (paused ?? now + clockOffset.current));

  // Once the result has been on screen, the host calls the next player; others cover an absent host.
  useEffect(() => {
    if (!supabase || !data || data.room.status !== 'live' || data.room.current_player_id || data.room.paused_at || msToNext !== 0) return;
    const isHost = data.room.host_user_id === userId;
    if (!isHost && now + clockOffset.current - nextAt! < patience) return;
    if (now - lastNext.current < 2000) return;
    lastNext.current = now;
    supabase.rpc('next_auction_lot', { p_room_id: data.room.id }).then(() => refresh().catch(() => {}));
  }, [now, msToNext, nextAt, data, userId, refresh, patience]);

  const react = useCallback((emoji: string) => {
    void room.current?.send({ type: 'broadcast', event: 'react', payload: { emoji, userId } });
  }, [userId]);

  /** Tells everyone at once that the room is gone; the poll covers anyone who misses it. */
  const announceClose = useCallback(async () => {
    await room.current?.send({ type: 'broadcast', event: 'closed', payload: {} });
  }, []);

  return { announceClose, data, online, msLeft, msToNext, refresh, reactions, react };
}
