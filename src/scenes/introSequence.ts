import * as THREE from 'three';
import { ROSTER, SHARED_ANIMATION_PATHS } from '../config/roster.ts';
import { getCharacterConfig } from '../data/characters.ts';
import { type CharacterLoader } from '../entities/characterLoader.ts';
import { upgradeCharacterMaterials } from '../entities/materialUpgrader.ts';
import {
  buildCanonicalBoneMap,
  retargetAnimationClip,
} from '../systems/animationRetargeter.ts';

export interface IntroFrameState {
  active: boolean;
  finished: boolean;
  caption: string;
  subCaption: string;
  logoSlam: boolean;
  simplified: boolean;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  camFov: number;
  shake: number;
  beatTriggered: boolean;
  logoTriggered: boolean;
}

const ARENA_FLYTHROUGH_SEC = 4.6;
const PER_CHARACTER_SEC = 1.65;
const LOGO_SLAM_SEC = 2.0;

/**
 * Skippable ~16.5s cinematic intro:
 * - Dolly -> crane -> push-in across the sunlit South Indian bathroom arena
 * - Sequential roster lineup loading ONE model at a time, reusing shared idle clip,
 *   and disposing each model cleanly before the next (zero memory bloat!)
 * - Ends on the SINGLES graffiti logo slam
 * - Auto-simplifies effects if FPS drops below 30
 */
export class IntroSequence {
  readonly group = new THREE.Group();
  private readonly loader: CharacterLoader;
  private active = false;
  private elapsed = 0;
  private currentIdx = -1;
  private loadedIdx = -1;
  private loadingIdx = -1;
  private showcaseModel: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private lastBeatIdx = -1;
  private logoFired = false;
  private simplified = false;
  private token = 0;

  private readonly state: IntroFrameState = {
    active: false,
    finished: false,
    caption: '',
    subCaption: '',
    logoSlam: false,
    simplified: false,
    camPos: new THREE.Vector3(-4.2, 1.8, 6.2),
    camLook: new THREE.Vector3(0, 1.4, -0.5),
    camFov: 44,
    shake: 0,
    beatTriggered: false,
    logoTriggered: false,
  };

  constructor(loader: CharacterLoader) {
    this.loader = loader;
    this.group.visible = false;
  }

  start(): void {
    this.disposeShowcase();
    this.token += 1;
    this.active = true;
    this.elapsed = 0;
    this.currentIdx = -1;
    this.loadedIdx = -1;
    this.loadingIdx = -1;
    this.lastBeatIdx = -1;
    this.logoFired = false;
    this.simplified = false;
    this.group.visible = true;
    this.state.active = true;
    this.state.finished = false;
    this.state.logoSlam = false;
    this.state.caption = '';
    this.state.subCaption = '';
  }

  stop(): void {
    this.token += 1;
    this.active = false;
    this.group.visible = false;
    this.state.active = false;
    this.state.logoSlam = false;
    this.disposeShowcase();
    // Do NOT evict/dispose model cache here — goToTitle() runs immediately after stop()
    // and will reuse any in-flight remy.glb / fighter downloads safely!
  }

  private disposeShowcase(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    if (this.showcaseModel) {
      this.group.remove(this.showcaseModel);
      // Do NOT dispose shared BufferGeometries/Textures owned by SkeletonUtils.clone template
      this.showcaseModel = null;
    }
  }

  private async showCharacter(idx: number): Promise<void> {
    if (idx < 0 || idx >= ROSTER.length || this.loadingIdx === idx || this.loadedIdx === idx) return;
    const myToken = this.token;
    this.loadingIdx = idx;

    const cfg = ROSTER[idx];
    const asset = await this.loader.loadCharacter(getCharacterConfig(cfg.id));
    if (myToken !== this.token || !this.active) {
      return;
    }

    // Dispose previous showcase model immediately so only ONE lineup model stays in memory!
    this.disposeShowcase();
    await this.loader.releaseUnusedModels([cfg.modelPath]);

    if (!asset) {
      this.loadedIdx = idx;
      this.loadingIdx = -1;
      return;
    }

    upgradeCharacterMaterials(asset.scene, cfg.materials);
    // Wrap normalized scene inside a holder so normalizeCharacterScene()'s offsetY is preserved!
    const holder = new THREE.Group();
    holder.rotation.y = 0.25;
    holder.add(asset.scene);
    this.group.add(holder);
    this.showcaseModel = holder;

    // Reuse shared idle boxing clip
    const rawIdle = await this.loader.loadAnimationClip(SHARED_ANIMATION_PATHS.idle);
    if (myToken !== this.token || !this.active) return;

    if (rawIdle) {
      this.mixer = new THREE.AnimationMixer(asset.scene);
      const boneMap = buildCanonicalBoneMap(asset.scene, cfg.boneMapOverrides);
      const retargeted = retargetAnimationClip(rawIdle, boneMap, {
        name: 'introIdle',
        stripRootMotionXZ: true,
      });
      if (retargeted.mappedTracks > 0) {
        this.mixer.clipAction(retargeted.clip).play();
      }
      // Re-ground after first animation frame evaluates so feet stay flush on the floor
      this.mixer.update(0.016);
      holder.updateMatrixWorld(true);
      const animBox = new THREE.Box3().setFromObject(holder);
      if (!animBox.isEmpty() && Math.abs(animBox.min.y) > 0.02) {
        holder.position.y -= animBox.min.y;
      }
    }

    this.loadedIdx = idx;
    this.loadingIdx = -1;
  }

