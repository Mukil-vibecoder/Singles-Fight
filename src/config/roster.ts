import type { AnimationClipKey } from '../systems/types.ts';

export interface CharacterStats {
  /** 1..10 scale; affects walk speed subtly */
  speed: number;
  /** 1..10 scale; affects outgoing strike damage subtly */
  power: number;
  /** 1..10 scale; affects incoming damage reduction subtly */
  defense: number;
  /** 1..10 scale; display stat for max durability */
  health: number;
}

export interface CharacterMaterialSettings {
  shirtTint?: number;
  trouserTint?: number;
  hairTint?: number;
  skinTint?: number;
  subsurfaceColor: number;
  skinRoughness: number;
  skinSheen: number;
  fabricSheenColor: number;
  fabricSheen: number;
  fabricRoughness: number;
  hairAnisotropy: number;
  hairRoughness: number;
  hairAlphaTest: number;
  eyeClearcoat: number;
}

export interface FallbackPalette {
  shirtColor: number;
  pantsColor: number;
  accentColor: number;
  skinColor: number;
  hairColor: number;
  shoeColor: number;
  rimColor: number;
}

export interface CharacterMorphMap {
  hit?: string[];
  ko?: string[];
  taunt?: string[];
  blink?: string[];
}

export interface RosterCharacter {
  id: string;
  displayName: string;
  fightingStyle: string;
  modelPath: string;
  targetHeight: number;
  scale: number;
  facingOffsetY: number;
  price: number; // in Chillar (0 if free starter)
  starter: boolean; // ONLY Remy = true
  storyUnlockChapter?: number;
  stats: CharacterStats;
  description: string;
  animations?: Partial<Record<AnimationClipKey, string>>;
  boneMapOverrides?: Record<string, string>;
  morphMap?: CharacterMorphMap;
  materials: CharacterMaterialSettings;
  fallbackPalette: FallbackPalette;
}

/**
 * Shared compressed GLB animation clips located in public/assets/animations/.
 * Lowercase, space-free filenames for case-sensitive Linux/Vercel hosting.
 */
export const SHARED_ANIMATION_PATHS: Record<AnimationClipKey, string> = {
  idle: 'assets/animations/idle.glb',
  walk: 'assets/animations/walk.glb',
  jump: 'assets/animations/idle.glb',
  crouch: 'assets/animations/body_block.glb',
  block: 'assets/animations/body_block.glb',
  lightPunch: 'assets/animations/lead_jab.glb',
  heavyPunch: 'assets/animations/lead_jab.glb',
  kick: 'assets/animations/roundhouse_kick.glb',
  hitStun: 'assets/animations/hit_reaction.glb',
  ko: 'assets/animations/ko.glb',
  taunt: 'assets/animations/idle.glb',
};

const BASE_MATERIALS: CharacterMaterialSettings = {
  subsurfaceColor: 0xe68466,
  skinRoughness: 0.56,
  skinSheen: 0.24,
  fabricSheenColor: 0xf2f4f2,
  fabricSheen: 0.32,
  fabricRoughness: 0.85,
  hairAnisotropy: 0.65,
  hairRoughness: 0.42,
  hairAlphaTest: 0.42,
  eyeClearcoat: 0.9,
};

/**
 * Single source of truth for all 6 playable characters.
 * Economy note: Only Remy is unlocked at start (starter: true).
 * Mukil (300 Chillar) is affordable after ~3–4 won fights (~80–110 Chillar/match).
 */
