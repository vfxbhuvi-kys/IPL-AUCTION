import type { Kind } from './vehicles';

/** How special a card looks, going by its opening price in crore. Marvel prices top out at 1 crore. */
export const tier = (price: number, kind?: Kind) => {
  if (kind === 'marvel') return price >= 1 ? 'Legendary' : price >= 0.5 ? 'Rare' : 'Common';
  return price >= 5 ? 'Legendary' : price >= 2 ? 'Rare' : price >= 1 ? 'Uncommon' : 'Common';
};
