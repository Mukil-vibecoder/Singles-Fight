import {
  FIXED_DT,
  createEmptyRawInput,
  isAttackState,
  type AttackType,
  type RawInputState,
} from './types.ts';
import { CHAPTER_DIFFICULTY, type CpuDifficultyConfig } from '../config/difficulty.ts';
import type { FighterSimData } from './stateMachine.ts';

interface Observation {
  opponentAttacking: boolean;
  opponentState: string;
  dist: number;
  dx: number;
  selfHpRatio: number;
  timeMs: number;
}

/**
 * Fair, reaction-delayed CPU opponent reading ONLY visible game state:
 * - Applies configurable reactionDelayMs via a timed observation buffer
 * - Uses only standard fighter moves (never reads raw future inputs)
 * - Chapters 3–5 subtly learn repeated player attacks (capped so it never feels unfair)
 * - Chapter 5 Boss enters Phase 2 below 40% HP (higher aggression + flurry pattern)
 * - Keeps a ring buffer of recent decisions for live debug tuning
 */
export class SparringAI {
  private config: CpuDifficultyConfig = CHAPTER_DIFFICULTY[2];
  private clockMs = 0;
  private readonly obsQueue: Observation[] = [];
  private cooldown = 18;
  private holdBackFrames = 0;
  private wantPunish = false;
  private strafeFrames = 0;
  private strafeDir: -1 | 0 | 1 = 0;
  private comboRemaining = 0;
  private bossPhase2 = false;
  private lastOppState = 'idle';
  private recentOppAttacks: AttackType[] = [];
  private seed = 1337;
  readonly decisionLog: string[] = [];

  setDifficulty(cfg: CpuDifficultyConfig): void {
    this.config = cfg;
  }

  getDifficulty(): CpuDifficultyConfig {
    return this.config;
  }

