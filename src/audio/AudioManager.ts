import { assetUrl } from '../utils/assetUrl.ts';

export type SoundEvent =
  | 'lightPunch'
  | 'heavyPunch'
  | 'kick'
  | 'block'
  | 'hitLanded'
  | 'whoosh'
  | 'hitStopImpact'
  | 'ko'
  | 'roundStartBell'
  | 'roundEnd'
  | 'menuHover'
  | 'menuClick'
  | 'chillarEarned'
  | 'purchase'
  | 'victoryCheer'
  | 'introBeat'
  | 'logoSlam';

export interface VolumeSettings {
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}

const ALL_EVENTS: ReadonlyArray<SoundEvent> = [
  'lightPunch',
  'heavyPunch',
  'kick',
  'block',
  'hitLanded',
  'whoosh',
  'hitStopImpact',
  'ko',
  'roundStartBell',
  'roundEnd',
  'menuHover',
  'menuClick',
  'chillarEarned',
  'purchase',
  'victoryCheer',
  'introBeat',
  'logoSlam',
];

/**
 * Full Web Audio API manager with master/music/SFX volume buses, mute toggle,
 * tiled-bathroom convolution reverb, 2–3 randomized variants + pitch jitter per event,
 * optional /assets/audio/<event>.ogg override loading, and looping menu music hook.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private readonly oggBuffers = new Map<SoundEvent, AudioBuffer>();
  private oggProbed = false;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicBuffer: AudioBuffer | null = null;
  private musicRequested = false;

  volumes: VolumeSettings = {
    masterVolume: 0.85,
    musicVolume: 0.45,
    sfxVolume: 0.85,
    muted: false,
  };

  get muted(): boolean {
    return this.volumes.muted;
  }

  setVolumes(partial: Partial<VolumeSettings>): void {
    this.volumes = { ...this.volumes, ...partial };
    this.applyGains();
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(
      this.volumes.muted ? 0 : Math.max(0, Math.min(1, this.volumes.masterVolume)),
      now,
      0.02,
    );
    this.musicGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.volumes.musicVolume)), now, 0.04);
    this.sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.volumes.sfxVolume)), now, 0.02);
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.masterGain.connect(this.ctx.destination);
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);

      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createBathroomImpulse(this.ctx, 0.48, 2.7);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.22;
      this.reverbNode.connect(wet);
      wet.connect(this.sfxGain);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.applyGains();

      if (!this.oggProbed) {
        this.oggProbed = true;
        void this.probeOptionalOggFiles();
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (this.musicRequested && !this.musicSource && this.musicBuffer) {
      this.startMenuMusicLoop();
    }
  }

  toggleMute(): boolean {
    this.setVolumes({ muted: !this.volumes.muted });
    return this.volumes.muted;
  }

  private async probeOptionalOggFiles(): Promise<void> {
    if (!this.ctx) return;
    // Try loading optional real .ogg assets; silently keep procedural synthesis when absent.
    await Promise.all(
      ALL_EVENTS.map(async (ev) => {
        try {
          const url = assetUrl(`assets/audio/${ev}.ogg`);
          const res = await fetch(url);
          if (!res.ok) return;
          const ct = res.headers.get('content-type') ?? '';
          if (ct.includes('text/html')) return;
          const ab = await res.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(ab);
          this.oggBuffers.set(ev, decoded);
        } catch {
          // Optional file absent — procedural fallback handles it seamlessly
        }
      }),
    );

    // Optional looping menu music track hook
    try {
      const res = await fetch(assetUrl('assets/audio/menu_music.ogg'));
      if (res.ok && !(res.headers.get('content-type') ?? '').includes('text/html') && this.ctx) {
        const ab = await res.arrayBuffer();
        this.musicBuffer = await this.ctx.decodeAudioData(ab);
        if (this.musicRequested && !this.musicSource) {
          this.startMenuMusicLoop();
        }
      }
    } catch {
      // No menu music file required yet
    }
  }

  startMenuMusic(): void {
    this.musicRequested = true;
    if (this.ctx && this.musicBuffer && !this.musicSource) {
      this.startMenuMusicLoop();
    }
  }

  stopMenuMusic(): void {
    this.musicRequested = false;
    if (this.musicSource) {
      try {
        this.musicSource.stop();
      } catch {
        // already stopped
      }
      this.musicSource = null;
    }
  }

  private startMenuMusicLoop(): void {
    if (!this.ctx || !this.musicGain || !this.musicBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    src.connect(this.musicGain);
    src.start(0);
    this.musicSource = src;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.8);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private createBathroomImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay) * 0.65;
      }
    }
    return impulse;
  }

  private route(node: AudioNode, sendReverb = true): void {
    if (!this.sfxGain) return;
    node.connect(this.sfxGain);
    if (sendReverb && this.reverbNode) node.connect(this.reverbNode);
  }

  private jitter(base: number, spread = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  private pickVariant(count = 3): number {
    return Math.floor(Math.random() * count);
  }

  /**
   * Plays an event from /assets/audio/<event>.ogg if loaded, otherwise synthesizes
   * a randomized procedural variant with pitch jitter.
   */
  play(event: SoundEvent): void {
    if (!this.ctx || this.volumes.muted || !this.sfxGain) return;

    const ogg = this.oggBuffers.get(event);
    if (ogg) {
      const src = this.ctx.createBufferSource();
      src.buffer = ogg;
      src.playbackRate.value = this.jitter(1.0, 0.06);
      this.route(src, true);
      src.start(0);
      return;
    }

    const now = this.ctx.currentTime;
    const v = this.pickVariant(3);

    switch (event) {
      case 'whoosh':
        this.synthSweepNoise(now, this.jitter([980, 760, 620][v]), 240, 0.11, 0.14);
        break;
      case 'lightPunch':
        this.synthThump(now, this.jitter([185, 205, 172][v]), 52, 0.11, 0.34);
        this.synthSweepNoise(now, this.jitter(2000), 900, 0.06, 0.2);
        break;
      case 'heavyPunch':
        this.synthThump(now, this.jitter([145, 160, 132][v]), 36, 0.19, 0.52);
        this.synthSweepNoise(now, this.jitter(1450), 420, 0.11, 0.38);
        break;
      case 'kick':
        this.synthThump(now, this.jitter([130, 118, 142][v]), 38, 0.17, 0.46);
        this.synthSweepNoise(now, this.jitter(1200), 340, 0.1, 0.32);
        break;
      case 'hitLanded':
        this.synthSweepNoise(now, this.jitter([1900, 1600, 2200][v]), 750, 0.065, 0.26);
        break;
      case 'hitStopImpact':
        this.synthThump(now, this.jitter(105), 26, 0.22, 0.42);
        break;
      case 'block':
        this.synthTone(now, 'square', this.jitter([255, 225, 280][v]), 95, 0.09, 0.18, 800);
        break;
      case 'ko':
        this.synthThump(now, 175, 24, 0.58, 0.72);
        this.synthSweepNoise(now, 1500, 210, 0.32, 0.5);
        break;
      case 'roundStartBell':
        this.synthBell(now, 1);
        break;
      case 'roundEnd':
        this.synthBell(now, 2);
        break;
      case 'menuHover':
        this.synthTone(now, 'sine', this.jitter([520, 560, 495][v]), 640, 0.045, 0.07);
        break;
      case 'menuClick':
        this.synthTone(now, 'triangle', this.jitter([680, 740, 630][v]), 320, 0.075, 0.16);
        break;
      case 'chillarEarned':
        this.synthTone(now, 'triangle', this.jitter(880), 1180, 0.11, 0.16);
        this.synthTone(now + 0.08, 'triangle', this.jitter(1320), 1760, 0.18, 0.18);
        break;
      case 'purchase':
        this.synthTone(now, 'sine', 660, 880, 0.09, 0.18);
        this.synthTone(now + 0.08, 'sine', 990, 1320, 0.16, 0.2);
        break;
      case 'victoryCheer':
        this.synthCheer(now);
        break;
      case 'introBeat':
        this.synthThump(now, 92, 32, 0.28, 0.48);
        break;
      case 'logoSlam':
        this.synthThump(now, 160, 24, 0.52, 0.65);
        this.synthSweepNoise(now, 1100, 160, 0.28, 0.38);
        break;
    }
  }

  private synthThump(now: number, f0: number, f1: number, dur: number, peak: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(g);
    this.route(g, true);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private synthSweepNoise(now: number, f0: number, f1: number, dur: number, peak: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(f0, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, f1), now + dur);
    filter.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    this.route(g, true);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  private synthTone(
    now: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    peak: number,
    lp?: number,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    if (lp) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lp;
      osc.connect(filter);
      filter.connect(g);
    } else {
      osc.connect(g);
    }
    this.route(g, false);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private synthBell(now: number, strikes: number): void {
    if (!this.ctx) return;
    for (let s = 0; s < strikes; s++) {
      const t = now + s * 0.2;
      for (const [i, freq] of [880, 1340, 2110].entries()) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.14 / (i + 1), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(g);
        this.route(g, true);
        osc.start(t);
        osc.stop(t + 0.7);
      }
    }
  }

  private synthCheer(now: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now);
    filter.frequency.linearRampToValueAtTime(980, now + 0.45);
    filter.frequency.linearRampToValueAtTime(520, now + 1.25);
    filter.Q.value = 0.7;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.35);

    src.connect(filter);
    filter.connect(g);
    this.route(g, true);
    src.start(now);
    src.stop(now + 1.4);
  }
}
