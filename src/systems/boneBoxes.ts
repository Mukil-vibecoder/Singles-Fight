import * as THREE from 'three';
import type { Box2D, Facing, FighterState, HurtboxSet } from './types.ts';
import type { CanonicalBoneName } from './animationRetargeter.ts';
import { isAttackHitboxActive, type FighterSimData } from './stateMachine.ts';

export interface BonePositions2D {
  head?: { x: number; y: number };
  torso?: { x: number; y: number };
  hips?: { x: number; y: number };
  leftHand?: { x: number; y: number };
  rightHand?: { x: number; y: number };
  leftFoot?: { x: number; y: number };
  rightFoot?: { x: number; y: number };
}

function makeCenteredBox(cx: number, cy: number, w: number, h: number): Box2D {
  return { x: cx - w * 0.5, y: cy - h * 0.5, w, h };
}

/**
 * Extracts world-space XY positions of combat-relevant bones from any rigged character.
 */
export function sampleBonePositions2D(
  boneMap: Partial<Record<CanonicalBoneName, THREE.Object3D>>,
): BonePositions2D {
  const tmp = new THREE.Vector3();
  const read = (key: CanonicalBoneName): { x: number; y: number } | undefined => {
    const node = boneMap[key];
    if (!node) return undefined;
    node.getWorldPosition(tmp);
    return { x: tmp.x, y: Math.max(0, tmp.y) };
  };

  return {
    head: read('head'),
    torso: read('chest') ?? read('spine1') ?? read('spine'),
    hips: read('hips'),
    leftHand: read('leftHand') ?? read('leftLowerArm'),
    rightHand: read('rightHand') ?? read('rightLowerArm'),
    leftFoot: read('leftToe') ?? read('leftFoot'),
    rightFoot: read('rightToe') ?? read('rightFoot'),
  };
}

/**
 * Computes multi-segment hurtboxes (head, torso, legs) attached to real skeleton bones,
 * with clean deterministic fallback relative to simulation coordinates.
 */
export function computeBoneHurtboxes(
  sim: FighterSimData,
  bones: BonePositions2D | null,
): HurtboxSet {
  const crouchDrop = sim.state === 'crouch' || (sim.state === 'block' && sim.isBlockingLow) ? 0.45 : 0;

  const head = bones?.head
    ? makeCenteredBox(bones.head.x, bones.head.y + 0.04, 0.34, 0.34)
    : makeCenteredBox(sim.x + sim.facing * 0.04, sim.y + 1.56 - crouchDrop, 0.34, 0.34);

  const torso = bones?.torso
    ? makeCenteredBox(bones.torso.x, bones.torso.y, 0.52, 0.58)
    : makeCenteredBox(sim.x, sim.y + 1.12 - crouchDrop * 0.7, 0.54, 0.58);

  let legCx = sim.x;
  let legCy = sim.y + 0.45 - crouchDrop * 0.25;
  let legW = 0.56;
  if (bones?.hips && (bones.leftFoot || bones.rightFoot)) {
    const footY = Math.min(bones.leftFoot?.y ?? 0, bones.rightFoot?.y ?? 0);
    const midFootX =
      bones.leftFoot && bones.rightFoot
        ? (bones.leftFoot.x + bones.rightFoot.x) * 0.5
        : (bones.leftFoot?.x ?? bones.rightFoot?.x ?? sim.x);
    legCx = (bones.hips.x + midFootX) * 0.5;
    legCy = (bones.hips.y + footY) * 0.5;
    if (bones.leftFoot && bones.rightFoot) {
      legW = Math.max(0.46, Math.abs(bones.leftFoot.x - bones.rightFoot.x) + 0.26);
    }
  }
  const legs = makeCenteredBox(legCx, legCy, legW, Math.max(0.55, 0.86 - crouchDrop * 0.4));

  return { head, torso, legs };
}

/**
 * Selects which bone drives the active attack hitbox:
 * - lightPunch -> lead hand (leftHand)
 * - heavyPunch -> rear power hand (rightHand)
 * - kick -> kicking foot (rightFoot)
 */
export function selectAttackBoneKey(state: FighterState): keyof BonePositions2D | null {
  if (state === 'lightPunch') return 'leftHand';
  if (state === 'heavyPunch') return 'rightHand';
  if (state === 'kick') return 'rightFoot';
  return null;
}

/**
 * Computes an attack hitbox anchored directly to the striking bone during active frames.
 * Falls back to `null` if no active strike or bone position is available.
 */
export function computeBoneHitbox(
  sim: FighterSimData,
  bones: BonePositions2D | null,
  facing: Facing = sim.facing,
): Box2D | null {
  if (!isAttackHitboxActive(sim)) return null;
  const boneKey = selectAttackBoneKey(sim.state);
  if (!boneKey || !bones) return null;

  const pt = bones[boneKey];
  if (!pt) return null;

  if (sim.state === 'lightPunch') {
    return makeCenteredBox(pt.x + facing * 0.12, pt.y, 0.44, 0.34);
  }
  if (sim.state === 'heavyPunch') {
    return makeCenteredBox(pt.x + facing * 0.16, pt.y, 0.54, 0.42);
  }
  // kick
  return makeCenteredBox(pt.x + facing * 0.18, pt.y + 0.04, 0.62, 0.44);
}
