import type { CSSProperties } from 'react';
import type { Franchise } from '../auction';

export const teamStyle = (team: Franchise) => ({ '--team': team.color, '--team-ink': team.ink }) as CSSProperties;

/** An auction paddle: the franchise's face on a wooden handle. */
export function Paddle({ team, size = 'small' }: { team: Franchise; size?: 'small' | 'large' }) {
  return (
    <span className={`paddle paddle-${size}`} style={teamStyle(team)} aria-hidden="true">
      <span className="paddle-face">{team.short}</span>
      <span className="paddle-handle" />
    </span>
  );
}