  isBossPhase2(): boolean {
    return this.bossPhase2;
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private logDecision(msg: string): void {
    const entry = `[${Math.round(this.clockMs)}ms] ${msg}`;
    this.decisionLog.unshift(entry);
    if (this.decisionLog.length > 10) this.decisionLog.pop();
  }

  private computePatternBoost(): number {
    if (this.config.patternLearning <= 0 || this.recentOppAttacks.length < 3) return 0;
    const last = this.recentOppAttacks[this.recentOppAttacks.length - 1];
    const repeats = this.recentOppAttacks.filter((a) => a === last).length;
    if (repeats < 3) return 0;
    // Capped subtle learning boost
    return Math.min(this.config.patternLearning, (repeats - 2) * 0.08);
  }

  sampleDummy(): RawInputState {
    return createEmptyRawInput();
  }

  sampleCpu(self: FighterSimData, opponent: FighterSimData): RawInputState {
    const raw = createEmptyRawInput();
    if (self.state === 'ko' || opponent.state === 'ko') return raw;

    this.clockMs += FIXED_DT * 1000;

    // Push visible snapshot into delayed perception queue
    this.obsQueue.push({
      opponentAttacking: isAttackState(opponent.state),
      opponentState: opponent.state,
      dist: Math.abs(opponent.x - self.x),
      dx: opponent.x - self.x,
      selfHpRatio: self.hp / Math.max(1, self.maxHp),
      timeMs: this.clockMs,
    });

    // Only react to observations older than reactionDelayMs (never future inputs!)
    const targetTime = this.clockMs - this.config.reactionDelayMs;
    let delayed: Observation | null = null;
    while (this.obsQueue.length > 0 && this.obsQueue[0].timeMs <= targetTime) {
      delayed = this.obsQueue.shift()!;
    }
    if (!delayed) {
      // Hold steady during initial reaction latency
      return raw;
    }

    // Track repeated visible player attacks for subtle pattern learning (Ch 3–5)
    if (delayed.opponentAttacking && delayed.opponentState !== this.lastOppState) {
      const atk = delayed.opponentState as AttackType;
      this.recentOppAttacks.push(atk);
      if (this.recentOppAttacks.length > 6) this.recentOppAttacks.shift();
    }
    this.lastOppState = delayed.opponentState;

    // Chapter 5 boss Phase 2 trigger below 40% HP
    if (this.config.isBoss && !this.bossPhase2 && delayed.selfHpRatio <= 0.4) {
      this.bossPhase2 = true;
      this.logDecision('BOSS PHASE 2 ENGAGED (<40% HP)');
    }

    const lowHpBoost = delayed.selfHpRatio <= 0.35 ? 0.08 : 0;
    const effectiveAggression = Math.min(
      0.96,
      this.config.aggression + (this.bossPhase2 ? 0.14 : lowHpBoost),
    );
    const patternBoost = this.computePatternBoost();
    const towardLeft = delayed.dx < 0;

    if (this.cooldown > 0) this.cooldown -= 1;

    // Reactive block/dodge against visible attack
    if (delayed.opponentAttacking && delayed.dist < 2.35 && this.holdBackFrames === 0) {
      const blockProb = Math.min(0.88, this.config.blockChance + patternBoost);
      const roll = this.rand();
      if (roll < blockProb) {
        this.holdBackFrames = 14;
        this.wantPunish = this.rand() < 0.45 + effectiveAggression * 0.4;
        this.logDecision(
          patternBoost > 0
            ? `BLOCK (pattern +${Math.round(patternBoost * 100)}%)`
            : 'BLOCK incoming',
        );
      } else if (roll < blockProb + this.config.dodgeChance) {
        this.strafeDir = towardLeft ? 1 : -1;
        this.strafeFrames = 11;
        this.wantPunish = true;
        this.logDecision('DODGE step-back');
      }
    }

    if (this.holdBackFrames > 0) {
      this.holdBackFrames -= 1;
      if (towardLeft) raw.right = true;
      else raw.left = true;
      return raw;
    }

    if (this.strafeFrames > 0) {
      this.strafeFrames -= 1;
      if (this.strafeDir === -1) raw.left = true;
      else if (this.strafeDir === 1) raw.right = true;
      return raw;
    }

    // Immediate counter-punish after a successful block/dodge when in reach
    if (this.wantPunish && delayed.dist <= 1.95 && !isAttackState(self.state)) {
      this.wantPunish = false;
      const move = this.pickMove(false);
      raw[move] = true;
      this.comboRemaining = Math.max(0, Math.min(this.config.maxComboLength, 1 + Math.floor(this.rand() * this.config.maxComboLength)));
      this.cooldown = Math.max(8, Math.round(22 - effectiveAggression * 10));
      this.logDecision(`PUNISH -> ${move}`);
      return raw;
    }

    // Close distance decisively
    if (delayed.dist > 1.55) {
      if (towardLeft) raw.left = true;
      else raw.right = true;
      if (delayed.dist > 2.9 && this.rand() < 0.015 * (0.7 + effectiveAggression)) {
        raw.up = true;
        this.logDecision('JUMP approach');
      }
      return raw;
    }

    // Combo follow-up window
    if (this.comboRemaining > 0 && this.cooldown <= 7 && !isAttackState(self.state)) {
      this.comboRemaining -= 1;
      const move = this.pickMove(true);
      raw[move] = true;
      this.cooldown = this.comboRemaining > 0 ? 10 : Math.max(10, Math.round(24 - effectiveAggression * 12));
      this.logDecision(`COMBO -> ${move}`);
      return raw;
    }

    // Neutral strike decision scaled by aggression
    if (this.cooldown <= 0) {
      const roll = this.rand();
      if (roll < this.config.feintChance) {
        this.strafeDir = towardLeft ? 1 : -1;
        this.strafeFrames = 8;
        this.cooldown = 12;
        this.logDecision('FEINT bait');
      } else if (roll < this.config.feintChance + effectiveAggression) {
        const move = this.pickMove(false);
        raw[move] = true;
        this.comboRemaining = Math.max(
          0,
          Math.floor(this.rand() * (this.config.maxComboLength + (this.bossPhase2 ? 1 : 0))),
        );
        this.cooldown = Math.max(10, Math.round(26 - effectiveAggression * 12));
        this.logDecision(`ATTACK -> ${move} (chain:${this.comboRemaining})`);
      } else {
        this.strafeDir = towardLeft ? 1 : -1;
        this.strafeFrames = 10;
        this.cooldown = 13;
        this.logDecision('SPACE shimmy');
      }
    }

    return raw;
  }

  private pickMove(isFollowup: boolean): AttackType {
    const pool = this.config.attackVariety.length
      ? this.config.attackVariety
      : (['lightPunch', 'kick'] as AttackType[]);
    if (this.bossPhase2 && isFollowup && pool.includes('heavyPunch') && this.rand() < 0.65) {
      return 'heavyPunch';
    }
    return pool[Math.floor(this.rand() * pool.length)];
  }

  reset(): void {
    this.clockMs = 0;
    this.obsQueue.length = 0;
    this.cooldown = 14;
    this.holdBackFrames = 0;
    this.wantPunish = false;
    this.strafeFrames = 0;
    this.strafeDir = 0;
    this.comboRemaining = 0;
    this.bossPhase2 = false;
    this.lastOppState = 'idle';
    this.recentOppAttacks.length = 0;
    this.decisionLog.length = 0;
  }
}
