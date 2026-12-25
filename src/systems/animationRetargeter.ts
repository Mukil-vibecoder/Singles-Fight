import * as THREE from 'three';
import type { AnimationClipKey } from './types.ts';

/**
 * Canonical humanoid bone keys covering Mixamo, Ready Player Me, Blender Rigify,
 * Unity Humanoid, and Unreal Mannequin skeletons.
 */
export type CanonicalBoneName =
  | 'hips'
  | 'spine'
  | 'spine1'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'leftToe'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot'
  | 'rightToe';

const BONE_SYNONYMS: Record<CanonicalBoneName, ReadonlyArray<string>> = {
  hips: ['hips', 'pelvis', 'root', 'cog', 'hip'],
  spine: ['spine', 'spine01', 'spine001', 'spine0', 'spine000', 'abdomen', 'torso'],
  spine1: ['spine1', 'spine02', 'spine002', 'waist', 'upperabdomen'],
  chest: ['spine2', 'spine03', 'spine003', 'chest', 'upperchest', 'thorax'],
  neck: ['neck', 'neck01', 'neck1'],
  head: ['head', 'headtop'],
  leftShoulder: ['leftshoulder', 'claviclel', 'shoulderl', 'lclavicle', 'lshoulder'],
  leftUpperArm: ['leftarm', 'leftupperarm', 'upperarml', 'lupperarm', 'larm'],
  leftLowerArm: ['leftforearm', 'leftlowerarm', 'forearml', 'lowerarml', 'lforearm'],
  leftHand: ['lefthand', 'handl', 'lhand', 'wristl'],
  rightShoulder: ['rightshoulder', 'clavicler', 'shoulderr', 'rclavicle', 'rshoulder'],
  rightUpperArm: ['rightarm', 'rightupperarm', 'upperarmr', 'rupperarm', 'rarm'],
  rightLowerArm: ['rightforearm', 'rightlowerarm', 'forearmr', 'lowerarmr', 'rforearm'],
  rightHand: ['righthand', 'handr', 'rhand', 'wristr'],
  leftUpperLeg: ['leftupleg', 'leftupperleg', 'thighl', 'upperlegl', 'lthigh', 'lupleg'],
  leftLowerLeg: ['leftleg', 'leftlowerleg', 'calfl', 'shinl', 'lowerlegl', 'lcalf', 'lleg'],
  leftFoot: ['leftfoot', 'footl', 'lfoot', 'anklel'],
  leftToe: ['lefttoebase', 'lefttoe', 'toel', 'ltoe', 'balll'],
  rightUpperLeg: ['rightupleg', 'rightupperleg', 'thighr', 'upperlegr', 'rthigh', 'rupleg'],
  rightLowerLeg: ['rightleg', 'rightlowerleg', 'calfr', 'shinr', 'lowerlegr', 'rcalf', 'rleg'],
  rightFoot: ['rightfoot', 'footr', 'rfoot', 'ankler'],
  rightToe: ['righttoebase', 'righttoe', 'toer', 'rtoe', 'ballr'],
};

const CLIP_NAME_SYNONYMS: Record<AnimationClipKey, ReadonlyArray<string>> = {
  idle: ['idle', 'stance', 'fightidle', 'breathing', 'guardidle'],
  walk: ['walk', 'walkforward', 'move', 'step', 'march', 'run'],
  jump: ['jump', 'leap', 'air'],
  crouch: ['crouch', 'duck', 'squat'],
  block: ['block', 'guard', 'defend', 'parry'],
  lightPunch: ['lightpunch', 'jab', 'punch', 'punchl', 'leftpunch', 'hit1'],
  heavyPunch: ['heavypunch', 'cross', 'hook', 'straight', 'rightpunch', 'uppercut', 'powerpunch'],
  kick: ['kick', 'roundhouse', 'sidekick', 'frontkick', 'highkick'],
  hitStun: ['hitstun', 'hit', 'hitreact', 'reaction', 'hurt', 'damage', 'impact'],
  ko: ['ko', 'knockout', 'knockdown', 'death', 'fall', 'defeat'],
  taunt: ['taunt', 'victory', 'celebrate', 'intro', 'cheer'],
};

/**
 * Strips Mixamo/Armature namespaces, punctuation, separators, and casing so bone names
 * match reliably across Mixamo, Ready Player Me, Blender, Unity, and Unreal rigs.
 */
