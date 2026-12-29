import { useEffect, useState, type FormEvent } from 'react';
import { allPlayers, franchises } from '../auction';
import type { Credentials } from '../useAuth';
import { DemoAuction } from './Effects';
import { OpenRooms } from './OpenRooms';
import { Paddle, teamStyle } from './Paddle';

export type Entry = { mode: 'create' | 'join'; name: string; team: string; roomName: string; code: string; poolSize: number; retain: boolean; listed: boolean };

type Props = {
  signedIn: boolean; offline: boolean; onResume?: () => void; accountName: string; busy: boolean; lastCode: string;
  onSignIn: (credentials: Credentials) => Promise<string>; onSubmit: (entry: Entry) => void;
};

export function Home({ signedIn, offline, onResume, accountName, busy, lastCode, onSignIn, onSubmit }: Props) {
  const [mode, setMode] = useState<Entry['mode']>(lastCode ? 'join' : 'create');
  const [name, setName] = useState(() => localStorage.getItem('auction-display-name') || accountName);
  const [team, setTeam] = useState(() => localStorage.getItem('auction-team') ?? 'CSK');
  const [roomName, setRoomName] = useState('Saturday night auction');
  const [code, setCode] = useState(lastCode);
  const [poolSize, setPoolSize] = useState(50);
  const [retain, setRetain] = useState(true);
  const [listed, setListed] = useState(true);
  useEffect(() => { setName((current) => current || accountName); }, [accountName]);
  const chosen = franchises.find((f) => f.short === team) ?? franchises[0];
  const ready = (offline ? mode === 'create' : signedIn) && !busy && name.trim() && (mode === 'create' || code.length >= 4);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) onSubmit({ mode, name: name.trim(), team: chosen.short, roomName, code, poolSize, retain, listed });
  };

  return (
    <div className="home">
      <section className="pitch">
        <h1>Raise your paddle. Build your team.</h1>
        <p>A private cricket auction for up to 15 friends, each on their own phone or laptop. {allPlayers.length} real IPL players, ₹130 Cr a purse, 7 seconds to answer every bid.</p>
        <DemoAuction />
      </section>

      <div className="entry">
        {onResume && <button type="button" className="control" onClick={onResume}>Resume the auction saved on this phone</button>}
        {signedIn && !offline && <OpenRooms onPick={(picked) => {
          setMode('join');
          setCode(picked);
          document.querySelector('form.sheet')?.scrollIntoView({ behavior: 'smooth' });
        }} />}
        {!signedIn && !offline ? <Account onSignIn={onSignIn} /> : (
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
              <label>Room name
                <input value={roomName} maxLength={40} onChange={(e) => setRoomName(e.target.value)} />
              </label>
              <label>Players in the auction
                <select value={poolSize} onChange={(e) => setPoolSize(Number(e.target.value))}>
                  <option value={50}>50 players (quick game)</option>
                  <option value={100}>100 players</option>
                  <option value={allPlayers.length}>All {allPlayers.length} players (long game)</option>
                </select>
              </label>
              <p className="hint">Players and their order are shuffled for every game.</p>
              <label className="check">
                <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
                <span>Show this auction on the home page<small>Anyone with an account can see it, with your name, and join. Untick to keep it to your invite code.</small></span>
              </label>
              <label className="check">
                <input type="checkbox" checked={retain} onChange={(e) => setRetain(e.target.checked)} />
                <span>Let managers retain players<small>Before the start, each manager can keep up to 8 of their real team’s players, or none. Salaries come out of the ₹130 Cr.</small></span>
              </label>
            </>
          ) : (
            <label>Invite code
              <input className="code" value={code} maxLength={12} autoCapitalize="characters" spellCheck={false}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            </label>
          )}

          <fieldset>
            <legend>Your paddle: <b>{chosen.name}</b></legend>
            <div className="rack">
              {franchises.map((f) => (
                <label key={f.short} className="rack-slot" style={teamStyle(f)} title={f.name}>
                  <input type="radio" name="team" value={f.short} checked={team === f.short} onChange={() => setTeam(f.short)} aria-label={f.name} />
                  <Paddle team={f} />
                </label>
              ))}
            </div>
          </fieldset>

          <button className="primary" disabled={!ready}>
            {busy ? 'One moment' : mode === 'create' ? 'Start the room' : 'Join the room'}
          </button>
        </form>
        )}
      </div>
    </div>
  );
}

function Account({ onSignIn }: { onSignIn: Props['onSignIn'] }) {
  const [mode, setMode] = useState<Credentials['mode']>('login');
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
