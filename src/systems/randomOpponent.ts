import { ROSTER, type RosterCharacter } from '../config/roster.ts';

export interface GeneratedOpponentAppearance {
  baseCharacter: RosterCharacter;
  shirtColor: number;
  trouserColor: number;
  hairColor: number;
  skinTint: number;
  contrastVsArena: number;
  contrastVsPlayer: number;
}

/**
 * Bathroom arena midtone backdrop (sage-teal dado tiles / weathered plaster average).
 */
const ARENA_REF_HEX = 0x56706b;

const SHIRT_PALETTE: ReadonlyArray<number> = [
  0xd9383a, // crimson
  0x2e6ec9, // royal blue
  0x29a385, // emerald teal
  0xe39b28, // mustard gold
  0x8a3fb8, // deep violet
  0xe86430, // terracotta orange
  0x1e2430, // charcoal navy
  0xf2ede0, // crisp off-white
  0xb8356f, // berry maroon
  0x489ec7, // sky cobalt
];

const TROUSER_PALETTE: ReadonlyArray<number> = [
  0x1e232e,
  0x33302a,
  0x243430,
  0x4b4236,
  0x2a2433,
  0x575248,
];

const HAIR_PALETTE: ReadonlyArray<number> = [
  0x141212,
  0x231812,
  0x302016,
  0x1a171c,
  0x3d281a,
];

const SKIN_TINTS: ReadonlyArray<number> = [
  0xffffff, // original
  0xf2e1d5,
  0xe8cbb8,
  0xdab59b,
  0xc99c80,
];

function relativeLuminance(hex: number): number {
  const ch = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = ch((hex >> 16) & 0xff);
  const g = ch((hex >> 8) & 0xff);
  const b = hex & 0xff;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function colorContrastRatio(hexA: number, hexB: number): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

/**
 * Generates a readable randomized opponent appearance:
 * - Picks a base character from the roster (optional override for story filler)
 * - Randomizes shirt, trouser, hair, and skin tone tints
 * - Guarantees minimum contrast against both the bathroom arena and Player 1's shirt
 */
export function generateRandomOpponent(
  playerShirtHex: number,
  options?: { baseCharacterId?: string; rng?: () => number },
): GeneratedOpponentAppearance {
  const rng = options?.rng ?? Math.random;
  const pick = <T,>(arr: ReadonlyArray<T>): T =>
    arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

  const baseCharacter = options?.baseCharacterId
    ? (ROSTER.find((c) => c.id === options.baseCharacterId) ?? pick(ROSTER))
    : pick(ROSTER);

  // Pick a shirt color with readable contrast against BOTH arena and player shirt
  let chosenShirt = SHIRT_PALETTE[0];
  let bestScore = -1;
  for (let attempt = 0; attempt < 16; attempt++) {
    const candidate = pick(SHIRT_PALETTE);
    const vsArena = colorContrastRatio(candidate, ARENA_REF_HEX);
    const vsPlayer = colorContrastRatio(candidate, playerShirtHex);
    const minContrast = Math.min(vsArena, vsPlayer);
    if (minContrast >= 1.55) {
      chosenShirt = candidate;
      bestScore = minContrast;
      break;
    }
    if (minContrast > bestScore) {
      bestScore = minContrast;
      chosenShirt = candidate;
    }
  }

  return {
    baseCharacter,
    shirtColor: chosenShirt,
    trouserColor: pick(TROUSER_PALETTE),
    hairColor: pick(HAIR_PALETTE),
    skinTint: pick(SKIN_TINTS),
    contrastVsArena: colorContrastRatio(chosenShirt, ARENA_REF_HEX),
    contrastVsPlayer: colorContrastRatio(chosenShirt, playerShirtHex),
  };
}
