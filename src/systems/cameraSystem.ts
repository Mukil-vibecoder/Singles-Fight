import { FIXED_DT, type CameraPreset } from './types.ts';

export interface CameraState {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fov: number;
  roll: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
}

/**
 * Pure, deterministic cinematic 2.5D fighting camera with 5 presets:
 * - dynamic: Tekken-style midpoint follower, separation dolly, hit zoom-in
 * - side: crisp orthographic-feel side view for foot-sliding & hitbox inspection
 * - closeup: tight portrait view for inspecting skin/eye/hair materials & facial morphs
 * - low: dramatic low-angle silhouette framing
 * - wide: full South Indian bathroom arena & reflection showcase
 */
export class CameraSystem {
  readonly state: CameraState = {
    posX: 0,
    posY: 1.72,
    posZ: 7.4,
    lookX: 0,
    lookY: 1.25,
    lookZ: 0,
    fov: 38,
    roll: 0,
    shakeOffsetX: 0,
    shakeOffsetY: 0,
  };

  preset: CameraPreset = 'dynamic';

  private zoomImpulse = 0;
  private focusX = 0;
  private focusY = 1.25;
  private focusBlend = 0;
  private shakeIntensity = 0;
  private elapsed = 0;
  private koOrbit = 0;

  setPreset(preset: CameraPreset): void {
    this.preset = preset;
  }

  triggerImpact(hitX: number, hitY: number, zoomImpulse: number, shakeIntensity: number): void {
    this.zoomImpulse = Math.min(2.6, Math.max(this.zoomImpulse, zoomImpulse));
    this.shakeIntensity = Math.min(0.7, Math.max(this.shakeIntensity, shakeIntensity));
    this.focusX = hitX;
    this.focusY = hitY;
    this.focusBlend = Math.min(1, 0.35 + zoomImpulse * 0.25);
  }

  reset(): void {
    this.zoomImpulse = 0;
    this.focusBlend = 0;
    this.shakeIntensity = 0;
    this.koOrbit = 0;
    this.state.posX = 0;
    this.state.posY = 1.72;
    this.state.posZ = 7.4;
    this.state.lookX = 0;
    this.state.lookY = 1.25;
    this.state.lookZ = 0;
    this.state.fov = 38;
    this.state.roll = 0;
    this.state.shakeOffsetX = 0;
    this.state.shakeOffsetY = 0;
  }

  step(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    mode: 'title' | 'intro' | 'fighting' | 'ko' | 'matchOver',
    dt: number = FIXED_DT,
  ): CameraState {
    this.elapsed += dt;

    // Decay hit impulses
    this.zoomImpulse = Math.max(0, this.zoomImpulse - dt * 2.8);
    this.focusBlend = Math.max(0, this.focusBlend - dt * 2.4);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.1);

    const midX = (x0 + x1) * 0.5;
    const midY = Math.max(0, (y0 + y1) * 0.5);
    const sep = Math.abs(x1 - x0);

    // Base dynamic framing
    let targetX = Math.max(-2.35, Math.min(2.35, midX));
    let targetY = 1.62 + midY * 0.35;
    let targetZ = Math.max(5.85, Math.min(9.1, 4.9 + sep * 0.72));
    let targetLookX = midX;
    let targetLookY = 1.18 + midY * 0.38;
    let targetFov = 39;
    let targetRoll = 0;

