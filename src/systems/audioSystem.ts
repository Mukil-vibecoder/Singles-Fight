import type { AttackType } from './types.ts';

/**
 * Procedural Web Audio synthesizer with a short tiled-bathroom impulse reverb.
 * Requires zero external audio assets and degrades gracefully in headless environments.
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private reverbNode: ConvolverNode | null = null;
  private masterGain: GainNode | null = null;
  muted = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      // Short tiled-room echo impulse response
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createBathroomImpulse(this.ctx, 0.52, 2.8);
      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.24;
      this.reverbNode.connect(wetGain);
      wetGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 0.6;
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createBathroomImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        channel[i] = (Math.random() * 2 - 1) * env * 0.65;
      }
    }
    return impulse;
  }

  private route(node: AudioNode, sendReverb = true): void {
    if (!this.masterGain) return;
    node.connect(this.masterGain);
    if (sendReverb && this.reverbNode) {
      node.connect(this.reverbNode);
    }
  }

  playWhoosh(attack: AttackType): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const startFreq = attack === 'lightPunch' ? 1150 : attack === 'kick' ? 680 : 520;
    const endFreq = attack === 'lightPunch' ? 420 : 190;
    const dur = attack === 'lightPunch' ? 0.09 : attack === 'kick' ? 0.16 : 0.19;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(attack === 'lightPunch' ? 0.12 : 0.2, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    this.route(gain, true);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playHit(attack: AttackType, isKO = false): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Sub punch body thud
    const osc = this.ctx.createOscillator();
    osc.type = isKO ? 'sawtooth' : 'triangle';
    const startPitch = isKO ? 185 : attack === 'heavyPunch' ? 155 : attack === 'kick' ? 135 : 195;
    osc.frequency.setValueAtTime(startPitch, now);
    osc.frequency.exponentialRampToValueAtTime(isKO ? 28 : 42, now + (isKO ? 0.48 : 0.14));

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(isKO ? 0.65 : attack === 'heavyPunch' ? 0.5 : 0.36, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (isKO ? 0.52 : 0.16));

    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(isKO ? 650 : 900, now);

    osc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    this.route(bodyGain, true);
    osc.start(now);
    osc.stop(now + (isKO ? 0.56 : 0.18));

    // Wet slap transient crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const snapFilter = this.ctx.createBiquadFilter();
    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(attack === 'lightPunch' ? 2100 : 1450, now);
    snapFilter.Q.value = 0.8;

    const snapGain = this.ctx.createGain();
    snapGain.gain.setValueAtTime(isKO ? 0.55 : attack === 'heavyPunch' ? 0.44 : 0.28, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + (isKO ? 0.22 : 0.085));

    noise.connect(snapFilter);
    snapFilter.connect(snapGain);
    this.route(snapGain, true);
    noise.start(now);
    noise.stop(now + 0.25);
  }

  playBlock(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.08);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 820;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(filter);
    filter.connect(gain);
    this.route(gain, true);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playRoundBell(double = false): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const strikes = double ? [0, 0.19] : [0];
    for (const offset of strikes) {
      const t = now + offset;
      // Classic metallic school bell chime harmonics
      const freqs = [880, 1340, 2110];
      freqs.forEach((freq, i) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.14 / (i + 1), t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (double ? 0.55 : 0.72));
        osc.connect(gain);
        this.route(gain, true);
        osc.start(t);
        osc.stop(t + 0.78);
      });
    }
  }
}
