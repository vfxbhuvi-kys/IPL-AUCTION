import { useEffect, useState, type FormEvent } from 'react';
import { allPlayers } from '../auction';
import { supabase } from '../supabase';
import { heroes } from '../heroes';
import { isCards, noun, teamsFor, vehicles, type Kind } from '../vehicles';
import type { Credentials } from '../useAuth';
import { defaultPurse, MARVEL_SQUAD, MAX_MANAGERS, MIN_PURSE, roomSettings, maxManagersFor, TOP_PURSE } from '../settings';
import { OpenRooms } from './OpenRooms';
import { Paddle, teamStyle } from './Paddle';
import { Welcome } from './Intro';
import { Fan, Tour } from './Showcase';

export type Entry = { mode: 'create' | 'join' | 'watch'; kind: Kind; name: string; team: string; roomName: string; code: string; poolSize: number; retain: boolean; listed: boolean; purse: number; maxManagers: number; squadLimit: number };

type Props = {
  signedIn: boolean; offline: boolean; onResume?: () => void; accountName: string; busy: boolean; lastCode: string;
  onSignIn: (credentials: Credentials) => Promise<string>; onSubmit: (entry: Entry) => void;
};

export function Home({ signedIn, offline, onResume, accountName, busy, lastCode, onSignIn, onSubmit }: Props) {
  const [mode, setMode] = useState<'create' | 'join'>(lastCode ? 'join' : 'create');
  const [name, setName] = useState(() => localStorage.getItem('auction-display-name') || accountName);
  const [team, setTeam] = useState(() => localStorage.getItem('auction-team') ?? 'CSK');
  const [roomName, setRoomName] = useState('Saturday night auction');
  const [code, setCode] = useState(lastCode);
  const [sizeChoice, setPoolSize] = useState(50);
  const [picked, setKind] = useState<Kind>('cricket');
  const [joinKind, setJoinKind] = useState<Kind>('cricket');
  const [retain, setRetain] = useState(true);
  const [listed, setListed] = useState(true);
  const [typed, setAmount] = useState<string | null>(null); // null until the host types a figure
  const [squad, setSquad] = useState(MARVEL_SQUAD);
  const [managers, setManagers] = useState(MAX_MANAGERS);
  useEffect(() => { setName((current) => current || accountName); }, [accountName]);
  // A joiner sees the teams or garages of the room whose code they typed.
  useEffect(() => {
    setJoinKind('cricket');
    if (mode !== 'join' || code.length < 4 || !supabase || !signedIn) return;
    let gone = false;
    supabase.rpc('room_kind', { p_code: code }).then(({ data }) => { if (!gone && data) setJoinKind(data as Kind); });
    return () => { gone = true; };
  }, [mode, code, signedIn]);
  // Someone new sees the welcome screen first. An invite link goes straight to logging in.
  const [account, setAccount] = useState<Credentials['mode'] | null>(lastCode ? 'login' : null);
  const choose = (next: Kind) => {
    setMode('create');
    setKind(next);
    setPoolSize(50);
    document.querySelector('.entry')?.scrollIntoView({ behavior: 'smooth' });
  };
  const kind = mode === 'join' ? joinKind : picked;
  const cards = isCards(kind);
  const count = kind === 'marvel' ? heroes.length : cards ? vehicles.filter((v) => v.kind === kind).length : allPlayers.length;
  const many = cards ? `${noun(kind)[0].toUpperCase()}${noun(kind).slice(1)}s` : 'Players';
  const poolSize = sizeChoice === 0 ? count : sizeChoice;
  const teams = teamsFor(kind);
  const chosen = teams.find((f) => f.short === team) ?? teams[0];
  const amount = typed ?? String(defaultPurse(kind));
  const { purse, maxManagers, squadLimit } = roomSettings(kind, amount, managers, squad);
  const ready = (offline ? mode === 'create' : signedIn) && !busy && name.trim() && (mode === 'create' || code.length >= 4);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) onSubmit({ mode, kind, name: name.trim(), team: chosen.short, roomName, code, poolSize, retain: retain && !cards, listed, purse, maxManagers, squadLimit });
  };

  return (
    !signedIn && !offline && !account ? <Welcome onStart={() => setAccount('register')} onLogin={() => setAccount('login')} /> : (
    <div className="home">
      <section className="pitch">
        <h1>Raise your paddle</h1>
        <p>A private cricket, car, bike or Marvel auction for up to {maxManagersFor(kind)} friends, each on their own phone or laptop. {count} {kind === 'marvel' ? 'Marvel characters' : cards ? `${noun(kind)}s with photos` : 'real IPL players'}, ₹{mode === 'create' ? purse : defaultPurse(kind)} Cr a purse, 7 seconds to answer every bid.</p>
        <Fan onPick={choose} />
      </section>

      <div className="entry">
        {onResume && <button type="button" className="control" onClick={onResume}>Resume the auction saved on this phone</button>}
        {signedIn && !offline && <OpenRooms onPick={(picked) => {
          setMode('join');
          setCode(picked);
          document.querySelector('form.sheet')?.scrollIntoView({ behavior: 'smooth' });
        }} />}
        {!signedIn && !offline ? <Account onSignIn={onSignIn} start={account ?? 'login'} /> : (
        <form className="sheet" onSubmit={submit}>
          <div className="switch" role="group" aria-label="Start or join">
            <button type="button" aria-pressed={mode === 'create'} onClick={() => setMode('create')}>Start a room</button>
            <button type="button" aria-pressed={mode === 'join'} onClick={() => setMode('join')}>Join with a code</button>
          </div>

          {offline && <p className="hint" role="status">{mode === 'create'
            ? 'No internet. Start the room, add your friends and share this phone to bid.'
            : 'Joining with a code needs internet. To play now, start a room.'}</p>}

          <label>Your name
            <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
          </label>
          {mode === 'create' ? (
            <>
              <div className="switch four" role="group" aria-label="What to auction">
                {([['cricket', '🏏 Cricket'], ['car', '🚗 Cars'], ['bike', '🏍️ Bikes'], ['marvel', '🦸 Marvel']] as const).map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={picked === value} onClick={() => { setKind(value); setPoolSize(50); }}>{label}</button>
                ))}
              </div>
              <label>Room name
                <input value={roomName} maxLength={40} onChange={(e) => setRoomName(e.target.value)} />
              </label>
              <label>{many} in the auction
                <select value={sizeChoice} onChange={(e) => setPoolSize(Number(e.target.value))}>
                  {cards && <option value={25}>25 {noun(kind)}s (short game)</option>}
                  <option value={50}>50 {noun(kind)}s (quick game)</option>
                  {count > 100 && <option value={100}>100 {noun(kind)}s</option>}
                  <option value={0}>All {count} {noun(kind)}s (long game)</option>
                </select>
              </label>
              <p className="hint">{many} and their order are shuffled for every game.</p>
              {cards && <>
                <label>Amount for each manager (₹ Cr)
                  <input type="number" inputMode="decimal" min={MIN_PURSE} max={TOP_PURSE} step="any" value={amount}
                    onChange={(e) => setAmount(e.target.value)} onBlur={() => setAmount(String(purse))} />
                </label>
                <label>Number of managers
                  <select value={maxManagers} onChange={(e) => setManagers(Number(e.target.value))}>
                    {Array.from({ length: maxManagersFor(kind) - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} managers</option>)}
                  </select>
                </label>
                {kind === 'marvel' && <label>Characters per team
                  <select value={squad} onChange={(e) => setSquad(Number(e.target.value))}>
                    {[5, MARVEL_SQUAD, 10, 15, 20, 25].map((n) => <option key={n} value={n}>{n} characters</option>)}
                  </select>
                </label>}
              </>}
              <label className="check">
                <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
                <span>Show this auction on the home page<small>Anyone with an account can see it, with your name, and join. Untick to keep it to your invite code.</small></span>
              </label>
              {!cards && <label className="check">
                <input type="checkbox" checked={retain} onChange={(e) => setRetain(e.target.checked)} />
                <span>Let managers retain players<small>Before the start, each manager can keep up to 8 of their real team’s players, or none. Salaries come out of the ₹130 Cr.</small></span>
              </label>}
            </>
          ) : (
            <label>Invite code
              <input className="code" value={code} maxLength={12} autoCapitalize="characters" spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </label>
          )}

          <fieldset>
            <legend>{kind === 'marvel' ? 'Your paddle colour' : `Your ${cards ? 'garage' : 'paddle'}`}: <b>{chosen.name}</b></legend>
            <div className="rack">
              {teams.map((f) => (
                <label key={f.short} className="rack-slot" style={teamStyle(f)} title={f.name}>
                  <input type="radio" name="team" value={f.short} checked={chosen.short === f.short} onChange={() => setTeam(f.short)} aria-label={f.name} />
                  <Paddle team={f} />
                </label>
              ))}
            </div>
          </fieldset>

          <button className="primary" disabled={!ready}>
            {busy ? 'One moment' : mode === 'create' ? 'Start the room' : 'Join the room'}
          </button>
          {mode === 'join' && <button type="button" className="secondary" disabled={!ready}
            onClick={() => onSubmit({ mode: 'watch', kind, name: name.trim(), team: chosen.short, roomName, code, poolSize, retain: false, listed, purse, maxManagers, squadLimit })}>
            Just watch
          </button>}
        </form>
        )}
      </div>
      <Tour onPick={choose} />
    </div>
    )
  );
}

function Account({ onSignIn, start }: { onSignIn: Props['onSignIn']; start: Credentials['mode'] }) {
  const [mode, setMode] = useState<Credentials['mode']>(start);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const registering = mode === 'register';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setError(await onSignIn({ mode, username, password }));
    setBusy(false);
  };
  const choose = (next: Credentials['mode']) => { setMode(next); setError(''); };

  return (
    <form className="sheet signin" onSubmit={submit}>
      <div className="switch" role="group" aria-label="Log in or register">
        <button type="button" aria-pressed={!registering} onClick={() => choose('login')}>Log in</button>
        <button type="button" aria-pressed={registering} onClick={() => choose('register')}>Register</button>
      </div>
      <label>Username
        <input required value={username} minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" title="Letters, numbers and underscores"
          autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>Password
        <input type="password" required value={password} minLength={registering ? 8 : undefined} maxLength={72}
          autoComplete={registering ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {registering && <p className="hint">At least 8 characters. There is no email reset, so keep it somewhere safe.</p>}
      {error && <p className="error" role="alert" key={error}>{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'One moment' : registering ? 'Create account' : 'Log in'}</button>
    </form>
  );
}
