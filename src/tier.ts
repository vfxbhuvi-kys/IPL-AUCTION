/** How special a card looks, going by its opening price in crore. */
export const tier = (price: number) => (price >= 5 ? 'Legendary' : price >= 2 ? 'Rare' : price >= 1 ? 'Uncommon' : 'Common');
