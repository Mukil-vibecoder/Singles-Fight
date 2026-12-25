import * as THREE from 'three';
import {
  ATTACK_DATA,
  WALK_FORWARD_SPEED,
  type AnimationClipKey,
  type Box2D,
  type DebugFlags,
  type FighterState,
  type FighterTelemetry,
} from '../systems/types.ts';
import {
  buildCanonicalBoneMap,
  CLIP_CROSSFADE_SECONDS,
  matchEmbeddedClipKey,
  ONE_SHOT_CLIPS,
  retargetAnimationClip,
  type CanonicalBoneName,
} from '../systems/animationRetargeter.ts';
import {
  computeBoneHitbox,
  computeBoneHurtboxes,
  sampleBonePositions2D,
} from '../systems/boneBoxes.ts';
import { computeHitbox, computeHurtbox, computePushbox } from '../systems/stateMachine.ts';
import {
  countSceneTriangles,
  type CharacterLoader,
  type LoadedCharacterAsset,
} from './characterLoader.ts';
import {
  MorphExpressionController,
  upgradeCharacterMaterials,
  type ExpressionName,
  type UpgradedMaterialRecord,
} from './materialUpgrader.ts';
import { SHARED_ANIMATION_PATHS } from '../data/characters.ts';
import type { Fighter } from './fighter.ts';

interface Pose {
  hipY: number;
  hipX: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headPitch: number;
  headYaw: number;
  lShoulderX: number;
  lShoulderZ: number;
  lElbowX: number;
  rShoulderX: number;
  rShoulderZ: number;
  rElbowX: number;
  lHipX: number;
  lHipZ: number;
  lKneeX: number;
  rHipX: number;
  rHipZ: number;
  rKneeX: number;
  rootRoll: number;
}

