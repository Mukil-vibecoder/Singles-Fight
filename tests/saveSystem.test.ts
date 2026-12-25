import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LocalStorageSaveService,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  SaveSystem,
  type StorageLike,
} from '../src/systems/saveSystem.ts';
import { ECONOMY_CONFIG } from '../src/config/economy.ts';

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('SaveService & Story Progress Save', () => {
  it('starts new player with only Remy unlocked and persists schemaVersion', () => {
    const store = memoryStorage();
    const save = new SaveSystem(new LocalStorageSaveService(store));

    assert.equal(save.data.schemaVersion, SAVE_SCHEMA_VERSION);
    assert.equal(save.isUnlocked('remy'), true);
    assert.equal(save.isUnlocked('mukil'), false);
    assert.equal(save.isNewPlayer(), true);
    assert.equal(save.hasStoryProgress(), false);

    save.addChillar(350);
    const reloaded = new SaveSystem(new LocalStorageSaveService(store));
    assert.equal(reloaded.data.chillar, 350);
  });

  it('completes Ch 1 & Ch 2, reloads, resumes Continue at Ch 3 with unlocks/Chillar intact, and marks replays', () => {
    const store = memoryStorage();
    const save = new SaveSystem(new LocalStorageSaveService(store));

    const c1 = save.completeChapter(1, { elapsedSeconds: 38.4, stars: 2 });
    assert.equal(c1.firstClear, true);
    save.addChillar(90);

    const c2 = save.completeChapter(2, { unlockCharacterId: 'prathik', elapsedSeconds: 44.2, stars: 3 });
    assert.equal(c2.firstClear, true);
    save.addChillar(130);

    // Reload fresh SaveSystem from storage
    const reloaded = new SaveSystem(new LocalStorageSaveService(store));
    assert.equal(reloaded.hasStoryProgress(), true);
    assert.equal(reloaded.data.highestChapterCompleted, 2);
    assert.equal(reloaded.data.currentChapter, 3, 'Continue should resume at Chapter 3');
    assert.equal(reloaded.data.chapters[1].completed, true);
    assert.equal(reloaded.data.chapters[2].completed, true);
    assert.equal(reloaded.data.chapters[2].stars, 3);
    assert.equal(reloaded.isUnlocked('prathik'), true);
    assert.equal(reloaded.data.chillar, 220);

    // Replay returns firstClear = false so full reward/unlock is NOT granted twice
    const replay = reloaded.completeChapter(2, { unlockCharacterId: 'prathik', stars: 1 });
    assert.equal(replay.firstClear, false);
    assert.equal(reloaded.data.chapters[2].stars, 3, 'Highest star count must be preserved');
  });

  it('handles buying characters (insufficient, ok, owned) and clears new-player hint', () => {
    const save = new SaveSystem(memoryStorage());
    assert.deepEqual(save.buyCharacter('mukil'), {
      ok: false,
      reason: 'insufficient',
      remaining: 0,
    });

    save.addChillar(400);
    assert.deepEqual(save.buyCharacter('mukil'), {
      ok: true,
      remaining: 100,
    });
    assert.equal(save.isUnlocked('mukil'), true);
    assert.equal(save.isNewPlayer(), false);

    assert.deepEqual(save.buyCharacter('mukil'), {
      ok: false,
      reason: 'owned',
      remaining: 100,
    });
  });

  it('grants daily login reward strictly once per calendar day', () => {
    const save = new SaveSystem(memoryStorage());
    assert.equal(save.claimDailyLogin('2026-12-24'), ECONOMY_CONFIG.dailyLoginReward);
    assert.equal(save.claimDailyLogin('2026-12-24'), 0);
    assert.equal(save.claimDailyLogin('2026-12-25'), ECONOMY_CONFIG.dailyLoginReward);
  });

  it('recovers gracefully from corrupted/throwing storage and supports full reset', () => {
    const corrupt = memoryStorage({ [SAVE_STORAGE_KEY]: '{not valid json' });
    const recovered = new SaveSystem(corrupt);
    assert.equal(recovered.isUnlocked('remy'), true);
    assert.equal(recovered.isChapterUnlocked(1), true);
    assert.equal(recovered.isChapterUnlocked(2), false);

    recovered.completeChapter(1);
    recovered.addChillar(250);
    recovered.resetAll();
    assert.equal(recovered.data.chillar, 0);
    assert.equal(recovered.data.highestChapterCompleted, 0);
    assert.equal(recovered.data.currentChapter, 1);

    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Quota exceeded');
      },
    };
    const safe = new SaveSystem(throwing);
    assert.equal(safe.save(), false);
    assert.equal(safe.isUnlocked('remy'), true);
  });
});
