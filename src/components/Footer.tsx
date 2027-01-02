import type { CSSProperties } from 'react';
import { CATEGORIES } from './Showcase';
import { Logo } from './Brand';
import { VOICE_CHAT } from '../settings';

const PARTNERS = ['Vibez Creation', 'Screen Cult', 'RDX Esports', 'Bhuvi’s Design'];
const COLOURS = ['#6a35e0', '#d92c3e', '#078a68', '#0a62f0'];

/** The partners strip and the footer proper, shown away from a running auction. */
export function SiteFooter() {
  const go = (selector: string) => document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth' });
  return (
    <div className="site-end">
      <section className="partners" aria-labelledby="partners-title">
        <h2 id="partners-title">Our partners</h2>
        {/* The list is repeated so the strip can loop; only the first copy is read out. */}
        <div className="strip">
          {[false, true].map((copy) => (
            <ul key={String(copy)} aria-hidden={copy || undefined}>
              {PARTNERS.map((name, i) => <li key={name} style={{ '--c': COLOURS[i] } as CSSProperties}>{name}</li>)}
            </ul>
          ))}
        </div>
      </section>

      <div className="site-foot">
        <span className="mark"><Logo /></span>
        <p className="name">Auction Arena</p>
        <p className="line">Where friends become owners</p>
        <div className="row">
          <button type="button" className="foot-main" onClick={() => go('.entry, .welcome')}>Start a room</button>
          <a className="foot-alt" href={VOICE_CHAT} target="_blank" rel="noreferrer">Join our Discord</a>
        </div>
        <nav aria-label="Auctions">
          <b>Quick links</b>
          {CATEGORIES.map((c) => <button key={c.kind} type="button" onClick={() => go(`#tour-${c.kind}, .entry, .welcome`)}>{c.heading}</button>)}
        </nav>
        <p className="legal">A fan-made game, not affiliated with the IPL, BCCI, any franchise or Marvel. Player data from <a href="https://iplt20players.com/data">iplt20players.com</a> (CC BY 4.0) and <a href="https://cricsheet.org">Cricsheet</a>.</p>
      </div>
    </div>
  );
}