export const ROSTER: ReadonlyArray<RosterCharacter> = [
  {
    id: 'remy',
    displayName: 'Remy',
    fightingStyle: 'Balanced Boxer',
    modelPath: 'assets/characters/remy.glb',
    targetHeight: 1.75,
    scale: 1.0,
    facingOffsetY: 0,
    price: 0,
    starter: true,
    stats: { speed: 7, power: 7, defense: 7, health: 7 },
    description: 'Balanced all-rounder from Block A. Crisp jabs, clean guard, zero fear.',
    materials: { ...BASE_MATERIALS },
    fallbackPalette: {
      shirtColor: 0x3b3e42,
      pantsColor: 0x26282e,
      accentColor: 0xd9383a,
      skinColor: 0xa67350,
      hairColor: 0x181515,
      shoeColor: 0x1b1c1e,
      rimColor: 0xff7052,
    },
  },
  {
    id: 'mukil',
    displayName: 'Mukil',
    fightingStyle: 'Pressure Rusher',
    modelPath: 'assets/characters/mukil.glb',
    targetHeight: 1.73,
    scale: 1.0,
    facingOffsetY: 0,
    price: 300,
    starter: false,
    stats: { speed: 8, power: 6, defense: 6, health: 6 },
    description: 'Quickest footwork in 10-B. Closes gaps before the whistle even dies down.',
    materials: { ...BASE_MATERIALS, fabricSheenColor: 0xdcebf7 },
    fallbackPalette: {
      shirtColor: 0x3b86d6,
      pantsColor: 0x2b3242,
      accentColor: 0x57b8ff,
      skinColor: 0x9b6844,
      hairColor: 0x141212,
      shoeColor: 0x202226,
      rimColor: 0x57b8ff,
    },
  },
  {
    id: 'prathik',
    displayName: 'Prathik',
    fightingStyle: 'Heavy Striker',
    modelPath: 'assets/characters/prathik.glb',
    targetHeight: 1.77,
    scale: 1.0,
    facingOffsetY: 0,
    price: 550,
    starter: false,
    storyUnlockChapter: 2,
    stats: { speed: 6, power: 8, defense: 7, health: 8 },
    description: 'Heavy-handed striker known for rattling the steel stall doors on impact.',
    materials: { ...BASE_MATERIALS, fabricSheenColor: 0xf6ebd2 },
    fallbackPalette: {
      shirtColor: 0xe6decb,
      pantsColor: 0x3c372d,
      accentColor: 0xe09f2d,
      skinColor: 0x8f5b3a,
      hairColor: 0x161210,
      shoeColor: 0x1d1a16,
      rimColor: 0xffb84a,
    },
  },
  {
    id: 'sarvesh',
    displayName: 'Sarvesh',
    fightingStyle: 'Counter Defender',
    modelPath: 'assets/characters/sarvesh.glb',
    targetHeight: 1.76,
    scale: 1.0,
    facingOffsetY: 0,
    price: 850,
    starter: false,
    stats: { speed: 7, power: 7, defense: 8, health: 8 },
    description: 'Iron-clad blocker who turns rushed punches into punished openings.',
    materials: { ...BASE_MATERIALS, fabricSheenColor: 0xd9eee7 },
    fallbackPalette: {
      shirtColor: 0x2ca88e,
      pantsColor: 0x233330,
      accentColor: 0x5ef0cf,
      skinColor: 0x9c6642,
      hairColor: 0x171413,
      shoeColor: 0x1a1e1d,
      rimColor: 0x4ae8c2,
    },
  },
  {
    id: 'siddhesh',
    displayName: 'Siddhesh',
    fightingStyle: 'Corner Brawler',
    modelPath: 'assets/characters/siddhesh.glb',
    targetHeight: 1.79,
    scale: 1.0,
    facingOffsetY: 0,
    price: 1200,
    starter: false,
    storyUnlockChapter: 4,
    stats: { speed: 6, power: 9, defense: 7, health: 9 },
    description: 'Back-row enforcer with bruising crosses and relentless corner pressure.',
    materials: { ...BASE_MATERIALS, fabricSheenColor: 0xf4d8dc },
    fallbackPalette: {
      shirtColor: 0x9f3344,
      pantsColor: 0x2a252a,
      accentColor: 0xff5a6e,
      skinColor: 0x895638,
      hairColor: 0x121010,
      shoeColor: 0x181718,
      rimColor: 0xff6b82,
    },
  },
  {
    id: 'vishvadev',
    displayName: 'Vishva Dev',
    fightingStyle: 'Block B Champion',
    modelPath: 'assets/characters/vishvadev.glb',
    targetHeight: 1.81,
    scale: 1.0,
    facingOffsetY: 0,
    price: 1650,
    starter: false,
    storyUnlockChapter: 5,
    stats: { speed: 8, power: 9, defense: 8, health: 10 },
    description: 'Undefeated Block B champion. Controls the whole washroom lane with ease.',
    materials: { ...BASE_MATERIALS, fabricSheenColor: 0xfceec4 },
    fallbackPalette: {
      shirtColor: 0xd9a02b,
      pantsColor: 0x222226,
      accentColor: 0xffe27a,
      skinColor: 0x845234,
      hairColor: 0x111010,
      shoeColor: 0x171618,
      rimColor: 0xffd25a,
    },
  },
];

export function getStarterCharacterIds(): string[] {
  return ROSTER.filter((c) => c.starter).map((c) => c.id);
}

export function getRosterCharacter(id: string): RosterCharacter {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}

/**
 * Balanced gameplay multipliers derived from 1..10 stats.
 * Keeps every character competitive while giving noticeable feel differences.
 */
export function getStatMultipliers(stats: CharacterStats): {
  speedMult: number;
  powerMult: number;
  defenseMult: number;
} {
  return {
    speedMult: 0.9 + (stats.speed - 5) * 0.025, // 6->0.925, 7->0.95, 8->0.975, 9->1.0...
    powerMult: 0.9 + (stats.power - 5) * 0.035,
    // Lower multiplier = less incoming damage taken
    defenseMult: Math.max(0.75, 1.12 - (stats.defense - 5) * 0.035),
  };
}
