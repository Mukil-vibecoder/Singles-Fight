import * as THREE from 'three';
import { ROSTER, SHARED_ANIMATION_PATHS } from '../config/roster.ts';
import { getCharacterConfig } from '../data/characters.ts';
import {
  CharacterLoader,
  disposeObject3DResources,
} from '../entities/characterLoader.ts';
import {
  upgradeCharacterMaterials,
  type UpgradedMaterialRecord,
} from '../entities/materialUpgrader.ts';
import {
  buildCanonicalBoneMap,
  retargetAnimationClip,
} from '../systems/animationRetargeter.ts';

export interface ShopPreviewCallbacks {
  onLoadingChange?(loading: boolean): void;
  onMovePlayed?(move: 'punch' | 'kick'): void;
}

/**
 * Standalone lightweight 3D turntable scene for the Shop Character Preview page.
 * - Separate WebGLRenderer (does NOT render the bathroom arena)
 * - Completely pauses its animation loop when closed
 * - Auto-rotates on a round pedestal; drag rotates and resumes after 2.2s
 * - Wheel & touch pinch zoom clamped to [2.1, 4.6]
 * - Locked characters render darkened/silhouette until purchased
 * - Lazy loads selected model, preloads ONLY prev & next, disposes everything else
 */
export class ShopPreview {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: ShopPreviewCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly turntable = new THREE.Group();
  private readonly loader: CharacterLoader;

  private active = false;
  private rafId: number | null = null;
  private lastMs = 0;

  private currentId = ROSTER[0].id;
  private isLocked = false;
  private loadToken = 0;
  private revealFlash = 0;

  private currentModel: THREE.Group | null = null;
  private matRecords: UpgradedMaterialRecord[] = [];
  private baseColors: THREE.Color[] = [];
  private mixer: THREE.AnimationMixer | null = null;
  private idleAction: THREE.AnimationAction | null = null;
  private punchAction: THREE.AnimationAction | null = null;
  private kickAction: THREE.AnimationAction | null = null;
  private activeMoveAction: THREE.AnimationAction | null = null;

  // Controls
  private yaw = 0.25;
  private targetZoom = 3.25;
  private currentZoom = 3.25;
  private isDragging = false;
  private lastPointerX = 0;
  private resumeAutoAtMs = 0;
  private lastPinchDist: number | null = null;