  step(dt: number, currentFps: number): IntroFrameState {
    this.state.beatTriggered = false;
    this.state.logoTriggered = false;

    if (!this.active) return this.state;

    // Automatic performance guard if FPS dips below 30
    if (this.elapsed > 1.0 && currentFps > 0 && currentFps < 30 && !this.simplified) {
      this.simplified = true;
      this.state.simplified = true;
    }

    this.elapsed += dt;
    if (this.mixer) this.mixer.update(dt);

    const lineupEnd = ARENA_FLYTHROUGH_SEC + ROSTER.length * PER_CHARACTER_SEC;
    const totalDur = lineupEnd + LOGO_SLAM_SEC;

    if (this.elapsed >= totalDur) {
      this.state.finished = true;
      this.stop();
      return this.state;
    }

    // 1. Slow dolly -> crane -> push-in across sunlit bathroom arena
    if (this.elapsed < ARENA_FLYTHROUGH_SEC) {
      const t = this.elapsed / ARENA_FLYTHROUGH_SEC;
      const ease = t * t * (3 - 2 * t);
      this.state.caption = '';
      this.state.subCaption = '';
      this.state.logoSlam = false;
      this.state.camPos.set(
        THREE.MathUtils.lerp(-4.6, 3.6, ease),
        THREE.MathUtils.lerp(2.75, 1.35, ease) + Math.sin(t * Math.PI) * 0.45,
        THREE.MathUtils.lerp(5.8, 7.6, Math.sin(t * Math.PI * 0.5)),
      );
      this.state.camLook.set(THREE.MathUtils.lerp(-1.2, 0.4, ease), 1.35, -0.9);
      this.state.camFov = THREE.MathUtils.lerp(48, 38, ease);
      this.state.shake = 0;

      // Preload first roster fighter near the end of flythrough
      if (this.elapsed > ARENA_FLYTHROUGH_SEC - 1.2 && this.loadingIdx === -1 && this.loadedIdx === -1) {
        void this.showCharacter(0);
      }
      return this.state;
    }

    // 2. Roster lineup showcase (quick cut / orbit per character)
    if (this.elapsed < lineupEnd) {
      const rel = this.elapsed - ARENA_FLYTHROUGH_SEC;
      const idx = Math.min(ROSTER.length - 1, Math.floor(rel / PER_CHARACTER_SEC));
      const localT = (rel - idx * PER_CHARACTER_SEC) / PER_CHARACTER_SEC;

      if (idx !== this.currentIdx) {
        this.currentIdx = idx;
        void this.showCharacter(idx);
      }
      if (idx !== this.lastBeatIdx) {
        this.lastBeatIdx = idx;
        this.state.beatTriggered = true;
        this.state.shake = this.simplified ? 0 : 0.16;
      }

      const cfg = ROSTER[idx];
      this.state.caption = cfg.displayName.toUpperCase();
      this.state.subCaption = `SPD ${cfg.stats.speed} · PWR ${cfg.stats.power} · DEF ${cfg.stats.defense}`;
      this.state.logoSlam = false;

      const angle = (idx % 2 === 0 ? -0.45 : 0.45) + (localT - 0.5) * 0.65;
      const dist = THREE.MathUtils.lerp(3.25, 2.55, localT);
      this.state.camPos.set(Math.sin(angle) * dist, 1.32 + Math.sin(localT * Math.PI) * 0.12, Math.cos(angle) * dist);
      this.state.camLook.set(0, 1.28, 0);
      this.state.camFov = 35;
      this.state.shake = Math.max(0, this.state.shake - dt * 0.7);
      return this.state;
    }

    // 3. Final SINGLES logo slam
    this.state.logoSlam = true;
    this.state.caption = '';
    this.state.subCaption = '';
    if (!this.logoFired) {
      this.logoFired = true;
      this.state.logoTriggered = true;
      this.state.shake = this.simplified ? 0 : 0.28;
    }
    this.state.camPos.set(0, 1.75, 7.6);
    this.state.camLook.set(0, 1.25, 0);
    this.state.camFov = 40;
    this.state.shake = Math.max(0, this.state.shake - dt * 0.9);
    return this.state;
  }
}
