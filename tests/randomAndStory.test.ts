import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../src/config/roster.ts';
import { STORY_CHAPTERS } from '../src/config/story.ts';
import { colorContrastRatio, generateRandomOpponent } from '../src/systems/randomOpponent.ts';

describe('Random Opponent Generator', () => {
  it('picks valid base character and produces readable contrast colors', () => {
    const validIds = new Set(ROSTER.map((c) => c.id));
    for (let i = 0; i < 12; i++) {
      const opp = generateRandomOpponent(0x1e2430);
      assert.ok(validIds.has(opp.baseCharacter.id));
      assert.ok(opp.contrastVsArena >= 1.2);
      assert.ok(opp.contrastVsPlayer >= 1.2);
      assert.ok(colorContrastRatio(0xffffff, 0x000000) > 15);
    }
  });
});

describe('Story Chapters Config', () => {
  it('defines 5 valid sequential chapters pointing to real roster opponents', () => {
    const validIds = new Set(ROSTER.map((c) => c.id));
    assert.equal(STORY_CHAPTERS.length, 5);
    STORY_CHAPTERS.forEach((ch, idx) => {
      assert.equal(ch.chapter, idx + 1);
      assert.ok(validIds.has(ch.opponentId), `Unknown opponent ${ch.opponentId}`);
      assert.ok(ch.preFightDialogue.length > 0);
      assert.ok(ch.postFightDialogue.length > 0);
      assert.ok(ch.chillarReward > 0);
      if (ch.unlockCharacterId) {
        assert.ok(validIds.has(ch.unlockCharacterId));
      }
    });
  });
});