    if (mode === 'title') {
      targetX = Math.sin(this.elapsed * 0.24) * 1.15 - 0.35;
      targetY = 1.85 + Math.sin(this.elapsed * 0.32) * 0.08;
      targetZ = 7.9 + Math.cos(this.elapsed * 0.2) * 0.3;
      targetLookX = 0.0;
      targetLookY = 1.32;
      targetFov = 41;
      targetRoll = Math.sin(this.elapsed * 0.18) * 0.012;
    } else if (this.preset === 'side') {
      targetX = midX;
      targetY = 1.25;
      targetZ = Math.max(6.8, Math.min(9.5, 5.4 + sep * 0.7));
      targetLookX = midX;
      targetLookY = 1.1;
      targetFov = 30;
      targetRoll = 0;
    } else if (this.preset === 'closeup') {
      targetX = midX;
      targetY = 1.56 + midY * 0.3;
      targetZ = Math.max(3.5, Math.min(5.2, 2.9 + sep * 0.55));
      targetLookX = midX;
      targetLookY = 1.44 + midY * 0.3;
      targetFov = 32;
      targetRoll = 0;
    } else if (this.preset === 'low') {
      targetX = Math.max(-2.2, Math.min(2.2, midX));
      targetY = 0.62;
      targetZ = Math.max(5.2, Math.min(8.2, 4.4 + sep * 0.66));
      targetLookX = midX;
      targetLookY = 1.36 + midY * 0.35;
      targetFov = 42;
      targetRoll = 0;
    } else if (this.preset === 'wide') {
      targetX = 0;
      targetY = 2.05;
      targetZ = 9.45;
      targetLookX = 0;
      targetLookY = 1.25;
      targetFov = 46;
      targetRoll = 0;
    } else if (mode === 'intro') {
      targetZ = 6.2;
      targetY = 1.48;
      targetLookY = 1.24;
      targetFov = 37;
    } else if (mode === 'ko' || mode === 'matchOver') {
      this.koOrbit = Math.min(1, this.koOrbit + dt * 1.2);
      targetZ = Math.max(4.6, targetZ - 1.55 * this.koOrbit);
      targetY = 1.15;
      targetLookY = 0.92;
      targetFov = 33.5;
      targetRoll = 0.032 * this.koOrbit * (x0 < x1 ? 1 : -1);
      targetX += Math.sin(this.elapsed * 0.5) * 0.25 * this.koOrbit;
    } else {
      this.koOrbit = Math.max(0, this.koOrbit - dt * 2.5);
    }

    // Apply impact zoom-in on dynamic & low presets
    if (this.preset === 'dynamic' || this.preset === 'low') {
      targetZ -= this.zoomImpulse * 0.85;
      targetFov -= this.zoomImpulse * 3.1;
      targetLookX = targetLookX * (1 - this.focusBlend * 0.35) + this.focusX * (this.focusBlend * 0.35);
      targetLookY = targetLookY * (1 - this.focusBlend * 0.35) + this.focusY * (this.focusBlend * 0.35);
    }

    // Subtle breathing drift on dynamic/title only
    if (mode === 'title' || this.preset === 'dynamic') {
      targetX += Math.sin(this.elapsed * 1.05) * 0.04;
      targetY += Math.cos(this.elapsed * 1.35) * 0.025;
    }

    const smooth = mode === 'fighting' && this.zoomImpulse > 0.2 ? 12.0 : 6.8;
    const alpha = 1 - Math.exp(-smooth * dt);

    this.state.posX += (targetX - this.state.posX) * alpha;
    this.state.posY += (targetY - this.state.posY) * alpha;
    this.state.posZ += (targetZ - this.state.posZ) * alpha;
    this.state.lookX += (targetLookX - this.state.lookX) * alpha;
    this.state.lookY += (targetLookY - this.state.lookY) * alpha;
    this.state.lookZ = 0;
    this.state.fov += (targetFov - this.state.fov) * alpha;
    this.state.roll += (targetRoll - this.state.roll) * alpha;

    if (this.shakeIntensity > 0.001 && this.preset !== 'side') {
      const mag = this.shakeIntensity * this.shakeIntensity * 0.42;
      this.state.shakeOffsetX = Math.sin(this.elapsed * 97.3) * mag;
      this.state.shakeOffsetY = Math.cos(this.elapsed * 131.7) * mag * 0.78;
    } else {
      this.state.shakeOffsetX = 0;
      this.state.shakeOffsetY = 0;
    }

    return this.state;
  }
}
