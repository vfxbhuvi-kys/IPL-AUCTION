export type Seen = { key: string; updatedAt: string; bidId: string };

/**
 * Whether the player list must be downloaded again. A bid changes the room row but not the players,
 * so a change to the row with no new bid means something else happened, such as the host picking the next player.
 */
export const needsPlayers = (before: Seen | null, now: Seen) =>
  !before || before.key !== now.key || (before.updatedAt !== now.updatedAt && before.bidId === now.bidId);
