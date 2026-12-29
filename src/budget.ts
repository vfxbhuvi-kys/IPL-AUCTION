/** Every manager should finish with at least this many players. */
export const SQUAD_TARGET = 20;
/** Below this much per empty place, in crore, the squad is in trouble. */
const SAFE_PER_PLAYER = 1.5;

const QUOTES = [
  'Don’t play like this! One star cannot win you a season.',
  'A great captain buys a team, not just a trophy player.',
  'Save today, or sit with an empty bench tomorrow.',
  'Eleven play, twenty win. Spend like you know it.',
  'The smartest paddle is sometimes the one that stays down.',
];

/** A warning when this much money cannot comfortably fill the places still empty, otherwise null. */
export function budgetWarning(squadSize: number, moneyLeft: number) {
  const need = SQUAD_TARGET - squadSize;
  if (need <= 0 || moneyLeft / need >= SAFE_PER_PLAYER) return null;
  return {
    need,
    each: Math.max(0, moneyLeft) / need,
    quote: QUOTES[squadSize % QUOTES.length],
  };
}
