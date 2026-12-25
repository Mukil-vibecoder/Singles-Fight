import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTACK_DATA,
  MAX_HEALTH,
  createEmptyRawInput,
} from '../src/systems/types.ts';
import { PlayerInputController } from '../src/systems/inputSystem.ts';
import {
  applyHitReaction,
  computeHitbox,
  isAttackHitboxActive,
  stepFighterState,
  type FighterSimData,
} from '../src/systems/stateMachine.ts';

function makeSim(overrides: Partial<FighterSimData> = {}): FighterSimData {
  return {
    x: -1,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 1,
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
  };
}

describe('Fighter State Machine', () => {
  it('transitions idle -> walk -> crouch -> jump -> land -> idle', () => {
    const sim = makeSim();
    const ctrl = new PlayerInputController(6);

    // Walk forward
    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), right: true }, sim.facing), 2, false, true);
    assert.equal(sim.state, 'walk');
    assert.ok(sim.vx > 0);

    // Crouch
    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), down: true }, sim.facing), 2, false, true);
    assert.equal(sim.state, 'crouch');

    // Jump
    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), up: true }, sim.facing), 2, false, true);
    assert.equal(sim.state, 'jump');
    assert.ok(sim.vy > 0);

    // Step until landed
    for (let i = 0; i < 60 && sim.state === 'jump'; i++) {
      stepFighterState(sim, ctrl.sample(createEmptyRawInput(), sim.facing), 2, false, true);
    }
    assert.equal(sim.state, 'idle');
    assert.equal(sim.y, 0);
  });

  it('activates attack hitbox strictly during startup..startup+active frames', () => {
    const sim = makeSim();
    const ctrl = new PlayerInputController(6);
    const data = ATTACK_DATA.heavyPunch;

    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), heavyPunch: true }, sim.facing), 2, false, true);
    assert.equal(sim.state, 'heavyPunch');

    let activeCount = 0;
    for (let i = 0; i < data.totalFrames + 1; i++) {
      if (isAttackHitboxActive(sim)) {
        activeCount += 1;
        assert.ok(computeHitbox(sim) !== null);
      } else {
        assert.equal(computeHitbox(sim), null);
      }
      stepFighterState(sim, ctrl.sample(createEmptyRawInput(), sim.facing), 2, false, true);
    }

    assert.equal(activeCount, data.active);
    assert.equal(sim.state, 'idle');
  });

  it('fires buffered attack on first frame after attack recovery', () => {
    const sim = makeSim();
    const ctrl = new PlayerInputController(6);

    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), lightPunch: true }, sim.facing), 2, false, true);
    assert.equal(sim.state, 'lightPunch');

    const total = ATTACK_DATA.lightPunch.totalFrames;
    for (let f = 1; f < total; f++) {
      const pressKick = f === total - 3; // 3 frames before recovery ends (within 6-frame buffer!)
      stepFighterState(
        sim,
        ctrl.sample({ ...createEmptyRawInput(), kick: pressKick }, sim.facing),
        2,
        false,
        true,
      );
    }
    // Next tick recovers to idle, and immediately consumes buffered kick
    stepFighterState(sim, ctrl.sample(createEmptyRawInput(), sim.facing), 2, false, true);
    assert.equal(sim.state, 'kick');
  });

  it('enters block when holding guard button or holding back against threat', () => {
    const sim = makeSim();
    const ctrl = new PlayerInputController(6);

    stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), left: true }, sim.facing), 2, true, true);
    assert.equal(sim.state, 'block');

    // Release back -> return to idle
    stepFighterState(sim, ctrl.sample(createEmptyRawInput(), sim.facing), 2, false, true);
    assert.equal(sim.state, 'idle');
  });

  it('locks fighter in hitStun for duration, and locks in KO permanently', () => {
    const sim = makeSim();
    const ctrl = new PlayerInputController(6);

    applyHitReaction(sim, -1, 15, 10, 4.0, false, false);
    assert.equal(sim.state, 'hitStun');
    assert.equal(sim.hp, MAX_HEALTH - 15);
    assert.ok(sim.vx < 0);

    for (let i = 0; i < 12; i++) {
      stepFighterState(sim, ctrl.sample(createEmptyRawInput(), sim.facing), -3, false, true);
    }
    assert.equal(sim.state, 'idle');

    // KO lock
    applyHitReaction(sim, -1, 100, 20, 7.0, false, true);
    assert.equal(sim.state, 'ko');
    assert.equal(sim.hp, 0);

    for (let i = 0; i < 30; i++) {
      stepFighterState(sim, ctrl.sample({ ...createEmptyRawInput(), lightPunch: true, up: true }, sim.facing), -3, false, true);
    }
    assert.equal(sim.state, 'ko');
  });
});