export function normalizeBoneToken(raw: string): string {
  // Strip namespace prefixes like "mixamorig:", "Armature/", "DEF-"
  const withoutNs = raw.replace(/^.*[:/|]/, '').replace(/^(def|org|mch|jnt)[._-]/i, '');
  let clean = withoutNs.toLowerCase().replace(/[^a-z0-9]/g, '');
  // Normalize common ".L" / "_R" suffixes that lost separator
  clean = clean
    .replace(/^left/, 'left')
    .replace(/^right/, 'right')
    .replace(/mixamorig/g, '');
  return clean;
}

export function resolveCanonicalBone(
  rawBoneName: string,
  overrides?: Record<string, string>,
): CanonicalBoneName | null {
  if (overrides && rawBoneName in overrides) {
    return overrides[rawBoneName] as CanonicalBoneName;
  }

  const token = normalizeBoneToken(rawBoneName);
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (normalizeBoneToken(k) === token) {
        return v as CanonicalBoneName;
      }
    }
  }

  for (const [canonical, synonyms] of Object.entries(BONE_SYNONYMS) as Array<
    [CanonicalBoneName, ReadonlyArray<string>]
  >) {
    if (synonyms.includes(token)) {
      return canonical;
    }
  }
  return null;
}

/**
 * Builds a canonical -> THREE.Bone map from any rigged Object3D subtree.
 */
export function buildCanonicalBoneMap(
  root: THREE.Object3D,
  overrides?: Record<string, string>,
): Partial<Record<CanonicalBoneName, THREE.Object3D>> {
  const map: Partial<Record<CanonicalBoneName, THREE.Object3D>> = {};
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Bone) && !obj.name) return;
    const canonical = resolveCanonicalBone(obj.name, overrides);
    if (canonical && !map[canonical]) {
      // Prefer real THREE.Bone instances over wrapper Object3D nodes of same name
      map[canonical] = obj;
    } else if (canonical && obj instanceof THREE.Bone && !(map[canonical] instanceof THREE.Bone)) {
      map[canonical] = obj;
    }
  });
  return map;
}

const CLIP_MATCH_ORDER: ReadonlyArray<AnimationClipKey> = [
  'heavyPunch',
  'lightPunch',
  'hitStun',
  'ko',
  'taunt',
  'kick',
  'block',
  'crouch',
  'jump',
  'walk',
  'idle',
];

/**
 * Matches an embedded GLTF AnimationClip name to one of our fighting clip keys.
 * Checks exact matches first, then specific-before-generic substring matches.
 */
export function matchEmbeddedClipKey(clipName: string): AnimationClipKey | null {
  const token = normalizeBoneToken(clipName);
  for (const key of CLIP_MATCH_ORDER) {
    if (CLIP_NAME_SYNONYMS[key].some((s) => token === s)) {
      return key;
    }
  }
  for (const key of CLIP_MATCH_ORDER) {
    if (CLIP_NAME_SYNONYMS[key].some((s) => token.includes(s))) {
      return key;
    }
  }
  return null;
}

export interface RetargetOptions {
  /** Overrides for source bone names -> canonical keys. */
  sourceBoneOverrides?: Record<string, string>;
  /** Target hip height in meters (for proportional root translation scaling). */
  targetHipHeight?: number;
  /** Source hip height in meters (inferred from track frame 0 if omitted). */
  sourceHipHeight?: number;
  /** Strip horizontal X/Z root motion so fighter stays locked to simulation physics box. */
  stripRootMotionXZ?: boolean;
  /** Optional new clip name. */
  name?: string;
}

export interface RetargetResult {
  clip: THREE.AnimationClip;
  mappedTracks: number;
  skippedTracks: number;
}

/**
 * Retargets a source AnimationClip onto a target skeleton's bone names using canonical
 * bone-name mapping, with proportional hip height scaling and optional XZ root drift removal.
 */
