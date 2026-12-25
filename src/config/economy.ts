/**
 * Single tunable config file for the Chillar currency economy.
 * Balance goal: Remy is free; cheapest locked character (Mukil = 300 Chillar)
 * is affordable after ~3–4 won Quick Fights (~80–110 Chillar per match win).
 */
export const ECONOMY_CONFIG = {
  currencyName: 'Chillar',
  currencyShort: 'CH',
  startingChillar: 0,

  /** Base Chillar awarded per round won in Quick Fight / Story. */
  roundWinBase: 40,
  /** Bonus Chillar for finishing a round with 100% HP (no damage taken). */
  perfectRoundBonus: 30,
  /** Minimum consecutive hits required to qualify for a combo bonus. */
  comboThreshold: 3,
  /** Bonus Chillar earned per qualifying combo reached during the match. */
  comboBonus: 15,
  /** Caps combo payouts per match to prevent infinite farming. */
  maxComboBonusesPerMatch: 3,
  /** Daily login reward granted once per calendar day (YYYY-MM-DD). */
  dailyLoginReward: 50,
  /** Fraction of a chapter's story reward paid when replaying an already-cleared chapter. */
  replayRewardRatio: 0.35,
} as const;

export interface MatchRewardInput {
  roundsWon: number;
  perfectRounds: number;
  qualifyingCombos: number;
  storyBonus?: number;
}

export interface MatchRewardBreakdown {
  roundsWon: number;
  roundWinChillar: number;
  perfectRounds: number;
  perfectChillar: number;
  comboCount: number;
  comboChillar: number;
  storyBonus: number;
  total: number;
}

export function calculateMatchReward(input: MatchRewardInput): MatchRewardBreakdown {
  const roundsWon = Math.max(0, input.roundsWon);
  const perfectRounds = Math.max(0, Math.min(roundsWon, input.perfectRounds));
  const cappedCombos = Math.max(
    0,
    Math.min(ECONOMY_CONFIG.maxComboBonusesPerMatch, input.qualifyingCombos),
  );
  const storyBonus = Math.max(0, input.storyBonus ?? 0);

  const roundWinChillar = roundsWon * ECONOMY_CONFIG.roundWinBase;
  const perfectChillar = perfectRounds * ECONOMY_CONFIG.perfectRoundBonus;
  const comboChillar = cappedCombos * ECONOMY_CONFIG.comboBonus;

  return {
    roundsWon,
    roundWinChillar,
    perfectRounds,
    perfectChillar,
    comboCount: cappedCombos,
    comboChillar,
    storyBonus,
    total: roundWinChillar + perfectChillar + comboChillar + storyBonus,
  };
}
