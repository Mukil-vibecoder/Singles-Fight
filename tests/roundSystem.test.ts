import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_FPS, ROUND_TIME_SECONDS } from '../src/systems/types.ts';
import {
  ROUND_INTRO_FRAMES,
  ROUND_OVER_FRAMES,
  RoundSystem,
} from '../src/systems/roundSystem.ts';

const NAMES: [string, string] = ['KARTHIK', 'VIKRAM'];

function advanceIntro(rs: RoundSystem): void {
  for (let i = 0; i < ROUND_INTRO_FRAMES + 1; i++) {
    rs.step(100, 100, NAMES);
  }
}

describe('RoundSystem (99s timer & Best-of-3)', () => {
  it('progresses from title -> roundIntro -> fighting and counts down 99s timer', () => {
    const rs = new RoundSystem();
    assert.equal(rs.phase, 'title');

    rs.startMatch();
    assert.equal(rs.phase, 'roundIntro');
    assert.equal(rs.timerSeconds, ROUND_TIME_SECONDS);

    advanceIntro(rs);
    assert.equal(rs.phase, 'fighting');

    for (let i = 0; i < FIXED_FPS * 3; i++) {
      rs.step(100, 100, NAMES);
    }
    assert.equal(rs.timerSeconds, ROUND_TIME_SECONDS - 3);
  });

  it('awards best-of-3 match victory after 2 KO round wins', () => {
    const rs = new RoundSystem();
    rs.startMatch();
    advanceIntro(rs);

    // Round 1 KO for P1
    const r1 = rs.step(75, 0, NAMES);
    assert.equal(r1.events[0].type, 'ko');
    assert.deepEqual(rs.roundsWon, [1, 0]);
    assert.equal(rs.phase, 'roundOver');

    for (let i = 0; i < ROUND_OVER_FRAMES; i++) {
      rs.step(75, 0, NAMES);
    }
    assert.equal(rs.phase, 'roundIntro');
    assert.equal(rs.round, 2);

    advanceIntro(rs);

    // Round 2 KO for P1 -> match win
    rs.step(40, 0, NAMES);
    assert.deepEqual(rs.roundsWon, [2, 0]);
    for (let i = 0; i < ROUND_OVER_FRAMES; i++) {
      rs.step(40, 0, NAMES);
    }
    assert.equal(rs.phase, 'matchOver');
    assert.equal(rs.matchWinnerId, 0);
  });

  it('resolves time-over by higher health and handles draw without advancing match win', () => {
    const rs = new RoundSystem();
    rs.startMatch();
    advanceIntro(rs);
    rs.timerFrames = 1;

    const drawRes = rs.step(55, 55, NAMES);
    assert.equal(drawRes.events[0].type, 'draw');
    assert.deepEqual(rs.roundsWon, [0, 0]);

    for (let i = 0; i < ROUND_OVER_FRAMES; i++) {
      rs.step(55, 55, NAMES);
    }
    assert.equal(rs.round, 1, 'Draw replays the round number');
    advanceIntro(rs);

    rs.timerFrames = 1;
    const timeWin = rs.step(30, 80, NAMES);
    assert.equal(timeWin.events[0].type, 'timeOver');
    assert.equal(timeWin.events[0].winnerId, 1);
    assert.deepEqual(rs.roundsWon, [0, 1]);
  });
});
