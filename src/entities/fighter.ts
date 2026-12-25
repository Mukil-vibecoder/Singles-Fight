import {
  MAX_HEALTH,
  type Facing,
  type FighterSnapshot,
  type FighterTelemetry,
} from '../systems/types.ts';
import {
  computeHitbox,
  computeHurtbox,
  computePushbox,
  transitionState,
  type FighterSimData,
} from '../systems/stateMachine.ts';
import { getStatMultipliers } from '../config/roster.ts';
import {
  getCharacterConfig,
  type CharacterConfig,
  type CharacterMaterialSettings,
  type FallbackPalette,
} from '../data/characters.ts';
import type { GeneratedOpponentAppearance } from '../systems/randomOpponent.ts';

export type FighterPalette = FallbackPalette;

export interface FighterSlotConfig {
  id: 0 | 1;
  slotName: string;
  spawnX: number;
  facing: Facing;
  character: CharacterConfig;
}

export const PLAYER_1_CONFIG: FighterSlotConfig = {
  id: 0,
  slotName: 'Remy',
  spawnX: -2.15,
  facing: 1,
  character: getCharacterConfig('remy'),
};

export const PLAYER_2_CONFIG: FighterSlotConfig = {
  id: 1,
  slotName: 'Mukil',
  spawnX: 2.15,
  facing: -1,
  character: getCharacterConfig('mukil'),
};

export class Fighter {
  readonly id: 0 | 1;
  readonly spawnX: number;
  readonly initialFacing: Facing;
  name: string;
  character: CharacterConfig;
  palette: FighterPalette;
  materialOverrides: CharacterMaterialSettings;
  speedMult = 1.0;
  powerMult = 1.0;
  defenseMult = 1.0;
  maxHpOverride = MAX_HEALTH;
  readonly sim: FighterSimData;
  roundsWon = 0;

  constructor(config: FighterSlotConfig) {
    this.id = config.id;
    this.name = config.slotName;
    this.spawnX = config.spawnX;
    this.initialFacing = config.facing;
    this.character = config.character;
    this.palette = { ...config.character.fallbackPalette };
    this.materialOverrides = { ...config.character.materials };
    const m = getStatMultipliers(config.character.stats);
    this.speedMult = m.speedMult;
    this.powerMult = m.powerMult;
    this.defenseMult = m.defenseMult;

    this.sim = {
      x: config.spawnX,
      y: 0,
      vx: 0,
      vy: 0,
      facing: config.facing,
      hp: MAX_HEALTH,
      maxHp: MAX_HEALTH,
      state: 'idle',
      stateFrame: 0,
      stunFrames: 0,
      isBlockingLow: false,
      hasHitCurrentAttack: false,
      currentAttackBlocked: false,
      comboCount: 0,
      hitFlash: 0,
    };
  }

  applyCharacter(
    config: CharacterConfig,
    options?: { customName?: string; appearance?: GeneratedOpponentAppearance },
  ): void {
    this.character = config;
    const m = getStatMultipliers(config.stats);
    this.speedMult = m.speedMult;
    this.powerMult = m.powerMult;
    this.defenseMult = m.defenseMult;

    if (options?.appearance) {
      const a = options.appearance;
      this.palette = {
        ...config.fallbackPalette,
        shirtColor: a.shirtColor,
        pantsColor: a.trouserColor,
        hairColor: a.hairColor,
      };
      this.materialOverrides = {
        ...config.materials,
        shirtTint: a.shirtColor,
        trouserTint: a.trouserColor,
        hairTint: a.hairColor,
        skinTint: a.skinTint,
      };
    } else {
      this.palette = { ...config.fallbackPalette };
      this.materialOverrides = { ...config.materials };
    }

    this.name = options?.customName ?? config.displayName;
  }

  resetForRound(): void {
    this.sim.x = this.spawnX;
    this.sim.y = 0;
    this.sim.vx = 0;
    this.sim.vy = 0;
    this.sim.facing = this.initialFacing;
    this.sim.maxHp = this.maxHpOverride;
    this.sim.hp = this.maxHpOverride;
    this.sim.stunFrames = 0;
    this.sim.isBlockingLow = false;
    this.sim.hasHitCurrentAttack = false;
    this.sim.currentAttackBlocked = false;
    this.sim.comboCount = 0;
    this.sim.hitFlash = 0;
    transitionState(this.sim, 'idle');
  }

  resetForMatch(): void {
    this.roundsWon = 0;
    this.resetForRound();
  }

  toSnapshot(bufferedCount: number, telemetry: FighterTelemetry): FighterSnapshot {
    return {
      id: this.id,
      characterId: this.character.id,
      name: this.name,
      x: this.sim.x,
      y: this.sim.y,
      vx: this.sim.vx,
      vy: this.sim.vy,
      facing: this.sim.facing,
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      state: this.sim.state,
      stateFrame: this.sim.stateFrame,
      stunFrames: this.sim.stunFrames,
      isBlockingLow: this.sim.isBlockingLow,
      roundsWon: this.roundsWon,
      comboCount: this.sim.comboCount,
      hitFlash: this.sim.hitFlash,
      hurtbox: computeHurtbox(this.sim),
      hitbox: computeHitbox(this.sim),
      pushbox: computePushbox(this.sim),
      bufferedCount,
      telemetry,
    };
  }
}
