import {
  ROSTER,
  SHARED_ANIMATION_PATHS,
  getRosterCharacter,
  type CharacterMaterialSettings,
  type CharacterMorphMap,
  type FallbackPalette,
  type RosterCharacter,
} from '../config/roster.ts';

export type { CharacterMaterialSettings, CharacterMorphMap, FallbackPalette, RosterCharacter };
export { SHARED_ANIMATION_PATHS, ROSTER, getRosterCharacter };

export interface CharacterConfig extends RosterCharacter {
  name: string;
  tagline: string;
}

function toLegacy(c: RosterCharacter): CharacterConfig {
  return {
    ...c,
    name: c.displayName,
    tagline: `SPD ${c.stats.speed} · PWR ${c.stats.power} · DEF ${c.stats.defense}`,
  };
}

export const CHARACTER_ROSTER: ReadonlyArray<CharacterConfig> = ROSTER.map(toLegacy);

export function getCharacterConfig(id: string): CharacterConfig {
  return toLegacy(getRosterCharacter(id));
}