export function retargetAnimationClip(
  sourceClip: THREE.AnimationClip,
  targetBoneMap: Partial<Record<CanonicalBoneName, THREE.Object3D>>,
  options: RetargetOptions = {},
): RetargetResult {
  const stripXZ = options.stripRootMotionXZ ?? true;
  const targetHips = targetBoneMap.hips;

  // Detect vertical hip axis (Y-up FBX uses axis 1; Blender-exported Mixamo GLB uses axis 2 due to +90° X Armature node)
  let upAxis: 1 | 2 = 1;
  let targetRestPos: [number, number, number] | null = null;
  let targetHipMag = options.targetHipHeight ?? 0;

  if (targetHips) {
    targetRestPos = [targetHips.position.x, targetHips.position.y, targetHips.position.z];
    if (options.targetHipHeight === undefined) {
      if (Math.abs(targetHips.position.z) > Math.abs(targetHips.position.y) * 2) {
        upAxis = 2;
        targetHipMag = Math.abs(targetHips.position.z);
      } else {
        upAxis = 1;
        targetHipMag = Math.abs(targetHips.position.y);
      }
    }
  }

  // Infer source hip height magnitude from the first keyframe of the hips position track
  let sourceHipMag = options.sourceHipHeight ?? 0;
  let sourceUpAxis: 1 | 2 = upAxis;
  if (sourceHipMag <= 0) {
    for (const track of sourceClip.tracks) {
      const dot = track.name.lastIndexOf('.');
      if (dot < 0) continue;
      const nodeName = track.name.slice(0, dot);
      const prop = track.name.slice(dot + 1);
      if (
        prop === 'position' &&
        resolveCanonicalBone(nodeName, options.sourceBoneOverrides) === 'hips' &&
        track.values.length >= 3
      ) {
        const ay = Math.abs(track.values[1]);
        const az = Math.abs(track.values[2]);
        if (az > ay * 2) {
          sourceUpAxis = 2;
          sourceHipMag = Math.max(0.01, az);
        } else {
          sourceUpAxis = 1;
          sourceHipMag = Math.max(0.01, ay);
        }
        break;
      }
    }
  }
  const hipScale = sourceHipMag > 0.01 && targetHipMag > 0.01 ? targetHipMag / sourceHipMag : 1.0;

  const tracks: THREE.KeyframeTrack[] = [];
  let mappedTracks = 0;
  let skippedTracks = 0;

  for (const track of sourceClip.tracks) {
    const dot = track.name.lastIndexOf('.');
    if (dot < 0) {
      skippedTracks += 1;
      continue;
    }

    const rawNodeName = track.name.slice(0, dot);
    const prop = track.name.slice(dot + 1);
    const canonical = resolveCanonicalBone(rawNodeName, options.sourceBoneOverrides);

    if (!canonical) {
      skippedTracks += 1;
      continue;
    }
    const targetNode = targetBoneMap[canonical];
    if (!targetNode) {
      skippedTracks += 1;
      continue;
    }

    // Preserve rotations for all humanoid bones; only keep position on hips to avoid distorting bone lengths
    if (prop === 'position' && canonical !== 'hips') {
      skippedTracks += 1;
      continue;
    }

    const cloned = track.clone();
    cloned.name = `${targetNode.name}.${prop}`;

    if (prop === 'position' && canonical === 'hips' && cloned.values.length >= 3) {
      const originX = cloned.values[0];
      const originY = cloned.values[1];
      const originZ = cloned.values[2];

      if (sourceUpAxis === 2 || upAxis === 2) {
        // Blender-exported Mixamo GLB (Armature rotated +90°X so Z is vertical!)
        // Preserve bind-pose rest X/Y/Z and apply scaled vertical delta so fighters NEVER sink below the floor.
        const restX = targetRestPos ? targetRestPos[0] : 0;
        const restY = targetRestPos ? targetRestPos[1] : 0;
        const restZ = targetRestPos ? targetRestPos[2] : originZ * hipScale;
        for (let i = 0; i < cloned.values.length; i += 3) {
          cloned.values[i] = stripXZ ? restX : restX + (cloned.values[i] - originX) * hipScale;
          cloned.values[i + 1] = stripXZ ? restY : restY + (cloned.values[i + 1] - originY) * hipScale;
          cloned.values[i + 2] = restZ + (cloned.values[i + 2] - originZ) * hipScale;
        }
      } else {
        // Standard Y-up rig (FBX / generic glTF)
        for (let i = 0; i < cloned.values.length; i += 3) {
          cloned.values[i] = stripXZ ? 0 : (cloned.values[i] - originX) * hipScale;
          cloned.values[i + 1] = cloned.values[i + 1] * hipScale;
          cloned.values[i + 2] = stripXZ ? 0 : (cloned.values[i + 2] - originZ) * hipScale;
        }
      }
    }

    tracks.push(cloned);
    mappedTracks += 1;
  }

  return {
    clip: new THREE.AnimationClip(options.name ?? sourceClip.name, sourceClip.duration, tracks),
    mappedTracks,
    skippedTracks,
  };
}

export const CLIP_CROSSFADE_SECONDS: Record<AnimationClipKey, number> = {
  idle: 0.15,
  walk: 0.15,
  jump: 0.12,
  crouch: 0.15,
  block: 0.12,
  lightPunch: 0.1,
  heavyPunch: 0.12,
  kick: 0.12,
  hitStun: 0.08,
  ko: 0.15,
  taunt: 0.15,
};

export const ONE_SHOT_CLIPS: ReadonlySet<AnimationClipKey> = new Set([
  'lightPunch',
  'heavyPunch',
  'kick',
  'block',
  'hitStun',
  'ko',
  'jump',
  'taunt',
]);
