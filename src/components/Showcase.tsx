import { useEffect, useRef } from 'react';
import { allPlayers } from '../auction';
import { heroes } from '../heroes';
import photos from '../photos.json';
import { vehicles, type Kind } from '../vehicles';

const pictured = (kind: 'car' | 'bike', name: string) => (vehicles.find((v) => v.kind === kind && v.name.includes(name)) ?? vehicles.find((v) => v.kind === kind))!;
const star = (photos as Record<string, { src: string; page: string; author: string; licence: string }>)[allPlayers.find((p) => p.name === 'Virat Kohli')?.id ?? allPlayers[0].id];

const count = (kind: Kind) => vehicles.filter((v) => v.kind === kind).length;
export const CATEGORIES: { kind: Kind; title: string; amount: string; color: string; heading: string; text: string; photo?: { src: string; page: string; author: string; licence: string } }[] = [
  { kind: 'bike', title: 'Bikes', amount: `${count('bike')} motorbikes`, color: '#6a35e0', photo: pictured('bike', 'S1000RR').photo, heading: 'Bike auction', text: 'Fill your garage before the money runs out. Your best five bikes decide who wins.' },
  { kind: 'car', title: 'Cars', amount: `${count('car')} cars`, color: '#d92c3e', photo: pictured('car', 'SF90').photo, heading: 'Car auction', text: 'The host sets the money and the number of seats. Your best five cars decide who wins.' },
  { kind: 'cricket', title: 'Cricket', amount: `${allPlayers.length} players`, color: '#0a62f0', photo: star, heading: 'Cricket auction', text: 'Every player from the IPL 2027 squads. Keep up to eight of your own, then fight for the rest.' },
  { kind: 'marvel', title: 'Marvel', amount: `${heroes.length} characters`, color: '#078a68', heading: 'Marvel auction', text: 'MCU heroes and villains, scored on strength, speed, intelligence and fighting.' },
];

function Art({ photo }: { photo?: { src: string; page: string; author: string; licence: string } }) {
  // Characters have no photos, so they get a drawing of a hammer.
  if (!photo) return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <g transform="rotate(35 100 100)" stroke="#191436" strokeWidth="6" strokeLinejoin="round"><rect x="88" y="84" width="24" height="106" rx="8" fill="#c8955a" /><rect x="46" y="34" width="108" height="62" rx="12" fill="#ffc93c" /></g>
    </svg>
  );
  return <img src={photo.src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
}

/** The fanned hand of cards. Choosing one picks what to auction. */
export function Fan({ onPick }: { onPick: (kind: Kind) => void }) {
  return (
    <div className="fan">
      {CATEGORIES.map((c, n) => (
        <button key={c.kind} type="button" className="fan-card" style={{ '--c': c.color, '--i': n - 1.5, '--d': Math.abs(n - 1.5), zIndex: [1, 2, 3, 1][n] } as React.CSSProperties} onClick={() => onPick(c.kind)}>
          <b>{c.title}</b><small>{c.amount}</small><span><Art photo={c.photo} /></span>
        </button>
      ))}
    </div>
  );
}

/**
 * A panel for each auction. As the page scrolls, the background melts from one colour into the next
 * and a soft edge wipes each panel into view.
 */
export function Tour({ onPick }: { onPick: (kind: Kind) => void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const panels = [...(root.current?.children ?? [])] as HTMLElement[];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const colours = ['#0a62f0', ...CATEGORIES.map((c) => c.color)];
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    let frame = 0;
    const draw = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      // Stops: the top of the page, then the middle of each panel.
      const stops = [middle - window.scrollY, ...panels.map((p) => p.getBoundingClientRect().top + p.offsetHeight / 2)];
      let next = stops.findIndex((at) => at > middle);
      if (next < 0) next = stops.length - 1;
      const from = Math.max(0, next - 1);
      const t = next === from ? 0 : Math.min(1, Math.max(0, (middle - stops[from]) / (stops[next] - stops[from])));
      const a = rgb(colours[from]);
      const b = rgb(colours[next]);
      document.documentElement.style.setProperty('--glow', `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t))})`);
      if (!still) for (const p of panels) {
        const shown = (window.innerHeight - p.getBoundingClientRect().top) / (window.innerHeight * 0.75);
        p.style.setProperty('--p', Math.min(1, Math.max(0, shown)).toFixed(3));
      }
    };
    const onScroll = () => { frame ||= requestAnimationFrame(draw); };
    draw();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.documentElement.style.removeProperty('--glow');
    };
  }, []);

  return (
    <div className="tour" ref={root}>
      {CATEGORIES.map((c) => (
        <section key={c.kind} id={`tour-${c.kind}`} style={{ '--c': c.color } as React.CSSProperties}>
          <div className="tour-panel">
            <div>
              <h2>{c.heading}</h2>
              <p>{c.text}</p>
              <button type="button" className="primary" onClick={() => onPick(c.kind)}>Choose {c.title.toLowerCase()}</button>
            </div>
            <figure><Art photo={c.photo} />{c.photo && <figcaption><a href={c.photo.page} target="_blank" rel="noreferrer">{c.photo.author}, {c.photo.licence}</a></figcaption>}</figure>
          </div>
        </section>
      ))}
    </div>
  );
}
