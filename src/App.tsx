import { useCallback, useEffect, useState } from 'react';
import { drawPool, keptBy, withReserves } from './auction';
import { asEntry, drawVehicles, isCards, noun, type PoolEntry } from './vehicles';
import { Logo, OwnerBadge, OwnerContext } from './components/Brand';
import { useOwnerId } from './useOwnerId';
import { SiteFooter } from './components/Footer';
import { Home, type Entry } from './components/Home';
import { Splash } from './components/Intro';
import { Room } from './components/Room';
import { addManager, answerTrade, bid, offerTrade, changeTeam, closeLot, endAuction, LOCAL_ID, newLocalGame, pickNext, removeManager, setPaused, setRetained, setTeamName, start } from './local';
import { supabase } from './supabase';
import { useAuth } from './useAuth';
import { useConnection } from './useConnection';
import { useLocalRoom } from './useLocalRoom';
import { useRoom } from './useRoom';
import { MAX_MANAGERS } from './settings';

/** The room code from an invite link such as /?room=K7P2. */
const invited = () => (new URLSearchParams(window.location.search).get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);

export default function App() {
  const { userId, name, ready, signIn, signOut } = useAuth();
  // Following an invite goes to the join form, even if this device was last in another room.
  const [roomId, setRoomId] = useState(() => (invited() ? '' : localStorage.getItem('auction-room-id') ?? ''));
  const [lastCode, setLastCode] = useState(invited);
  useEffect(() => {
    if (!invited()) return;
    localStorage.removeItem('auction-room-id');
    window.history.replaceState(null, '', window.location.pathname);
  }, []);
  // The logo screen, once each time the site is opened.
  const [splash, setSplash] = useState(() => !sessionStorage.getItem('auction-splash'));
  useEffect(() => {
    if (!splash) return;
    const timer = window.setTimeout(() => {
      sessionStorage.setItem('auction-splash', '1');
      setSplash(false);
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [splash]);
  const owner = useOwnerId(userId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const forgetRoom = useCallback(() => {
    localStorage.removeItem('auction-room-id');
    setRoomId('');
  }, []);
  const roomGone = useCallback(() => {
    forgetRoom();
    setNotice('You are no longer in that room. The host closed it or removed you.');
  }, [forgetRoom]);
  const connected = useConnection();
  const local = roomId === LOCAL_ID;
  const { announceClose, data, online, msLeft, msToNext, refresh, reactions, react } = useRoom(local ? '' : roomId, userId, setNotice, roomGone);
  const phone = useLocalRoom(local, setNotice);
  const openLocal = () => {
    localStorage.setItem('auction-room-id', LOCAL_ID);
    setRoomId(LOCAL_ID);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setNotice('');
    try { await task(); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'That did not work. Try again.'); }
    finally { setBusy(false); }
  };

  const call = async <T,>(name: string, args: Record<string, unknown>) => {
    const { data: result, error } = await supabase!.rpc(name, args);
    if (error) throw new Error(error.message);
    return result as T;
  };

  const act = (name: string, args: Record<string, unknown> = {}) => run(async () => {
    try { await call(name, { p_room_id: roomId, ...args }); }
    finally { await refresh(); }
  });

  /** The draw for a new room, remembering it so the next game brings different names. */
  const pool = ({ kind, poolSize, retain }: Entry): PoolEntry[] => {
    const key = isCards(kind) ? `auction-last-${noun(kind)}s` : 'auction-last-players';
    const last = JSON.parse(localStorage.getItem(key) ?? '[]');
    const drawn = kind === 'cricket' ? drawPool(poolSize, new Set<number>(last)) : drawVehicles(kind, poolSize, new Set<string>(last));
    localStorage.setItem(key, JSON.stringify(drawn.map((p) => p.id)));
    if (kind !== 'cricket') return (drawn as ReturnType<typeof drawVehicles>).map(asEntry);
    return retain ? withReserves(drawn as ReturnType<typeof drawPool>) : (drawn as ReturnType<typeof drawPool>);
  };

  const enter = (entry: Entry) => run(async () => {
    localStorage.setItem('auction-display-name', entry.name);
    localStorage.setItem('auction-team', entry.team);
    if (!connected) {
      if (entry.mode !== 'create') throw new Error('Joining with a code needs internet.');
      phone.create(newLocalGame(entry.roomName, entry.name, entry.team, pool(entry), entry.retain ? entry.poolSize : null, entry.kind,
        { purse: entry.purse, maxManagers: entry.maxManagers, squadLimit: entry.squadLimit }));
      openLocal();
      return;
    }
    let code = entry.code;
    if (entry.mode === 'create') {
      const players = pool(entry).map((player) => {
        const { form, how, ...p } = player as Extract<PoolEntry, { how: string }>;
        return { ...p, id: String(p.id), retainedBy: entry.retain ? keptBy(player as Extract<PoolEntry, { how: string }>) : null };
      });
      const created = await call<{ invite_code: string; room_id: string }>('create_auction_room', {
        p_name: entry.roomName, p_display_name: entry.name, p_players: players, p_purse: entry.purse, p_squad_limit: entry.squadLimit, p_overseas_limit: 8,
      });
      // The room is set up in several calls. If one fails, remove it rather than leave it half made.
      try {
        if (entry.kind !== 'cricket') await call('set_room_kind', { p_room_id: created.room_id, p_kind: entry.kind });
        if (entry.maxManagers !== MAX_MANAGERS) await call('set_room_limit', { p_room_id: created.room_id, p_max: entry.maxManagers });
        if (entry.listed) await call('set_room_listed', { p_room_id: created.room_id, p_listed: true });
        if (entry.retain) await call('set_room_retention', { p_room_id: created.room_id, p_pool_size: entry.poolSize });
      } catch (e) {
        await call('close_auction_room', { p_room_id: created.room_id }).catch(() => {});
        throw e;
      }
      code = created.invite_code;
    }
    if (entry.mode === 'watch') {
      const watched = await call<{ room_id: string }>('watch_auction_room', { p_code: code, p_display_name: entry.name });
      localStorage.setItem('auction-room-id', watched.room_id);
      setRoomId(watched.room_id);
      return;
    }
    const joined = await call<{ room_id: string }>('join_auction_room', {
      p_code: code, p_display_name: entry.name, p_franchise_code: entry.team,
    });
    localStorage.setItem('auction-room-id', joined.room_id);
    setRoomId(joined.room_id);
    if (entry.mode === 'join') {
      // Rejoining keeps the team chosen the first time, so say so if another was picked.
      const mine = await supabase!.from('room_members').select('franchise_code').eq('room_id', joined.room_id).eq('user_id', userId).maybeSingle();
      if (mine.data?.franchise_code && mine.data.franchise_code !== entry.team) setNotice('You are already in this room, so you keep the team you joined with.');
    }
  });

  const exit = () => {
    if (!local) setLastCode(data?.room.invite_code ?? '');
    forgetRoom();
  };

  const closeRoom = () => run(async () => {
    await call('close_auction_room', { p_room_id: roomId });
    await announceClose();
    forgetRoom();
    setNotice('Room closed.');
  });

  const copy = async () => {
    const code = data!.room.invite_code;
    try {
      await navigator.clipboard.writeText(code);
      setNotice('Invite code copied.');
    } catch {
      setNotice(`Copy this code: ${code}`); // clipboard needs https or localhost
    }
  };

  return (
    <OwnerContext.Provider value={owner}>
    <div className="shell">
      {splash && <Splash />}
      <header className="masthead">
        <span className="brand"><Logo />Auction Arena</span>
        <span className="account">
          <OwnerBadge userId={userId} />
          {local || (!connected && !data)
            ? <span className="sync" role="status">{connected ? 'On this phone' : 'No internet: this phone only'}</span>
            : data && <span className={`sync ${online ? 'on' : ''}`} role="status">{online ? 'Live' : 'Reconnecting'}</span>}
          {userId && connected && !local && <button className="quiet" onClick={() => { forgetRoom(); localStorage.removeItem('auction-display-name'); signOut(); }}>Sign out</button>}
        </span>
      </header>

      <main>
        {local && phone.data ? (
          <Room local={{ onAddManager: (name, team) => phone.change((game) => addManager(game, name, team)) }}
            data={phone.data} userId={phone.data.room.host_user_id} msLeft={phone.msLeft} msToNext={phone.msToNext} busy={false}
            onClose={() => { phone.close(); forgetRoom(); }} onCopy={() => {}} onExit={exit} reactions={[]} onReact={() => {}}
            onPause={(paused) => phone.change((game, now) => setPaused(game, paused, now))}
            onStart={() => phone.change(start)}
            onLock={() => {}}
            onName={(memberId, name) => phone.change((game) => setTeamName(game, memberId, name))}
            onEnd={() => phone.change(endAuction)}
            onPickNext={(playerId) => phone.change((game) => pickNext(game, playerId))}
            onKick={(memberId) => phone.change((game, now) => removeManager(game, memberId, now))}
            onRetain={(memberId, ids) => phone.change((game) => setRetained(game, memberId, ids))}
            onTeam={(memberId, team) => phone.change((game) => changeTeam(game, memberId, team))}
            onBid={(playerId, amount, bidder) => phone.change((game, now) => bid(game, bidder!, playerId, amount, now))}
            onUnsold={() => phone.change((game, now) => closeLot(game, now, true))}
            onOffer={(from, give, get, cash) => phone.change((game) => offerTrade(game, from, give, get, cash))}
            onAnswer={(id, accept) => phone.change((game) => answerTrade(game, id, accept))} />
        ) : !local && roomId && userId && data ? (
          <Room data={data} userId={userId} msLeft={msLeft} msToNext={msToNext} busy={busy} onClose={closeRoom} onCopy={copy} onExit={exit}
            reactions={reactions} onReact={react} onPause={(paused) => act('set_auction_paused', { p_paused: paused })}
            onStart={() => act('start_auction')}
            onLock={(locked) => act('set_room_locked', { p_locked: locked })}
            onName={(_, name) => act('set_team_name', { p_name: name })}
            onEnd={() => act('end_auction')}
            onPickNext={(playerId) => act('pick_next_player', { p_player_id: playerId })}
            onKick={(memberId) => act('kick_manager', { p_user_id: memberId })}
            onRetain={(_, ids) => act('set_my_retentions', { p_ids: ids })}
            onTeam={(_, team) => { localStorage.setItem('auction-team', team); void act('change_my_team', { p_franchise_code: team }); }}
            onBid={(playerId, amount) => act('place_auction_bid', { p_player_id: playerId, p_expected_cr: amount })}
            onUnsold={() => act('close_auction_lot', { p_force_unsold: true })}
            onOffer={(_, give, get, cash) => act('offer_trade', { p_give: give, p_get: get, p_cash: cash })}
            onAnswer={(id, accept) => act('answer_trade', { p_trade_id: id, p_accept: accept })} />
        ) : connected && !supabase ? (
          <p className="blank">The auction is not connected. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local (or your host’s settings), then restart.</p>
        ) : connected && !ready ? (
          <p className="blank">Opening the auction room…</p>
        ) : connected && roomId && userId && !local ? (
          <div className="blank"><p>Loading your room…</p><button className="quiet" onClick={forgetRoom}>Back to home</button></div>
        ) : (
          <Home signedIn={!!userId} offline={!connected} accountName={name} busy={busy} lastCode={lastCode}
            onSignIn={signIn} onSubmit={enter}
            onResume={phone.data && phone.data.room.status !== 'completed' ? () => { phone.resume(); openLocal(); } : undefined} />
        )}
      </main>

      {notice && <div className="notice" role="alert">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
      {/* The big footer would crowd a running auction, so a room keeps only the small print. */}
      {roomId ? <footer>A fan-made game, not affiliated with the IPL, BCCI, any franchise or Marvel. Player data from <a href="https://iplt20players.com/data">iplt20players.com</a> (CC BY 4.0) and <a href="https://cricsheet.org">Cricsheet</a>.</footer> : <SiteFooter />}
    </div>
    </OwnerContext.Provider>
  );
}
