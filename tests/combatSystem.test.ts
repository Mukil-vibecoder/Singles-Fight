import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_MAX_X,
  ARENA_MIN_X,
  ATTACK_DATA,
  MAX_HEALTH,
} from '../src/systems/types.ts';
import {
  boxesOverlap,
  resolveCombat,
  resolvePushboxes,
  type CombatFighterRef,
} from '../src/systems/combatSystem.ts';
import { computePushbox, type FighterSimData } from '../src/systems/stateMachine.ts';

function makeRef(id: 0 | 1, overrides: Partial<FighterSimData> = {}): CombatFighterRef {
  return {
    id,
    roundsWon: 0,
    backHeld: false,
    guardHeld: false,
    sim: {
      x: id === 0 ? -0.5 : 0.5,
      y: 0,
      vx: 0,
      vy: 0,
      facing: id === 0 ? 1 : -1,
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
      ...overrides,
    },
  };
}

describe('Combat System (Hitbox / Hurtbox / Pushbox / Hit-Stop)', () => {
  it('detects AABB overlap accurately', () => {
    assert.equal(boxesOverlap({ x: 0, y: 0, w: 2, h: 2 }, { x: 1, y: 1, w: 2, h: 2 }), true);
    assert.equal(boxesOverlap({ x: 0, y: 0, w: 1, h: 1 }, { x: 1, y: 0, w: 1, h: 1 }), false);
  });

  it('registers a hit once per swing with hit-stop and knockback', () => {
    const f0 = makeRef(0, { x: -0.45, state: 'heavyPunch', stateFrame: ATTACK_DATA.heavyPunch.startup });
    const f1 = makeRef(1, { x: 0.45 });

    const first = resolveCombat(f0, f1);
    assert.equal(first.events.length, 1);
    assert.equal(first.events[0].type, 'hit');
    assert.equal(first.maxHitStop, ATTACK_DATA.heavyPunch.hitStop);
    assert.equal(f1.sim.hp, MAX_HEALTH - ATTACK_DATA.heavyPunch.damage);
    assert.equal(f1.sim.state, 'hitStun');
    assert.ok(f1.sim.vx > 0);

    // Subsequent active frame of same swing must NOT double-hit
    f0.sim.stateFrame += 1;
    const second = resolveCombat(f0, f1);
    assert.equal(second.events.length, 0);
  });

  it('applies guard chip damage without KO when defender holds back', () => {
    const f0 = makeRef(0, { x: -0.45, state: 'kick', stateFrame: ATTACK_DATA.kick.startup });
    const f1 = makeRef(1, { x: 0.45, hp: 1 });
    f1.backHeld = true;

    const result = resolveCombat(f0, f1);
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].type, 'block');
    assert.equal(f1.sim.state, 'block');
    assert.equal(f1.sim.hp, 1, 'Chip damage must never KO a blocking defender');
  });

  it('triggers KO event and long hit-stop on lethal unblocked hit', () => {
    const f0 = makeRef(0, { x: -0.4, state: 'heavyPunch', stateFrame: ATTACK_DATA.heavyPunch.startup });
    const f1 = makeRef(1, { x: 0.4, hp: 10 });

    const result = resolveCombat(f0, f1);
    assert.equal(result.events[0].type, 'ko');
    assert.equal(result.maxHitStop, 24);
    assert.equal(f1.sim.state, 'ko');
    assert.equal(f1.sim.hp, 0);
  });

  it('separates overlapping pushboxes and transfers corner push to opponent', () => {
    const f0 = makeRef(0, { x: ARENA_MAX_X - 0.1 });
    const f1 = makeRef(1, { x: ARENA_MAX_X });

    resolvePushboxes(f0, f1);
    assert.ok(f1.sim.x <= ARENA_MAX_X);
    assert.ok(f0.sim.x >= ARENA_MIN_X);
    assert.equal(boxesOverlap(computePushbox(f0.sim), computePushbox(f1.sim)), false);
  });
});
