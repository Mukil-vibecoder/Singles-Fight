import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTER_DIFFICULTY, resolveDifficultyConfig } from '../src/config/difficulty.ts';
import { SparringAI } from '../src/systems/sparringAi.ts';
import { MAX_HEALTH } from '../src/systems/types.ts';
import type { FighterSimData } from '../src/systems/stateMachine.ts';

function makeSim(overrides: Partial<FighterSimData> = {}): FighterSimData {
  return {
    x: 1,
    y: 0,
    vx: 0,
    vy: 0,
    facing: -1,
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

describe('Story Difficulty Progression', () => {
  it('defines exact chapter 1..5 difficulty curves and Easy/Normal/Hard multipliers', () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((c) => CHAPTER_DIFFICULTY[c].reactionDelayMs),
      [360, 290, 210, 150, 105],
    );
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((c) => CHAPTER_DIFFICULTY[c].blockChance),
      [0.24, 0.36, 0.5, 0.62, 0.72],
    );
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((c) => CHAPTER_DIFFICULTY[c].maxComboLength),
      [2, 3, 3, 4, 5],
    );
    assert.deepEqual(
      [1, 2, 3, 4, 5].map((c) => CHAPTER_DIFFICULTY[c].healthMultiplier),
      [0.95, 1.05, 1.15, 1.25, 1.45],
    );

    const easy = resolveDifficultyConfig(3, 'easy');
    const hard = resolveDifficultyConfig(3, 'hard');
    assert.ok(easy.reactionDelayMs > hard.reactionDelayMs);
    assert.ok(hard.blockChance > easy.blockChance);
    assert.ok(hard.damageMultiplier > easy.damageMultiplier);
  });

  it('respects reactionDelayMs before reacting and engages Boss Phase 2 below 40% HP', () => {
    const ai = new SparringAI();
    ai.setDifficulty(CHAPTER_DIFFICULTY[5]); // boss, 150ms reaction delay (~9 frames at 60Hz)

    const boss = makeSim({ x: 1.0, hp: 130, maxHp: 130 });
    const player = makeSim({ x: -0.5, facing: 1, state: 'lightPunch' });

    // During initial reaction latency (<105ms), CPU holds idle
    for (let i = 0; i < 4; i++) {
      const r = ai.sampleCpu(boss, player);
      assert.equal(r.lightPunch || r.heavyPunch || r.kick || r.left || r.right, false);
    }

    assert.equal(ai.isBossPhase2(), false);

    // Drop boss HP below 40% and step past reaction delay
    boss.hp = 40;
    for (let i = 0; i < 20; i++) {
      ai.sampleCpu(boss, player);
    }
    assert.equal(ai.isBossPhase2(), true, 'Chapter 5 boss should engage Phase 2 below 40% HP');
    assert.ok(ai.decisionLog.some((l) => l.includes('BOSS PHASE 2')));
  });
});
