import type { CSSProperties } from 'react';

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
