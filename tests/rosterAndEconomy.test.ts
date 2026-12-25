import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER, getStarterCharacterIds, getStatMultipliers } from '../src/config/roster.ts';
import { ECONOMY_CONFIG, calculateMatchReward } from '../src/config/economy.ts';

describe('Roster Config & Chillar Economy Balance', () => {
  it('sets Remy as the ONLY starter character and keeps all others locked with progressive prices', () => {
    const starters = getStarterCharacterIds();
    assert.deepEqual(starters, ['remy']);
    assert.equal(ROSTER.length, 6);

    for (const ch of ROSTER) {
      assert.ok(ch.fightingStyle.length > 0, `${ch.id} should define fightingStyle`);
      assert.ok(ch.stats.health >= 1 && ch.stats.health <= 10, `${ch.id} health stat out of range`);
    }

    const locked = ROSTER.filter((c) => !c.starter);
    assert.equal(locked.length, 5);

    for (let i = 1; i < locked.length; i++) {
      assert.ok(
        locked[i].price > locked[i - 1].price,
        `Expected progressive pricing: ${locked[i].id} (${locked[i].price}) > ${locked[i - 1].id} (${locked[i - 1].price})`,
      );
    }
  });

  it('allows a new player to afford the cheapest locked fighter after 3 to 4 won fights', () => {
    const cheapest = Math.min(...ROSTER.filter((c) => !c.starter).map((c) => c.price));
    const typicalWin = calculateMatchReward({
      roundsWon: 2,
      perfectRounds: 0,
      qualifyingCombos: 1,
    }).total;

    const winsNeeded = cheapest / typicalWin;
    assert.ok(
      winsNeeded >= 2.5 && winsNeeded <= 4.0,
      `Expected ~3–4 wins for cheapest (${cheapest} / ${typicalWin} = ${winsNeeded.toFixed(2)})`,
    );
  });

  it('calculates round, perfect, combo (capped), and story Chillar rewards cleanly', () => {
    const rw = calculateMatchReward({
      roundsWon: 2,
      perfectRounds: 1,
      qualifyingCombos: 99, // capped to maxComboBonusesPerMatch
      storyBonus: 120,
    });
    assert.equal(rw.roundWinChillar, 2 * ECONOMY_CONFIG.roundWinBase);
    assert.equal(rw.perfectChillar, ECONOMY_CONFIG.perfectRoundBonus);
    assert.equal(rw.comboCount, ECONOMY_CONFIG.maxComboBonusesPerMatch);
    assert.equal(rw.comboChillar, ECONOMY_CONFIG.maxComboBonusesPerMatch * ECONOMY_CONFIG.comboBonus);
    assert.equal(rw.storyBonus, 120);
  });

  it('derives balanced stat multipliers from speed/power/defense', () => {
    const fast = getStatMultipliers({ speed: 9, power: 6, defense: 5, health: 6 });
    const tank = getStatMultipliers({ speed: 5, power: 8, defense: 9, health: 9 });
    assert.ok(fast.speedMult > tank.speedMult);
    assert.ok(tank.powerMult > fast.powerMult);
    assert.ok(tank.defenseMult < fast.defenseMult);
  });
});
