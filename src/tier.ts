/** How special a card looks: a character by their total score, everything else by opening price in crore. */
export const tier = (price: number, score?: number) => {
  if (score !== undefined) return score >= 320 ? 'Legendary' : score >= 280 ? 'Rare' : 'Common';
  return price >= 5 ? 'Legendary' : price >= 2 ? 'Rare' : price >= 1 ? 'Uncommon' : 'Common';
};
