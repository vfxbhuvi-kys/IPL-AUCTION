import { Logo } from './Brand';

export function Splash() {
  return (
    <div className="splash" role="status">
      <span className="wordmark"><Logo />Auction Arena</span>
    </div>
  );
}

/** The first screen for someone who is not signed in. */
export function Welcome({ onStart, onLogin }: { onStart: () => void; onLogin: () => void }) {
  return (
    <section className="welcome">
      <span className="wordmark"><Logo />Auction Arena</span>
      <Paddles />
      <h1>Bid with your friends.<br />Anytime, anywhere</h1>
      <button className="primary" onClick={onStart}>Get started</button>
      <button className="secondary" onClick={onLogin}>I already have an account</button>
      <p className="hint">Free to play. The money is pretend.</p>
    </section>
  );
}

const ball = (id: string, light: string, mid: string, dark: string) => (
  <radialGradient id={id} cx="32%" cy="28%" r="80%"><stop offset="0" stopColor={light} /><stop offset=".55" stopColor={mid} /><stop offset="1" stopColor={dark} /></radialGradient>
);

function Paddles() {
  return (
    <svg className="art" viewBox="0 0 320 300" role="img" aria-label="Two auction paddles and a gavel">
      <defs>
        {ball('white', '#fff', '#eef2fa', '#c9d3e6')}
        {ball('blue', '#8fc0ff', '#2f7df6', '#0b47b8')}
        {ball('gold', '#fff0ae', '#ffc93c', '#d18f00')}
        <linearGradient id="wood" x1="0" x2="1"><stop offset="0" stopColor="#e8bd86" /><stop offset="1" stopColor="#9c6a37" /></linearGradient>
        <filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9" /></filter>
      </defs>
      <ellipse cx="160" cy="278" rx="110" ry="13" fill="#0a2a6b" opacity=".22" filter="url(#soft)" />
      <g className="bob">
        <g transform="rotate(-18 108 130)"><rect x="95" y="160" width="26" height="86" rx="13" fill="url(#wood)" /><circle cx="108" cy="114" r="62" fill="url(#blue)" /><circle cx="108" cy="114" r="43" fill="url(#white)" /><text x="108" y="131" textAnchor="middle" fontWeight="900" fontSize="50" fill="#0b47b8">7</text></g>
        <g transform="rotate(16 214 118)"><rect x="202" y="146" width="24" height="84" rx="12" fill="url(#wood)" /><circle cx="214" cy="102" r="57" fill="url(#gold)" /><circle cx="214" cy="102" r="39" fill="url(#white)" /><text x="214" y="118" textAnchor="middle" fontWeight="900" fontSize="46" fill="#a87000">1</text></g>
        <g transform="rotate(-32 178 212)"><rect x="164" y="208" width="110" height="20" rx="10" fill="url(#wood)" /><rect x="118" y="182" width="56" height="74" rx="18" fill="url(#white)" /><rect x="118" y="196" width="56" height="12" fill="url(#blue)" /><rect x="118" y="232" width="56" height="12" fill="url(#blue)" /></g>
      </g>
      <path className="bob late" d="M278 22q5 22 26 28-21 6-26 28-5-22-26-28 21-6 26-28z" fill="url(#white)" />
    </svg>
  );
}
