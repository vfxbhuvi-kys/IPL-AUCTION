import { useState } from 'react';
import mine from '../my-photos.json';
import photos from '../photos.json';
import type { LotPlayer } from '../types';
import { vehicleById } from '../vehicles';

type Photo = { src: string; page?: string; author?: string; licence?: string };
const byId = photos as Record<string, Photo>;
const own = mine as Record<string, string>; // your own photos, by player name
const ROLE_COLOR: Record<string, string> = { Batter: '#2633b4', Bowler: '#c11f2e', 'All-rounder': '#6b2fa0', 'WK-Batter': '#0f7a5a' };

/** A credited Wikimedia photo where one exists, otherwise a drawn card in the role's colour. */
export function PlayerPhoto({ player }: { player: LotPlayer }) {
  const [failed, setFailed] = useState('');
  const photo: Photo | undefined = own[player.player_name] ? { src: own[player.player_name] } : vehicleById.get(player.source_player_id)?.photo ?? byId[player.source_player_id];
  const initials = player.player_name.split(' ').map((word) => word[0]).slice(0, 2).join('');
  return (
    <figure className="portrait" style={{ background: ROLE_COLOR[player.role] ?? '#1d3557' }}>
      {photo && failed !== photo.src ? (
        <>
          <span className="frame">
            <img className="backdrop" src={photo.src} alt="" aria-hidden="true" loading="lazy" referrerPolicy="no-referrer" />
            <img className="whole" src={photo.src} alt={player.player_name} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(photo.src)} />
          </span>
          {photo.page && <figcaption><a href={photo.page} target="_blank" rel="noreferrer">{photo.author}, {photo.licence}</a></figcaption>}
        </>
      ) : (
        <svg viewBox="0 0 120 150" role="img" aria-label={`No photo of ${player.player_name}`}>
          <g fill="#ffffff2e"><circle cx="60" cy="52" r="26" /><path d="M14 150c0-40 20-64 46-64s46 24 46 64z" /></g>
          {player.actual_winner && <>
            <circle cx="60" cy="58" r="40" fill="#fff" />
            <image href={`/logos/${player.actual_winner}.png`} x="28" y="26" width="64" height="64" />
          </>}
          <text x="60" y="130" textAnchor="middle" fontSize="30" fontWeight="800" fill="#fff">{initials}</text>
        </svg>
      )}
    </figure>
  );
}