  private readonly onResizeBound: () => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onTouchMoveBound: (e: TouchEvent) => void;
  private readonly onTouchEndBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: ShopPreviewCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 16 / 10, 0.1, 30);
    this.camera.position.set(0, 1.28, this.currentZoom);
    this.camera.lookAt(0, 0.94, 0);

    // Matching soft game-style 3-point lighting
    const hemi = new THREE.HemisphereLight(0x9dc9c3, 0x241d18, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffd7a3, 2.3);
    key.position.set(2.8, 3.8, 3.2);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x52e0d4, 1.4);
    rim.position.set(-3.2, 2.2, -2.5);
    this.scene.add(rim);

    const warmBack = new THREE.PointLight(0xff6b1a, 6.5, 10);
    warmBack.position.set(0, 2.0, -2.4);
    this.scene.add(warmBack);

    // Round turntable pedestal in brand colors
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.02, 0.16, 40),
      new THREE.MeshStandardMaterial({ color: 0x161f21, roughness: 0.42, metalness: 0.55 }),
    );
    pedBase.position.y = -0.08;
    this.turntable.add(pedBase);

    const pedTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.84, 0.02, 40),
      new THREE.MeshStandardMaterial({ color: 0x223032, roughness: 0.35, metalness: 0.25 }),
    );
    pedTop.position.y = 0.005;
    this.turntable.add(pedTop);

    const neonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.022, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xff6b1a }),
    );
    neonRing.rotation.x = Math.PI * 0.5;
    neonRing.position.y = 0.015;
    this.turntable.add(neonRing);

    const creamRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.01, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xfff4dc, transparent: true, opacity: 0.55 }),
    );
    creamRing.rotation.x = Math.PI * 0.5;
    creamRing.position.y = 0.016;
    this.turntable.add(creamRing);

    this.scene.add(this.turntable);

    this.loader = new CharacterLoader(this.renderer);

    this.onResizeBound = () => this.resize();
    this.onPointerDownBound = (e: PointerEvent) => {
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.resumeAutoAtMs = performance.now() + 2200;
    };
    this.onPointerMoveBound = (e: PointerEvent) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.yaw += dx * 0.012;
      this.resumeAutoAtMs = performance.now() + 2200;
    };
    this.onPointerUpBound = () => {
      this.isDragging = false;
      this.resumeAutoAtMs = performance.now() + 2200;
    };
    this.onWheelBound = (e: WheelEvent) => {
      e.preventDefault();
      this.targetZoom = Math.max(2.1, Math.min(4.6, this.targetZoom + e.deltaY * 0.0022));
    };
    this.onTouchMoveBound = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (this.lastPinchDist !== null) {
          this.targetZoom = Math.max(
            2.1,
            Math.min(4.6, this.targetZoom - (dist - this.lastPinchDist) * 0.01),
          );
        }
        this.lastPinchDist = dist;
      }
    };
    this.onTouchEndBound = () => {
      this.lastPinchDist = null;
    };
  }

  open(characterId: string, locked: boolean): void {
    if (!this.active) {
      this.active = true;
      this.resize();
      window.addEventListener('resize', this.onResizeBound);
      this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
      window.addEventListener('pointermove', this.onPointerMoveBound);
      window.addEventListener('pointerup', this.onPointerUpBound);
      this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
      this.canvas.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
      this.canvas.addEventListener('touchend', this.onTouchEndBound);

      this.lastMs = performance.now();
      const loop = (now: number) => {
        if (!this.active) return;
        this.rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - this.lastMs) / 1000);
        this.lastMs = now;
        this.tick(now, dt);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    void this.showCharacter(characterId, locked);
  }

  close(): void {
    if (!this.active) return;
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResizeBound);
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('touchmove', this.onTouchMoveBound);
    this.canvas.removeEventListener('touchend', this.onTouchEndBound);
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const w = Math.max(120, parent?.clientWidth ?? 640);
    const h = Math.max(180, parent?.clientHeight ?? 360);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  async showCharacter(characterId: string, locked: boolean): Promise<void> {
    const sameChar = characterId === this.currentId && this.currentModel !== null;
    this.currentId = characterId;
    this.isLocked = locked;

    if (sameChar) {
      this.applyLockAppearance();
      return;
    }

    const token = ++this.loadToken;
    this.callbacks.onLoadingChange?.(true);
    this.clearCurrentModel();

    const cfg = getCharacterConfig(characterId);
    const asset = await this.loader.loadCharacter(cfg);
    if (token !== this.loadToken || !this.active) {
      if (asset) disposeObject3DResources(asset.scene);
      return;
    }

    if (asset) {
      this.matRecords = upgradeCharacterMaterials(asset.scene, cfg.materials);
      this.baseColors = this.matRecords.map((r) => r.material.color.clone());
      this.currentModel = asset.scene;
      this.turntable.add(asset.scene);
      this.applyLockAppearance();

      // Setup idle + preview punch/kick clips
      const boneMap = buildCanonicalBoneMap(asset.scene, cfg.boneMapOverrides);
      this.mixer = new THREE.AnimationMixer(asset.scene);
      this.mixer.addEventListener('finished', () => {
        if (this.activeMoveAction && this.idleAction) {
          this.activeMoveAction.crossFadeTo(this.idleAction, 0.16, false);
          this.idleAction.reset().play();
          this.activeMoveAction = null;
        }
      });

      const [rawIdle, rawPunch, rawKick] = await Promise.all([
        this.loader.loadAnimationClip(SHARED_ANIMATION_PATHS.idle),
        this.loader.loadAnimationClip(SHARED_ANIMATION_PATHS.lightPunch),
        this.loader.loadAnimationClip(SHARED_ANIMATION_PATHS.kick),
      ]);
      if (token !== this.loadToken || !this.active) return;

      if (rawIdle) {
        const ret = retargetAnimationClip(rawIdle, boneMap, {
          name: 'shopIdle',
          stripRootMotionXZ: true,
        });
        if (ret.mappedTracks > 0) {
          this.idleAction = this.mixer.clipAction(ret.clip);
          this.idleAction.setLoop(THREE.LoopRepeat, Infinity).play();
        }
      }
      if (rawPunch) {
        const ret = retargetAnimationClip(rawPunch, boneMap, {
          name: 'shopPunch',
          stripRootMotionXZ: true,
        });
        if (ret.mappedTracks > 0) {
          this.punchAction = this.mixer.clipAction(ret.clip);
          this.punchAction.setLoop(THREE.LoopOnce, 1);
          this.punchAction.clampWhenFinished = true;
        }
      }
      if (rawKick) {
        const ret = retargetAnimationClip(rawKick, boneMap, {
          name: 'shopKick',
          stripRootMotionXZ: true,
        });
        if (ret.mappedTracks > 0) {
          this.kickAction = this.mixer.clipAction(ret.clip);
          this.kickAction.setLoop(THREE.LoopOnce, 1);
          this.kickAction.clampWhenFinished = true;
        }
      }
    }

    this.callbacks.onLoadingChange?.(false);

    // Preload ONLY prev & next neighbors and dispose everything else!
    const idx = ROSTER.findIndex((c) => c.id === characterId);
    const prev = ROSTER[(idx - 1 + ROSTER.length) % ROSTER.length];
    const next = ROSTER[(idx + 1) % ROSTER.length];
    const keepPaths = [cfg.modelPath, prev.modelPath, next.modelPath];

    void this.loader.releaseUnusedModels(keepPaths).then(() => {
      if (token !== this.loadToken || !this.active) return;
      void this.loader.loadCharacter(getCharacterConfig(prev.id));
      void this.loader.loadCharacter(getCharacterConfig(next.id));
    });
  }

  /**
   * Triggers unlocked reveal flash + celebratory strike pose immediately after buying.
   */
  triggerUnlockReveal(): void {
    this.isLocked = false;
    this.revealFlash = 1.0;
    this.applyLockAppearance();
    this.playPreviewMove('kick');
  }

  playPreviewMove(move: 'punch' | 'kick'): void {
    const action = move === 'punch' ? this.punchAction : this.kickAction;
    if (!action || !this.mixer) return;
    if (this.idleAction) this.idleAction.fadeOut(0.12);
    if (this.activeMoveAction && this.activeMoveAction !== action) {
      this.activeMoveAction.fadeOut(0.1);
    }
    action.reset().setEffectiveWeight(1).fadeIn(0.1).play();
    this.activeMoveAction = action;
    this.callbacks.onMovePlayed?.(move);
  }

  private applyLockAppearance(): void {
    for (let i = 0; i < this.matRecords.length; i++) {
      const rec = this.matRecords[i];
      const base = this.baseColors[i];
      if (this.isLocked) {
        // Darkened dramatic silhouette while keeping readable form
        rec.material.color.copy(base).multiplyScalar(0.16);
        rec.material.emissive.setHex(0x0b1214);
        rec.material.emissiveIntensity = 0.25;
      } else {
        rec.material.color.copy(base);
        rec.material.emissive.copy(rec.baseEmissive);
        rec.material.emissiveIntensity = 0;
      }
    }
  }

  private clearCurrentModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.idleAction = null;
    this.punchAction = null;
    this.kickAction = null;
    this.activeMoveAction = null;
    if (this.currentModel) {
      this.turntable.remove(this.currentModel);
      disposeObject3DResources(this.currentModel);
      this.currentModel = null;
    }
    this.matRecords = [];
    this.baseColors = [];
  }

  private tick(nowMs: number, dt: number): void {
    if (!this.isDragging && nowMs >= this.resumeAutoAtMs) {
      this.yaw += dt * 0.42;
    }
    this.turntable.rotation.y = this.yaw;

    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, dt * 10);
    this.camera.position.set(0, 1.24 + (this.currentZoom - 3.25) * 0.14, this.currentZoom);
    this.camera.lookAt(0, 0.94, 0);

    if (this.mixer) this.mixer.update(dt);

    if (this.revealFlash > 0) {
      this.revealFlash = Math.max(0, this.revealFlash - dt * 2.2);
      for (const rec of this.matRecords) {
        rec.material.emissive.setHex(0xffb866);
        rec.material.emissiveIntensity = this.revealFlash * 0.85;
      }
      if (this.revealFlash === 0) {
        this.applyLockAppearance();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.close();
    this.clearCurrentModel();
    this.loader.dispose();
    this.renderer.dispose();
  }
}