function defaultPose(): Pose {
  return {
    hipY: 0.91,
    hipX: 0,
    torsoPitch: 0.08,
    torsoYaw: -0.25,
    torsoRoll: 0,
    headPitch: -0.05,
    headYaw: 0.25,
    lShoulderX: -0.55,
    lShoulderZ: 0.16,
    lElbowX: -1.45,
    rShoulderX: -0.42,
    rShoulderZ: -0.2,
    rElbowX: -1.6,
    lHipX: -0.18,
    lHipZ: 0.04,
    lKneeX: 0.36,
    rHipX: 0.22,
    rHipZ: -0.04,
    rKneeX: 0.24,
    rootRoll: 0,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPose(out: Pose, target: Pose, t: number): void {
  const keys = Object.keys(out) as Array<keyof Pose>;
  for (const k of keys) out[k] = lerp(out[k], target[k], t);
}

/**
 * Unified FighterView supporting:
 * 1. Real rigged GLB models (DRACO/Meshopt/KTX2) with skeleton-retargeted GLB/FBX clips,
 *    cross-fades, MeshPhysicalMaterial upgrades, facial morph targets, and bone-attached boxes.
 * 2. Articulated procedural fallback fighter whenever a model .glb is missing or fails to load.
 * 3. Live debug toggles: wireframe, SkeletonHelper, and multi-segment hitbox/hurtbox wireframes.
 */
export class FighterView {
  readonly fighter: Fighter;
  readonly root = new THREE.Group();
  readonly debugGroup = new THREE.Group();

  private readonly facingPivot = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;

  // --- GLB rig state ---
  private glbRoot: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private boneMap: Partial<Record<CanonicalBoneName, THREE.Object3D>> = {};
  private actions = new Map<AnimationClipKey, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipKey: AnimationClipKey | null = null;
  private morphCtrl: MorphExpressionController | null = null;
  private upgradedMats: UpgradedMaterialRecord[] = [];
  private skeletonHelper: THREE.SkeletonHelper | null = null;
  private loadToken = 0;
  private isLoading = false;
  private glbTriangles = 0;
  private glbBones = 0;

  // --- Procedural fallback rig ---
  private readonly fallbackGroup = new THREE.Group();
  private readonly torsoPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly leftForearm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly rightForearm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly leftShin = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly rightShin = new THREE.Group();
  private fallbackMats: THREE.MeshPhysicalMaterial[] = [];
  private fallbackTriangles = 0;
  private readonly currentPose: Pose = defaultPose();
  private readonly targetPose: Pose = defaultPose();

  // --- Debug wireframes (head/torso/legs hurtboxes + hitbox + pushbox) ---
  private readonly hurtHeadWire: THREE.LineSegments;
  private readonly hurtTorsoWire: THREE.LineSegments;
  private readonly hurtLegsWire: THREE.LineSegments;
  private readonly hitboxWire: THREE.LineSegments;
  private readonly pushboxWire: THREE.LineSegments;

  private lastWireframe = false;
  private lastState: FighterState = 'idle';

  constructor(fighter: Fighter) {
    this.fighter = fighter;
    this.root.add(this.facingPivot);
    this.facingPivot.add(this.fallbackGroup);
    this.buildFallbackRig();

    // Grounded soft contact shadow
    const shadowGeo = new THREE.CircleGeometry(0.56, 24);
    shadowGeo.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x091112,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.012;
    this.root.add(this.shadowMesh);

    const makeWire = (color: number) => {
      const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 0.24));
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.renderOrder = 10;
      return lines;
    };

    this.hurtHeadWire = makeWire(0x4ef59d);
    this.hurtTorsoWire = makeWire(0x36e07f);
    this.hurtLegsWire = makeWire(0x28b867);
    this.hitboxWire = makeWire(0xff3848);
    this.pushboxWire = makeWire(0xffd23f);
    this.debugGroup.add(
      this.hurtHeadWire,
      this.hurtTorsoWire,
      this.hurtLegsWire,
      this.hitboxWire,
      this.pushboxWire,
    );
    this.debugGroup.visible = false;
  }

  getTelemetry(): FighterTelemetry {
    const isLoaded = this.glbRoot !== null;
    return {
      source: isLoaded ? 'loaded' : 'fallback',
      loading: this.isLoading,
      triangles: isLoaded ? this.glbTriangles : this.fallbackTriangles,
      bones: isLoaded ? this.glbBones : 10,
      morphs: this.morphCtrl?.count ?? 0,
      activeClip: isLoaded ? (this.activeClipKey ?? 'rest') : this.fighter.sim.state,
      modelPath: this.fighter.character.modelPath,
    };
  }

  /**
   * Loads the fighter's configured GLB model + embedded/external animations.
   * Gracefully keeps the procedural fallback if the file is missing or invalid.
   */
  async loadCharacterModel(loader: CharacterLoader): Promise<void> {
    const token = ++this.loadToken;
    this.isLoading = true;
    this.clearGlbModel();
    this.rebuildFallbackPalette();
    // Hide fallback dummy while real GLB is actively downloading so slower connections
    // (like Vercel) don't flash blocky dummies before the rigged model arrives!
    this.fallbackGroup.visible = false;

    const cfg = this.fighter.character;
    const asset: LoadedCharacterAsset | null = await loader.loadCharacter(cfg);
    if (token !== this.loadToken) return;

    if (!asset) {
      this.isLoading = false;
      this.fallbackGroup.visible = true;
      return;
    }

    // Attach normalized model using fighter-specific material/tint overrides
    this.glbRoot = asset.scene;
    this.glbTriangles = asset.triangles;
    this.glbBones = asset.bones;
    this.boneMap = buildCanonicalBoneMap(this.glbRoot, cfg.boneMapOverrides);
    this.upgradedMats = upgradeCharacterMaterials(this.glbRoot, this.fighter.materialOverrides);
    this.morphCtrl = new MorphExpressionController(this.glbRoot, cfg.morphMap);

    this.facingPivot.add(this.glbRoot);
    this.fallbackGroup.visible = false;

    // Live SkeletonHelper toggleable via B
    this.skeletonHelper = new THREE.SkeletonHelper(this.glbRoot);
    this.skeletonHelper.visible = false;
    this.debugGroup.add(this.skeletonHelper);

    // Setup AnimationMixer & retarget embedded + external clips
    this.mixer = new THREE.AnimationMixer(this.glbRoot);
    this.mixer.addEventListener('finished', (e: { action: THREE.AnimationAction }) => {
      // Return finished one-shot clips to idle; keep KO clamped on its final frame
      if (this.activeClipKey === 'ko') return;
      if (e.action === this.activeAction && this.fighter.sim.state !== 'ko') {
        this.playClipForState('idle', false);
      }
    });
    this.actions.clear();

    for (const clip of asset.embeddedClips) {
      const key = matchEmbeddedClipKey(clip.name);
      if (!key || this.actions.has(key)) continue;
      this.registerRetargetedClip(key, clip);
    }

    // Load separate GLB/FBX clip files in parallel (character overrides -> shared library)
    const clipEntries = Object.entries({
      ...SHARED_ANIMATION_PATHS,
      ...(cfg.animations ?? {}),
    }) as Array<[AnimationClipKey, string]>;
    await Promise.all(
      clipEntries.map(async ([key, url]) => {
        if (this.actions.has(key)) return;
        const rawClip = await loader.loadAnimationClip(url);
        if (!rawClip || token !== this.loadToken) return;
        this.registerRetargetedClip(key, rawClip);
      }),
    );

    if (token !== this.loadToken) return;
    this.isLoading = false;
    this.playClipForState(this.fighter.sim.state, true);
    this.applyWireframe(this.lastWireframe);

    const matNames = this.upgradedMats.map((r) => `${r.material.name}(${r.category})`).join(', ');
    console.info(
      `[FighterView P${this.fighter.id + 1}] LOADED "${this.fighter.name}" from ${cfg.modelPath} — ` +
        `${this.glbTriangles.toLocaleString()} tris, ${this.glbBones} bones, ` +
        `${this.morphCtrl.count} morphs, ${this.actions.size} clips. Mats: [${matNames}]`,
    );
  }

  private registerRetargetedClip(key: AnimationClipKey, sourceClip: THREE.AnimationClip): void {
    if (!this.mixer) return;
    const { clip, mappedTracks } = retargetAnimationClip(sourceClip, this.boneMap, {
      name: key,
      stripRootMotionXZ: true,
    });
    if (mappedTracks === 0) return;

    const action = this.mixer.clipAction(clip);
    if (ONE_SHOT_CLIPS.has(key)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    this.actions.set(key, action);
  }

  private playClipForState(key: AnimationClipKey, forceRestart = false): void {
    const nextAction = this.actions.get(key) ?? this.actions.get('idle') ?? null;
    if (!nextAction) {
      this.activeClipKey = null;
      return;
    }
    if (this.activeAction === nextAction && !forceRestart) {
      return;
    }

    const fade = CLIP_CROSSFADE_SECONDS[key] ?? 0.1;
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);

    // Sync one-shot attack clip speed directly to 60Hz frame-data duration
    if (key === 'lightPunch' || key === 'heavyPunch' || key === 'kick') {
      const targetDur = ATTACK_DATA[key].totalFrames / 60;
      const clipDur = nextAction.getClip().duration;
      if (clipDur > 0.01 && targetDur > 0.01) {
        nextAction.timeScale = clipDur / targetDur;
      }
    } else {
      nextAction.timeScale = 1.0;
    }

    if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.crossFadeTo(nextAction, fade, false);
    }
    nextAction.play();
    this.activeAction = nextAction;
    this.activeClipKey = key;
  }

  private clearGlbModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions.clear();
    this.activeAction = null;
    this.activeClipKey = null;
    this.morphCtrl = null;
    this.boneMap = {};
    this.upgradedMats = [];
    if (this.skeletonHelper) {
      this.debugGroup.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
      this.skeletonHelper = null;
    }
    if (this.glbRoot) {
      this.facingPivot.remove(this.glbRoot);
      this.glbRoot = null;
    }
    this.glbTriangles = 0;
    this.glbBones = 0;
  }

  private buildFallbackRig(): void {
    const clear = this.fallbackGroup;
    while (clear.children.length > 0) clear.remove(clear.children[0]);
    this.fallbackMats = [];

    const p = this.fighter.palette;
    const makeMat = (color: number, roughness = 0.65, sheen = 0.25) => {
      const m = new THREE.MeshPhysicalMaterial({
        color,
        roughness,
        metalness: 0.04,
        sheen,
        sheenRoughness: 0.75,
        sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35),
      });
      this.fallbackMats.push(m);
      return m;
    };

    const skinMat = makeMat(p.skinColor, 0.52, 0.34);
    const shirtMat = makeMat(p.shirtColor, 0.82, 0.55);
    const pantsMat = makeMat(p.pantsColor, 0.85, 0.42);
    const accentMat = makeMat(p.accentColor, 0.42, 0.2);
    const hairMat = makeMat(p.hairColor, 0.38, 0.25);
    const shoeMat = makeMat(p.shoeColor, 0.42, 0.05);

    const castAll = (mesh: THREE.Mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    this.torsoPivot.clear();
    this.headPivot.clear();
    this.leftArm.clear();
    this.leftForearm.clear();
    this.rightArm.clear();
    this.rightForearm.clear();
    this.leftLeg.clear();
    this.leftShin.clear();
    this.rightLeg.clear();
    this.rightShin.clear();

    this.torsoPivot.position.set(0, 0.91, 0);
    this.fallbackGroup.add(this.torsoPivot);

    const chest = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.195, 0.34, 8, 16), shirtMat));
    chest.position.y = 0.3;
    chest.scale.set(1.06, 1.0, 0.78);
    this.torsoPivot.add(chest);

    const belt = castAll(new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.075, 16), accentMat));
    belt.scale.set(1.04, 1, 0.79);
    belt.position.y = 0.06;
    this.torsoPivot.add(belt);

    const tie = castAll(new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.29, 0.024), accentMat));
    tie.position.set(0, 0.34, 0.142);
    this.torsoPivot.add(tie);

    const collar = castAll(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.026, 8, 16), shirtMat));
    collar.rotation.x = Math.PI * 0.5;
    collar.position.y = 0.56;
    this.torsoPivot.add(collar);

    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.055, 0.02),
      new THREE.MeshStandardMaterial({
        color: p.accentColor,
        emissive: p.rimColor,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      }),
    );
    badge.position.set(0.085, 0.41, 0.142);
    this.torsoPivot.add(badge);

    this.headPivot.position.set(0, 0.62, 0);
    this.torsoPivot.add(this.headPivot);

    const head = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.09, 8, 16), skinMat));
    head.position.y = 0.14;
    this.headPivot.add(head);

    const hair = castAll(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.136, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        hairMat,
      ),
    );
    hair.position.set(0, 0.19, -0.012);
    hair.scale.set(1.03, 0.96, 1.08);
    this.headPivot.add(hair);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.04), hairMat);
    brow.position.set(0, 0.17, 0.11);
    this.headPivot.add(brow);

    const buildArm = (shoulder: THREE.Group, forearm: THREE.Group, side: number) => {
      shoulder.position.set(side * 0.235, 0.49, 0);
      this.torsoPivot.add(shoulder);

      const sleeve = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.12, 6, 12), shirtMat));
      sleeve.position.y = -0.1;
      shoulder.add(sleeve);

      const upperSkin = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.12, 6, 12), skinMat));
      upperSkin.position.y = -0.22;
      shoulder.add(upperSkin);

      forearm.position.set(0, -0.29, 0);
      shoulder.add(forearm);

      const lowerArm = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 6, 12), skinMat));
      lowerArm.position.y = -0.13;
      forearm.add(lowerArm);

      const fist = castAll(new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), skinMat));
      fist.position.y = -0.28;
      forearm.add(fist);

      const band = new THREE.Mesh(new THREE.TorusGeometry(0.053, 0.015, 6, 12), accentMat);
      band.rotation.x = Math.PI * 0.5;
      band.position.y = -0.22;
      forearm.add(band);
    };

    buildArm(this.leftArm, this.leftForearm, 1);
    buildArm(this.rightArm, this.rightForearm, -1);

    const buildLeg = (hip: THREE.Group, shin: THREE.Group, side: number) => {
      hip.position.set(side * 0.115, 0.89, 0);
      this.fallbackGroup.add(hip);

      const thigh = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.28, 6, 12), pantsMat));
      thigh.position.y = -0.2;
      hip.add(thigh);

      shin.position.set(0, -0.43, 0);
      hip.add(shin);

      const calf = castAll(new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.28, 6, 12), pantsMat));
      calf.position.y = -0.19;
      shin.add(calf);

      const sock = castAll(new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.09, 10), shirtMat));
      sock.position.y = -0.35;
      shin.add(sock);

      const shoe = castAll(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.085, 0.25), shoeMat));
      shoe.position.set(0, -0.42, 0.055);
      shin.add(shoe);
    };

    buildLeg(this.leftLeg, this.leftShin, 1);
    buildLeg(this.rightLeg, this.rightShin, -1);

    this.fallbackTriangles = countSceneTriangles(this.fallbackGroup);
  }

  private rebuildFallbackPalette(): void {
    this.buildFallbackRig();
    this.applyWireframe(this.lastWireframe);
  }

  private applyWireframe(enabled: boolean): void {
    this.lastWireframe = enabled;
    const setWire = (obj: THREE.Object3D) => {
      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if ('wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = enabled;
          }
        }
      });
    };
    if (this.glbRoot) setWire(this.glbRoot);
    setWire(this.fallbackGroup);
  }

  private applyBoxWire(wire: THREE.LineSegments, box: Box2D | null): void {
    if (!box) {
      wire.visible = false;
      return;
    }
    wire.visible = true;
    wire.position.set(box.x + box.w * 0.5, box.y + box.h * 0.5, 0);
    wire.scale.set(box.w, box.h, 1);
  }

  update(
    elapsedSec: number,
    debug: DebugFlags,
    dt: number,
    isTaunting = false,
  ): void {
    const sim = this.fighter.sim;

    if (debug.showWireframe !== this.lastWireframe) {
      this.applyWireframe(debug.showWireframe);
    }

    this.root.position.set(sim.x, 0, 0);
    this.facingPivot.position.y = sim.y;

    const targetYaw = sim.facing === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
    this.facingPivot.rotation.y += (targetYaw - this.facingPivot.rotation.y) * Math.min(1, dt * 18);

    // Grounded contact shadow scales softly with jump height
    const heightScale = Math.max(0.42, 1 - sim.y * 0.28);
    this.shadowMesh.scale.set(heightScale, 1, heightScale * 0.72);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.12,
      0.44 - sim.y * 0.16,
    );

    if (this.glbRoot && this.mixer) {
      // Transition animations on state changes or taunt
      const desiredClip: AnimationClipKey = isTaunting ? 'taunt' : sim.state;
      if (desiredClip !== this.activeClipKey || sim.state !== this.lastState) {
        this.playClipForState(desiredClip, sim.state !== this.lastState && ONE_SHOT_CLIPS.has(desiredClip));
      }

      // Match walk animation playback speed to horizontal velocity (anti-foot-slide!)
      if (sim.state === 'walk' && this.activeAction) {
        const speedRatio = Math.max(0.45, Math.min(1.65, Math.abs(sim.vx) / WALK_FORWARD_SPEED));
        this.activeAction.timeScale = speedRatio;
      }

      this.mixer.update(dt);

      // Facial morph targets: hit / ko / taunt / neutral blink
      const expr: ExpressionName =
        sim.state === 'ko'
          ? 'ko'
          : sim.state === 'hitStun'
            ? 'hit'
            : isTaunting
              ? 'taunt'
              : 'neutral';
      this.morphCtrl?.update(expr, dt);

      // Hit flash pulse on upgraded MeshPhysicalMaterials
      const flash = sim.hitFlash;
      for (const rec of this.upgradedMats) {
        if (flash > 0.02) {
          rec.material.emissive.setHex(sim.state === 'block' ? 0x6ecbff : 0xffaa66);
          rec.material.emissiveIntensity = flash * 0.55;
        } else {
          rec.material.emissive.copy(rec.baseEmissive);
          rec.material.emissiveIntensity = 0;
        }
      }

      if (this.skeletonHelper) {
        this.skeletonHelper.visible = debug.showSkeleton;
      }
    } else {
      // Fallback procedural pose animation
      this.computeFallbackPose(elapsedSec);
      const blendSpeed =
        sim.state === 'hitStun' || sim.state === 'ko' ? 20 : sim.state === 'lightPunch' ? 28 : 19;
      lerpPose(this.currentPose, this.targetPose, Math.min(1, dt * blendSpeed));

      const pose = this.currentPose;
      this.facingPivot.rotation.z = pose.rootRoll * sim.facing;
      this.torsoPivot.position.set(pose.hipX, pose.hipY, 0);
      this.torsoPivot.rotation.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);
      this.headPivot.rotation.set(pose.headPitch, pose.headYaw, 0);

      this.leftArm.rotation.set(pose.lShoulderX, 0, pose.lShoulderZ);
      this.leftForearm.rotation.set(pose.lElbowX, 0, 0);
      this.rightArm.rotation.set(pose.rShoulderX, 0, pose.rShoulderZ);
      this.rightForearm.rotation.set(pose.rElbowX, 0, 0);

      this.leftLeg.position.y = pose.hipY - 0.02;
      this.rightLeg.position.y = pose.hipY - 0.02;
      this.leftLeg.rotation.set(pose.lHipX, 0, pose.lHipZ);
      this.leftShin.rotation.set(pose.lKneeX, 0, 0);
      this.rightLeg.rotation.set(pose.rHipX, 0, pose.rHipZ);
      this.rightShin.rotation.set(pose.rKneeX, 0, 0);

      const flash = sim.hitFlash;
      for (const m of this.fallbackMats) {
        if (flash > 0.02) {
          m.emissive.setHex(sim.state === 'block' ? 0x6ecbff : 0xffaa66);
          m.emissiveIntensity = flash * 0.65;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    }

    this.lastState = sim.state;

    // Debug wireframes (bone-attached for loaded rigs, clean segmented fallback otherwise)
    const showAnyDebug = debug.showHitboxes || debug.showSkeleton;
    this.debugGroup.visible = showAnyDebug;
    if (debug.showHitboxes) {
      if (this.glbRoot) {
        this.root.updateMatrixWorld(true);
      }
      const bonePts = this.glbRoot ? sampleBonePositions2D(this.boneMap) : null;
      const hurts = computeBoneHurtboxes(sim, bonePts);
      this.applyBoxWire(this.hurtHeadWire, hurts.head);
      this.applyBoxWire(this.hurtTorsoWire, hurts.torso);
      this.applyBoxWire(this.hurtLegsWire, hurts.legs);

      const activeBox =
        (this.glbRoot ? computeBoneHitbox(sim, bonePts) : null) ?? computeHitbox(sim);
      this.applyBoxWire(this.hitboxWire, activeBox);
      this.applyBoxWire(this.pushboxWire, computePushbox(sim));
    } else {
      this.hurtHeadWire.visible = false;
      this.hurtTorsoWire.visible = false;
      this.hurtLegsWire.visible = false;
      this.hitboxWire.visible = false;
      this.pushboxWire.visible = false;
    }

    // Silence unused-import guard when needed
    void computeHurtbox;
  }

  private computeFallbackPose(elapsedSec: number): void {
    const sim = this.fighter.sim;
    const t = this.targetPose;
    const breath = Math.sin(elapsedSec * 3.6 + this.fighter.id * 1.4);

    Object.assign(t, defaultPose());
    t.hipY = 0.9 + breath * 0.02;
    t.lShoulderX = -0.62 + breath * 0.04;
    t.rShoulderX = -0.45 - breath * 0.04;

    switch (sim.state) {
      case 'idle':
        break;
      case 'walk': {
        const cycle = elapsedSec * 10.5;
        const swing = Math.sin(cycle);
        t.hipY = 0.9 + Math.abs(Math.cos(cycle)) * 0.035;
        t.torsoPitch = sim.vx * sim.facing > 0 ? 0.16 : -0.05;
        t.lHipX = -0.1 + swing * 0.42;
        t.lKneeX = 0.25 + Math.max(0, -swing) * 0.45;
        t.rHipX = 0.1 - swing * 0.42;
        t.rKneeX = 0.25 + Math.max(0, swing) * 0.45;
        t.lShoulderX = -0.58 - swing * 0.15;
        t.rShoulderX = -0.45 + swing * 0.15;
        break;
      }
      case 'jump': {
        const rising = sim.vy > 0;
        t.hipY = 0.96;
        t.torsoPitch = rising ? 0.18 : -0.08;
        t.lHipX = rising ? -0.95 : -0.35;
        t.lKneeX = rising ? 1.35 : 0.72;
        t.rHipX = rising ? -0.4 : 0.22;
        t.rKneeX = rising ? 0.9 : 0.35;
        t.lShoulderX = rising ? -1.2 : -0.4;
        t.lElbowX = -1.2;
        t.rShoulderX = rising ? -0.9 : -0.25;
        t.rElbowX = -1.1;
        break;
      }
      case 'crouch': {
        t.hipY = 0.58;
        t.torsoPitch = 0.32;
        t.headPitch = -0.26;
        t.lHipX = -1.15;
        t.lKneeX = 1.65;
        t.rHipX = -0.82;
        t.rKneeX = 1.48;
        t.lShoulderX = -0.78;
        t.lElbowX = -1.65;
        t.rShoulderX = -0.65;
        t.rElbowX = -1.75;
        break;
      }
      case 'block': {
        const brace = sim.stunFrames > 0 ? 0.16 : 0;
        t.hipY = sim.isBlockingLow ? 0.62 : 0.85;
        t.torsoPitch = -0.08 - brace;
        t.torsoYaw = -0.18;
        t.headPitch = 0.12;
        t.lShoulderX = -1.45;
        t.lShoulderZ = -0.28;
        t.lElbowX = -1.65;
        t.rShoulderX = -1.38;
        t.rShoulderZ = 0.25;
        t.rElbowX = -1.72;
        if (sim.isBlockingLow) {
          t.lHipX = -1.05;
          t.lKneeX = 1.55;
          t.rHipX = -0.78;
          t.rKneeX = 1.4;
        }
        break;
      }
      case 'lightPunch': {
        const data = ATTACK_DATA.lightPunch;
        const f = sim.stateFrame;
        if (f < data.startup) {
          t.torsoYaw = -0.45;
          t.lShoulderX = -0.4;
          t.lElbowX = -1.75;
        } else if (f < data.startup + data.active + 2) {
          t.torsoPitch = 0.2;
          t.torsoYaw = 0.42;
          t.headYaw = -0.36;
          t.lShoulderX = -1.58;
          t.lShoulderZ = -0.05;
          t.lElbowX = -0.08;
          t.rShoulderX = -0.5;
          t.rElbowX = -1.85;
          t.lHipX = -0.35;
          t.rHipX = 0.36;
        } else {
          t.torsoPitch = 0.1;
          t.torsoYaw = -0.1;
          t.lShoulderX = -0.9;
          t.lElbowX = -1.05;
        }
        break;
      }
      case 'heavyPunch': {
        const data = ATTACK_DATA.heavyPunch;
        const f = sim.stateFrame;
        if (f < data.startup) {
          const p = f / data.startup;
          t.hipY = 0.84;
          t.torsoPitch = -0.05 + p * 0.15;
          t.torsoYaw = -0.75 * p;
          t.headYaw = 0.55 * p;
          t.rShoulderX = 0.35 * p - 0.3;
          t.rShoulderZ = -0.45 * p;
          t.rElbowX = -1.4;
          t.lShoulderX = -1.0;
          t.lElbowX = -1.2;
        } else if (f < data.startup + data.active + 3) {
          t.hipY = 0.82;
          t.torsoPitch = 0.34;
          t.torsoYaw = 0.78;
          t.headYaw = -0.62;
          t.rShoulderX = -1.62;
          t.rShoulderZ = 0.08;
          t.rElbowX = -0.06;
          t.lShoulderX = 0.25;
          t.lElbowX = -1.4;
          t.lHipX = -0.52;
          t.lKneeX = 0.62;
          t.rHipX = 0.48;
          t.rKneeX = 0.12;
        } else {
          t.torsoPitch = 0.18;
          t.torsoYaw = 0.22;
          t.rShoulderX = -0.95;
          t.rElbowX = -0.9;
        }
        break;
      }
      case 'kick': {
        const data = ATTACK_DATA.kick;
        const f = sim.stateFrame;
        if (f < data.startup) {
          t.hipY = 0.92;
          t.torsoPitch = -0.18;
          t.torsoYaw = -0.35;
          t.rHipX = -1.3;
          t.rKneeX = 1.65;
          t.lKneeX = 0.25;
        } else if (f < data.startup + data.active + 3) {
          t.hipY = 0.94;
          t.torsoPitch = -0.42;
          t.torsoRoll = 0.2;
          t.torsoYaw = -0.55;
          t.headPitch = 0.26;
          t.headYaw = 0.45;
          t.rHipX = -1.66;
          t.rHipZ = -0.18;
          t.rKneeX = 0.08;
          t.lHipX = 0.12;
          t.lKneeX = 0.14;
          t.lShoulderX = -0.9;
          t.lElbowX = -1.4;
          t.rShoulderX = 0.25;
          t.rElbowX = -0.9;
        } else {
          t.torsoPitch = -0.14;
          t.rHipX = -0.85;
          t.rKneeX = 1.1;
        }
        break;
      }
      case 'hitStun': {
        const recoil = Math.min(1, sim.stunFrames / 12);
        t.hipY = 0.86;
        t.torsoPitch = -0.38 * recoil - 0.12;
        t.torsoYaw = -0.25;
        t.headPitch = -0.42 * recoil;
        t.lShoulderX = -0.9;
        t.lShoulderZ = 0.55;
        t.lElbowX = -0.65;
        t.rShoulderX = -0.75;
        t.rShoulderZ = -0.6;
        t.rElbowX = -0.55;
        t.lHipX = 0.18;
        t.rHipX = -0.25;
        break;
      }
      case 'ko': {
        const p = Math.min(1, sim.stateFrame / 28);
        t.rootRoll = p * (Math.PI * 0.48);
        t.hipY = lerp(0.88, 0.2, p);
        t.torsoPitch = lerp(-0.55, 0.05, p);
        t.headPitch = lerp(-0.4, 0.2, p);
        t.lShoulderX = lerp(-1.1, -0.3, p);
        t.lShoulderZ = lerp(0.8, 0.95, p);
        t.lElbowX = -0.3;
        t.rShoulderX = lerp(-0.9, -0.2, p);
        t.rShoulderZ = lerp(-0.8, -0.85, p);
        t.rElbowX = -0.3;
        t.lHipX = lerp(-0.3, 0.08, p);
        t.lKneeX = lerp(0.6, 0.12, p);
        t.rHipX = lerp(-0.1, -0.08, p);
        t.rKneeX = lerp(0.4, 0.22, p);
        break;
      }
    }
  }
}
