import { useEffect, useState, type CSSProperties } from 'react';
import { franchises } from '../auction';
import { Paddle } from './Paddle';

export function Gavel() {
  return (
    <span className="gavel" aria-hidden="true">
      <span className="gavel-swing"><i className="gavel-head" /><i className="gavel-handle" /></span>
      <i className="gavel-block" />
    </span>
  );
}

export function Confetti({ color }: { color: string }) {
  return (
    <span className="confetti" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <i key={i} style={{
          '--x': `${((i * 47) % 100) - 50}`, '--y': `${30 + ((i * 29) % 60)}`, '--spin': `${(i * 83) % 720}deg`,
          background: [color, '#ffd23f', '#c11f2e', '#2633b4'][i % 4], animationDelay: `${(i % 6) * 30}ms`,
        } as CSSProperties} />
      ))}
    </span>
  );
}

const DEMO_TEAMS = [0, 1, 2, 3, 4].map((i) => franchises[i]);
const PRICES = [2, 2.2, 2.4, 2.6, 2.8, 3];
const BIDDERS = [0, 2, 1, 4, 3, 1];

/** A silent rehearsal of one lot: paddles go up, the price climbs, the gavel falls. */
export function DemoAuction() {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [step, setStep] = useState(still ? PRICES.length : 0);

  useEffect(() => {
    if (still) return;
    const timer = window.setTimeout(() => setStep((s) => (s + 1) % (PRICES.length + 1)), step === PRICES.length ? 2600 : 1100);
    return () => window.clearTimeout(timer);
  }, [step, still]);

  const sold = step === PRICES.length;
  const bid = Math.min(step, PRICES.length - 1);
  const leader = DEMO_TEAMS[BIDDERS[bid]];
  return (
    <div className="demo" aria-hidden="true">
      <div className="demo-board">
        <span className="demo-price" key={bid}>₹{PRICES[bid].toFixed(2)} Cr</span>
        {sold
          ? <><Gavel /><span className="stamp">Sold to {leader.short}</span><Confetti color={leader.color} /></>
          : <span>{leader.short} leads</span>}
      </div>
      <div className="demo-paddles">
        {DEMO_TEAMS.map((team) => (
          <span key={team.short} className={team === leader ? 'up' : ''}><Paddle team={team} size="large" /></span>
        ))}
      </div>
    </div>
  );
}
