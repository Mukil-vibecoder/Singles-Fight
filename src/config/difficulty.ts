import type { AttackType } from '../systems/types.ts';

export type DifficultySetting = 'easy' | 'normal' | 'hard';

export interface CpuDifficultyConfig {
  label: string;
  reactionDelayMs: number;
  blockChance: number; // 0..1
  dodgeChance: number; // 0..1
  aggression: number; // 0..1
  maxComboLength: number;
  attackVariety: AttackType[];
  feintChance: number; // 0..1
  healthMultiplier: number;
  damageMultiplier: number;
  speedMultiplier: number;
  /** Subtle pattern learning strength against repeated player spam (capped). */
  patternLearning: number; // 0..0.35 capped
  /** Boss flag for Chapter 5 (phase 2 below 40% HP). */
  isBoss?: boolean;
}

export const CHAPTER_DIFFICULTY: Record<number, CpuDifficultyConfig> = {
  1: {
    label: 'Ch.1 Rookie+',
    reactionDelayMs: 360,
    blockChance: 0.24,
    dodgeChance: 0.08,
    aggression: 0.42,
    maxComboLength: 2,
    attackVariety: ['lightPunch', 'kick'],
    feintChance: 0.05,
    healthMultiplier: 0.95,
    damageMultiplier: 0.92,
    speedMultiplier: 0.96,
    patternLearning: 0.06,
  },
  2: {
    label: 'Ch.2 Challenger',
    reactionDelayMs: 290,
    blockChance: 0.36,
    dodgeChance: 0.14,
    aggression: 0.55,
    maxComboLength: 3,
    attackVariety: ['lightPunch', 'heavyPunch', 'kick'],
    feintChance: 0.09,
    healthMultiplier: 1.05,
    damageMultiplier: 1.02,
    speedMultiplier: 1.0,
    patternLearning: 0.12,
  },
  3: {
    label: 'Ch.3 Tactician',
    reactionDelayMs: 210,
    blockChance: 0.5,
    dodgeChance: 0.2,
    aggression: 0.68,
    maxComboLength: 3,
    attackVariety: ['lightPunch', 'heavyPunch', 'kick'],
    feintChance: 0.13,
    healthMultiplier: 1.15,
    damageMultiplier: 1.12,
    speedMultiplier: 1.05,
    patternLearning: 0.2,
  },
  4: {
    label: 'Ch.4 Enforcer',
    reactionDelayMs: 150,
    blockChance: 0.62,
    dodgeChance: 0.26,
    aggression: 0.78,
    maxComboLength: 4,
    attackVariety: ['lightPunch', 'heavyPunch', 'kick'],
    feintChance: 0.18,
    healthMultiplier: 1.25,
    damageMultiplier: 1.2,
    speedMultiplier: 1.08,
    patternLearning: 0.26,
  },
  5: {
    label: 'Ch.5 Boss',
    reactionDelayMs: 105,
    blockChance: 0.72,
    dodgeChance: 0.32,
    aggression: 0.88,
    maxComboLength: 5,
    attackVariety: ['lightPunch', 'heavyPunch', 'kick'],
    feintChance: 0.22,
    healthMultiplier: 1.45,
    damageMultiplier: 1.3,
    speedMultiplier: 1.12,
    patternLearning: 0.32,
    isBoss: true,
  },
};

export const DIFFICULTY_MULTIPLIERS: Record<
  DifficultySetting,
  { reaction: number; defense: number; offense: number; hp: number; dmg: number }
> = {
  easy: { reaction: 1.32, defense: 0.72, offense: 0.78, hp: 0.85, dmg: 0.82 },
  normal: { reaction: 1.0, defense: 1.0, offense: 1.0, hp: 1.0, dmg: 1.0 },
  hard: { reaction: 0.76, defense: 1.22, offense: 1.2, hp: 1.15, dmg: 1.15 },
};

export function resolveDifficultyConfig(
  chapter: number,
  setting: DifficultySetting,
  override?: Partial<CpuDifficultyConfig>,
): CpuDifficultyConfig {
  const base = CHAPTER_DIFFICULTY[chapter] ?? CHAPTER_DIFFICULTY[3];
  const m = DIFFICULTY_MULTIPLIERS[setting] ?? DIFFICULTY_MULTIPLIERS.normal;
  const clamp01 = (v: number) => Math.max(0, Math.min(0.95, v));

  return {
    ...base,
    reactionDelayMs: Math.round(
      Math.max(75, (override?.reactionDelayMs ?? base.reactionDelayMs) * m.reaction),
    ),
    blockChance: clamp01((override?.blockChance ?? base.blockChance) * m.defense),
    dodgeChance: clamp01((override?.dodgeChance ?? base.dodgeChance) * m.defense),
    aggression: clamp01((override?.aggression ?? base.aggression) * m.offense),
    maxComboLength: Math.max(1, Math.min(6, override?.maxComboLength ?? base.maxComboLength)),
    attackVariety: override?.attackVariety ?? [...base.attackVariety],
    feintChance: clamp01(override?.feintChance ?? base.feintChance),
    healthMultiplier: Number(((override?.healthMultiplier ?? base.healthMultiplier) * m.hp).toFixed(2)),
    damageMultiplier: Number(((override?.damageMultiplier ?? base.damageMultiplier) * m.dmg).toFixed(2)),
    speedMultiplier: override?.speedMultiplier ?? base.speedMultiplier,
    patternLearning: Math.min(0.35, override?.patternLearning ?? base.patternLearning),
    isBoss: base.isBoss,
  };
}
