import { useCallback, useEffect, useState } from 'react';
import { allPlayers, auctionOrder } from './auction';
import { Home, type Entry } from './components/Home';
import { Room } from './components/Room';
import { supabase } from './supabase';
import { useAuth } from './useAuth';
import { useRoom } from './useRoom';

export default function App() {
  const { userId, name, ready, signIn, signOut } = useAuth();
  const [roomId, setRoomId] = useState(() => localStorage.getItem('auction-room-id') ?? '');
  const [lastCode, setLastCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const forgetRoom = useCallback(() => {
    localStorage.removeItem('auction-room-id');
    setRoomId('');
  }, []);
  const { data, online, msLeft, msToNext, refresh } = useRoom(roomId, userId, setNotice, forgetRoom);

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

  const enter = (entry: Entry) => run(async () => {
    localStorage.setItem('auction-display-name', entry.name);
    localStorage.setItem('auction-team', entry.team);
    let code = entry.code;
    if (entry.mode === 'create') {
      const created = await call<{ invite_code: string }>('create_auction_room', {
        p_name: entry.roomName, p_display_name: entry.name, p_players: auctionOrder(allPlayers.slice(0, entry.poolSize)).map(({ form, how, ...p }) => ({ ...p, id: String(p.id) })), p_purse: 130, p_squad_limit: 25, p_overseas_limit: 8,
      });
      code = created.invite_code;
    }
    const joined = await call<{ room_id: string }>('join_auction_room', {
      p_code: code, p_display_name: entry.name, p_franchise_code: entry.team,
    });
    localStorage.setItem('auction-room-id', joined.room_id);
    setRoomId(joined.room_id);
  });

  const exit = () => {
    setLastCode(data?.room.invite_code ?? '');
    forgetRoom();
  };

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
    <div className="shell">
      <header className="masthead">
        <span className="brand">Auction Arena</span>
        <span className="account">
          {data && <span className={`sync ${online ? 'on' : ''}`} role="status">{online ? 'Live' : 'Reconnecting'}</span>}
          {userId && <button className="quiet" onClick={() => { forgetRoom(); localStorage.removeItem('auction-display-name'); signOut(); }}>Sign out</button>}
        </span>
      </header>

      <main>
        {!supabase ? (
          <p className="blank">The auction is not connected. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local (or your host’s settings), then restart.</p>
        ) : !ready ? (
          <p className="blank">Opening the auction room…</p>
        ) : roomId && userId ? (
          data ? (
            <Room data={data} userId={userId} msLeft={msLeft} msToNext={msToNext} busy={busy} onCopy={copy} onExit={exit}
              onStart={() => act('start_auction')}
              onBid={(playerId, amount) => act('place_auction_bid', { p_player_id: playerId, p_expected_cr: amount })}
              onUnsold={() => act('close_auction_lot', { p_force_unsold: true })} />
          ) : (
            <div className="blank"><p>Loading your room…</p><button className="quiet" onClick={forgetRoom}>Back to home</button></div>
          )
        ) : (
          <Home signedIn={!!userId} accountName={name} busy={busy} lastCode={lastCode}
            onSignIn={signIn} onSubmit={enter} />
        )}
      </main>

      {notice && <div className="notice" role="alert">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
      <footer>A fan-made game, not affiliated with the IPL, BCCI or any franchise. Player data from <a href="https://iplt20players.com/data">iplt20players.com</a> (CC BY 4.0) and <a href="https://cricsheet.org">Cricsheet</a>.</footer>
    </div>
  );
}
