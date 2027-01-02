import { createContext, useContext } from 'react';

/** The Auction Arena mark: a gavel coming down on its block. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
      <g transform="rotate(45 38 22)" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round">
        <rect x="29" y="11" width="18" height="22" fill="currentColor" stroke="none" />
        <rect x="20" y="8" width="10" height="28" rx="4" />
        <rect x="46" y="8" width="10" height="28" rx="4" />
      </g>
      <path d="M26 28l5 5-14 17c-2 2.500-5.500 2.500-7.500.500s-2-5.500.500-7.500z" fill="currentColor" />
      <path d="M36 53a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v2h2a2 2 0 0 1 0 4H34a2 2 0 0 1 0-4h2z" fill="currentColor" />
    </svg>
  );
}

/** Marks the host wherever managers are listed. */
export function HostBadge() {
  return (
    <span className="host-badge" title="Host">
      <svg viewBox="0 0 44 34" aria-hidden="true">
        <path d="M4 10l9 7 9-13 9 13 9-7-5 17H9z" fill="#f6b73c" />
        <path d="M22 4l9 13 9-7-5 17H22z" fill="#e0922a" />
        <circle cx="4" cy="9" r="3" fill="#e08a2c" /><circle cx="22" cy="4" r="3.500" fill="#e08a2c" /><circle cx="40" cy="9" r="3" fill="#e08a2c" />
        <rect x="9" y="29" width="26" height="4" rx="1.500" fill="#f6b73c" />
      </svg>
      <b>Host</b>
    </span>
  );
}

// Drawn faces, one for each paddle seat, so managers can be told apart at a glance.
const HAIR = [
  'M20 38c-4-22 14-27 26-24 12 2 18 12 14 25-4-6-6-11-9-14-8 7-19 9-31 13z',
  'M21 36c0-27 38-27 38 0-7-2-9-8-10-11-6 8-18 10-28 11z',
  'M19 54c-6-30 4-43 21-43s27 13 21 43l-6-4c3-14 0-20-3-25-6 7-18 10-27 10-1 6 0 12 0 16z',
  'M22 34c-2-14 6-20 10-18 3-7 14-7 17-1 8-2 12 8 9 19-5-9-13-9-18-7s-12 3-18 7z',
  'M21 40c-8-20 6-29 19-29s27 9 19 29c-2-8-5-13-7-15-8 5-19 5-25 2-3 3-5 7-6 13z',
];

export function Face({ seat, color }: { seat: number; color: string }) {
  return (
    <span className="face" aria-hidden="true">
      <svg viewBox="0 0 80 80" fill="none" stroke="#1c2257" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 80c2-14 13-18 28-18s26 4 28 18" fill={color} />
        <circle cx="40" cy="39" r="19" fill="#fff" />
        <path d={HAIR[Math.max(0, seat) % HAIR.length]} fill="#1c2257" />
        <path d="M33 40v2M47 40v2M35 50q5 4 10 0" />
      </svg>
    </span>
  );
}

/** The account id of the site owner, or an empty string. */
export const OwnerContext = createContext('');

/** The host has the room's controls, and so does the site owner. */
export function useRunsRoom(room: { host_user_id: string }, userId: string) {
  const owner = useContext(OwnerContext);
  return room.host_user_id === userId || (!!owner && owner === userId);
}

/** Nobody can remove the site owner from a room. */
export function useIsOwner() {
  const owner = useContext(OwnerContext);
  return (userId: string) => !!owner && owner === userId;
}

/** A crown and stars beside the site owner's name. Shows nothing for anyone else. */
export function OwnerBadge({ userId }: { userId?: string }) {
  const owner = useContext(OwnerContext);
  if (!owner || owner !== userId) return null;
  return (
    <span className="owner-badge" title="Owner of Auction Arena">
      <svg viewBox="0 0 48 44" aria-hidden="true">
        <rect x="8" y="12" width="28" height="28" rx="8" fill="#6d4fc4" />
        <circle cx="22" cy="22" r="6" fill="#fff" />
        <path d="M12 36c0-6 4-9 10-9s10 3 10 9z" fill="#fff" />
        <path d="M23 9l8 5 3-10 6 8 7-3-5 13c-6 0-13-6-19-13z" fill="#ffbd2e" />
        <circle cx="34" cy="4" r="2.600" fill="#6d4fc4" /><circle cx="46" cy="9" r="2.200" fill="#6d4fc4" />
        <path d="M9 4l2.500 6 6 .500-4.500 4 1.500 6-5.500-3.500-5.500 3.500 1.500-6-4.500-4 6-.500zM38 27l2.300 4.700 5.200.700-3.700 3.600.9 5.200-4.700-2.400-4.700 2.400.9-5.200-3.700-3.600 5.200-.700z" fill="#ffbd2e" />
      </svg>
      <b>Owner</b>
    </span>
  );
}
