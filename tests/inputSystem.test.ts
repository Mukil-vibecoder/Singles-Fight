import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  InputBuffer,
  PlayerInputController,
  GAMEPAD_DEADZONE,
  pollStandardGamepad,
  toPlayerIntent,
} from '../src/systems/inputSystem.ts';
import { createEmptyRawInput } from '../src/systems/types.ts';

describe('InputBuffer (6-frame FIFO)', () => {
  it('stores actions in FIFO order and consumes oldest first', () => {
    const buf = new InputBuffer(6);
    buf.push('lightPunch');
    buf.push('heavyPunch');
    buf.push('kick');

    assert.equal(buf.length, 3);
    assert.equal(buf.consume(), 'lightPunch');
    assert.equal(buf.consume(), 'heavyPunch');
    assert.equal(buf.consume(), 'kick');
    assert.equal(buf.consume(), null);
  });

  it('expires buffered entries strictly after 6 frames', () => {
    const buf = new InputBuffer(6);
    buf.push('kick');

    for (let i = 0; i < 5; i++) {
      buf.tick();
      assert.equal(buf.length, 1, `Should still be buffered after ${i + 1} ticks`);
    }

    buf.tick(); // 6th tick expires it
    assert.equal(buf.length, 0);
    assert.equal(buf.consume(), null);
  });

  it('refreshes TTL without duplicating identical unconsumed actions', () => {
    const buf = new InputBuffer(6);
    buf.push('lightPunch');
    buf.tick();
    buf.tick();
    buf.push('lightPunch');
    assert.equal(buf.length, 1);
    assert.equal(buf.entries[0].remainingFrames, 6);
  });

  it('consumes only matching allowed actions during cancel checks', () => {
    const buf = new InputBuffer(6);
    buf.push('jump');
    buf.push('heavyPunch');
    assert.equal(buf.consume(['heavyPunch', 'kick']), 'heavyPunch');
    assert.equal(buf.length, 1);
    assert.equal(buf.peek(), 'jump');
  });
});

describe('PlayerInputController & Facing Intent', () => {
  it('enqueues edge-triggered presses only once per hold', () => {
    const ctrl = new PlayerInputController(6);
    const press = { ...createEmptyRawInput(), lightPunch: true };

    ctrl.sample(press, 1);
    ctrl.sample(press, 1);
    ctrl.sample(press, 1);

    assert.equal(ctrl.buffer.length, 1);
    assert.equal(ctrl.buffer.peek(), 'lightPunch');
  });

  it('translates left/right relative to fighter facing (back = guard)', () => {
    const leftHeld = { ...createEmptyRawInput(), left: true };
    const rightHeld = { ...createEmptyRawInput(), right: true };

    // Facing right (+1): left is back (guard), right is forward
    const p1Left = toPlayerIntent(leftHeld, 1);
    assert.equal(p1Left.moveX, -1);
    assert.equal(p1Left.back, true);
    assert.equal(p1Left.guardHeld, true);

    // Facing left (-1): right is back (guard), left is forward
    const p2Right = toPlayerIntent(rightHeld, -1);
    assert.equal(p2Right.moveX, 1);
    assert.equal(p2Right.back, true);
    assert.equal(p2Right.forward, false);
    assert.equal(p2Right.guardHeld, true);
  });

  it('handles gamepad axes deadzone and standard button mapping', () => {
    const fakePad = {
      connected: true,
      axes: [GAMEPAD_DEADZONE * 0.5, -0.8], // X inside deadzone, Y up
      buttons: Array.from({ length: 16 }, (_, i) => ({
        pressed: i === 2 || i === 4, // X=lightPunch, LB=guard
        touched: false,
        value: i === 2 || i === 4 ? 1 : 0,
      })),
    } as unknown as Gamepad;

    const raw = pollStandardGamepad(fakePad);
    assert.equal(raw.left, false);
    assert.equal(raw.right, false);
    assert.equal(raw.up, true);
    assert.equal(raw.lightPunch, true);
    assert.equal(raw.guard, true);
  });
});
