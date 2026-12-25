import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CameraSystem } from '../src/systems/cameraSystem.ts';

describe('CameraSystem', () => {
  it('tracks fighter midpoint and zooms out as fighters separate', () => {
    const cam = new CameraSystem();
    for (let i = 0; i < 120; i++) cam.step(-0.6, 0, 0.6, 0, 'fighting');
    const closeZ = cam.state.posZ;

    for (let i = 0; i < 120; i++) cam.step(-4.0, 0, 4.0, 0, 'fighting');
    const wideZ = cam.state.posZ;

    assert.ok(wideZ > closeZ, `Expected wideZ (${wideZ}) > closeZ (${closeZ})`);

    // Track shifted midpoint right
    for (let i = 0; i < 120; i++) cam.step(1.5, 0, 3.5, 0, 'fighting');
    assert.ok(cam.state.lookX > 1.5);
  });

  it('punches zoom in on impact and decays shake smoothly', () => {
    const cam = new CameraSystem();
    for (let i = 0; i < 90; i++) cam.step(-1, 0, 1, 0, 'fighting');
    const baseZ = cam.state.posZ;
    const baseFov = cam.state.fov;

    cam.triggerImpact(0, 1.2, 1.8, 0.5);
    for (let i = 0; i < 6; i++) cam.step(-1, 0, 1, 0, 'fighting');

    assert.ok(cam.state.posZ < baseZ, 'Camera should dolly closer on hit');
    assert.ok(cam.state.fov < baseFov, 'FOV should tighten slightly on hit');

    // Decay over 2 seconds
    for (let i = 0; i < 120; i++) cam.step(-1, 0, 1, 0, 'fighting');
    assert.ok(Math.abs(cam.state.shakeOffsetX) < 0.001);
  });
});
