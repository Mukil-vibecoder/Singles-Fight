import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ATTACK_DATA, MAX_HEALTH } from '../src/systems/types.ts';
import {
  computeBoneHitbox,
  computeBoneHurtboxes,
  selectAttackBoneKey,
} from '../src/systems/boneBoxes.ts';
import type { FighterSimData } from '../src/systems/stateMachine.ts';

function makeSim(overrides: Partial<FighterSimData> = {}): FighterSimData {
  return {
    x: 0,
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

describe('Bone-Attached Hitboxes & Hurtboxes', () => {
  it('selects the matching limb bone for each attack state', () => {
    assert.equal(selectAttackBoneKey('lightPunch'), 'leftHand');
    assert.equal(selectAttackBoneKey('heavyPunch'), 'rightHand');
    assert.equal(selectAttackBoneKey('kick'), 'rightFoot');
    assert.equal(selectAttackBoneKey('idle'), null);
  });

  it('anchors head, torso, and legs hurtboxes directly to sampled bone positions', () => {
    const sim = makeSim();
    const hurt = computeBoneHurtboxes(sim, {
      head: { x: 0.4, y: 1.65 },
      torso: { x: 0.3, y: 1.15 },
      hips: { x: 0.2, y: 0.9 },
      leftFoot: { x: 0.0, y: 0.0 },
      rightFoot: { x: 0.5, y: 0.0 },
    });

    assert.ok(Math.abs(hurt.head.x + hurt.head.w * 0.5 - 0.4) < 1e-4);
    assert.ok(Math.abs(hurt.torso.y + hurt.torso.h * 0.5 - 1.15) < 1e-4);
    assert.ok(hurt.legs.w >= 0.7);
  });

  it('attaches active hitbox strictly during active frames to striking bone', () => {
    const sim = makeSim({ state: 'kick', stateFrame: ATTACK_DATA.kick.startup });
    const bones = { rightFoot: { x: 1.1, y: 0.95 } };

    const activeBox = computeBoneHitbox(sim, bones, 1);
    assert.ok(activeBox !== null);
    assert.ok(activeBox.x + activeBox.w > 1.3);

    sim.stateFrame = 0; // startup, not active
    assert.equal(computeBoneHitbox(sim, bones, 1), null);
  });
});
