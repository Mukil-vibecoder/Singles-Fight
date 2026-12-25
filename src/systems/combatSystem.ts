import {
  ARENA_MAX_X,
  ARENA_MIN_X,
  ATTACK_DATA,
  isAttackState,
  type Box2D,
  type CombatEvent,
} from './types.ts';
import {
  applyHitReaction,
  canAutoGuard,
  computeHitbox,
  computeHurtbox,
  computePushbox,
  type FighterSimData,
} from './stateMachine.ts';

export interface CombatFighterRef {
  id: 0 | 1;
  sim: FighterSimData;
  roundsWon: number;
  backHeld: boolean;
  guardHeld: boolean;
  powerMult?: number;
  defenseMult?: number;
}

export function boxesOverlap(a: Box2D, b: Box2D): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function overlapCenter(a: Box2D, b: Box2D): { x: number; y: number } {
  const left = Math.max(a.x, b.x);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.max(a.y, b.y);
  const top = Math.min(a.y + a.h, b.y + b.h);
  return {
    x: (left + right) * 0.5,
    y: (bottom + top) * 0.5,
  };
}

/**
 * Separates overlapping fighter pushboxes and transfers remaining push to opponent when cornered.
 */
export function resolvePushboxes(a: CombatFighterRef, b: CombatFighterRef): void {
  if (a.sim.state === 'ko' || b.sim.state === 'ko') return;

  const boxA = computePushbox(a.sim);
  const boxB = computePushbox(b.sim);
  if (!boxesOverlap(boxA, boxB)) return;

  const overlapX = Math.min(boxA.x + boxA.w, boxB.x + boxB.w) - Math.max(boxA.x, boxB.x);
  if (overlapX <= 0) return;

  // Deterministic direction if exactly stacked
  const dir = a.sim.x === b.sim.x ? (a.id === 0 ? -1 : 1) : a.sim.x < b.sim.x ? -1 : 1;
  const half = overlapX * 0.5;

  a.sim.x += dir * half;
  b.sim.x -= dir * half;

  // Corner clamp & push transfer
  if (a.sim.x < ARENA_MIN_X) {
    const excess = ARENA_MIN_X - a.sim.x;
    a.sim.x = ARENA_MIN_X;
    b.sim.x = Math.min(ARENA_MAX_X, b.sim.x + excess);
  } else if (a.sim.x > ARENA_MAX_X) {
    const excess = a.sim.x - ARENA_MAX_X;
    a.sim.x = ARENA_MAX_X;
    b.sim.x = Math.max(ARENA_MIN_X, b.sim.x - excess);
  }

  if (b.sim.x < ARENA_MIN_X) {
    const excess = ARENA_MIN_X - b.sim.x;
    b.sim.x = ARENA_MIN_X;
    a.sim.x = Math.min(ARENA_MAX_X, a.sim.x + excess);
  } else if (b.sim.x > ARENA_MAX_X) {
    const excess = b.sim.x - ARENA_MAX_X;
    b.sim.x = ARENA_MAX_X;
    a.sim.x = Math.max(ARENA_MIN_X, a.sim.x - excess);
  }
}

export interface CombatStepResult {
  events: CombatEvent[];
  maxHitStop: number;
}

function tryApplyStrike(
  attacker: CombatFighterRef,
  defender: CombatFighterRef,
): CombatEvent | null {
  if (!isAttackState(attacker.sim.state)) return null;
  if (attacker.sim.hasHitCurrentAttack) return null;
  if (defender.sim.state === 'ko') return null;

  const hitbox = computeHitbox(attacker.sim);
  if (!hitbox) return null;

  const hurtbox = computeHurtbox(defender.sim);
  if (!boxesOverlap(hitbox, hurtbox)) return null;

  const data = ATTACK_DATA[attacker.sim.state];
  const hitPos = overlapCenter(hitbox, hurtbox);

  attacker.sim.hasHitCurrentAttack = true;

  // Standing block blocks high/mid; crouching block blocks low/mid (in Phase 1 all strikes are high/mid)
  const blocked =
    data.height !== 'low'
      ? canAutoGuard(defender.sim, defender.backHeld, defender.guardHeld)
      : canAutoGuard(defender.sim, defender.backHeld, defender.guardHeld) && defender.sim.isBlockingLow;

  const rawDmg = blocked ? data.chipDamage : data.damage;
  const scaledDmg = blocked
    ? rawDmg
    : Math.max(1, Math.round(rawDmg * (attacker.powerMult ?? 1) * (defender.defenseMult ?? 1)));
  // Chip damage cannot KO on block — leaves at least 1 HP!
  const effectiveDamage = blocked
    ? Math.min(scaledDmg, Math.max(0, defender.sim.hp - 1))
    : scaledDmg;
  const isKO = !blocked && defender.sim.hp - effectiveDamage <= 0;

  attacker.sim.currentAttackBlocked = blocked;
  const stun = blocked ? data.blockStun : data.hitStun;
  const knockback = blocked ? data.blockPushback : isKO ? 7.5 : data.knockback;
  const hitStop = isKO ? 24 : blocked ? data.blockHitStop : data.hitStop;

  if (!blocked) {
    defender.sim.comboCount += 1;
  }

  applyHitReaction(
    defender.sim,
    attacker.sim.facing,
    effectiveDamage,
    stun,
    knockback,
    blocked,
    isKO,
  );

  // Corner pushback recoil onto attacker if defender is pinned to wall
  const defenderCornered =
    (attacker.sim.facing === 1 && defender.sim.x >= ARENA_MAX_X - 0.15) ||
    (attacker.sim.facing === -1 && defender.sim.x <= ARENA_MIN_X + 0.15);
  if (defenderCornered) {
    attacker.sim.vx = -attacker.sim.facing * (knockback * 0.55);
  }

  if (isKO) {
    return {
      type: 'ko',
      attackerId: attacker.id,
      defenderId: defender.id,
      attack: data.type,
      x: hitPos.x,
      y: hitPos.y,
      damage: effectiveDamage,
      blocked: false,
      hitStop,
      shakeIntensity: 0.65,
      zoomImpulse: 2.3,
    };
  }

  return {
    type: blocked ? 'block' : 'hit',
    attackerId: attacker.id,
    defenderId: defender.id,
    attack: data.type,
    x: hitPos.x,
    y: hitPos.y,
    damage: effectiveDamage,
    blocked,
    hitStop,
    shakeIntensity: blocked ? data.shakeIntensity * 0.45 : data.shakeIntensity,
    zoomImpulse: blocked ? data.zoomImpulse * 0.35 : data.zoomImpulse,
  };
}

/**
 * Evaluates pushboxes and simultaneous attack hits for both fighters in one fixed tick.
 */
export function resolveCombat(f0: CombatFighterRef, f1: CombatFighterRef): CombatStepResult {
  resolvePushboxes(f0, f1);

  const events: CombatEvent[] = [];
  let maxHitStop = 0;

  // Evaluate both strikes symmetrically so trades are handled fairly
  const e01 = tryApplyStrike(f0, f1);
  const e10 = tryApplyStrike(f1, f0);

  if (e01) {
    events.push(e01);
    maxHitStop = Math.max(maxHitStop, e01.hitStop);
  }
  if (e10) {
    events.push(e10);
    maxHitStop = Math.max(maxHitStop, e10.hitStop);
  }

  return { events, maxHitStop };
}
