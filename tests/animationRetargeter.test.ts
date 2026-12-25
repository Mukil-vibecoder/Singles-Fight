import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildCanonicalBoneMap,
  matchEmbeddedClipKey,
  normalizeBoneToken,
  retargetAnimationClip,
  resolveCanonicalBone,
} from '../src/systems/animationRetargeter.ts';

describe('Animation Retargeter', () => {
  it('normalizes and resolves bone names across Mixamo, RPM, Blender, and Unreal rigs', () => {
    assert.equal(normalizeBoneToken('mixamorig:LeftForeArm'), 'leftforearm');
    assert.equal(resolveCanonicalBone('mixamorig:Hips'), 'hips');
    assert.equal(resolveCanonicalBone('mixamorigRightHand'), 'rightHand');
    assert.equal(resolveCanonicalBone('pelvis'), 'hips');
    assert.equal(resolveCanonicalBone('DEF-spine.002'), 'spine1');
    assert.equal(resolveCanonicalBone('LeftUpLeg'), 'leftUpperLeg');
    assert.equal(resolveCanonicalBone('RightFoot'), 'rightFoot');
    assert.equal(resolveCanonicalBone('custom_bone', { custom_bone: 'head' }), 'head');
  });

  it('matches embedded clip names to fighting states cleanly', () => {
    assert.equal(matchEmbeddedClipKey('Fight_Idle'), 'idle');
    assert.equal(matchEmbeddedClipKey('RoundhouseKick'), 'kick');
    assert.equal(matchEmbeddedClipKey('HeavyPunch_01'), 'heavyPunch');
    assert.equal(matchEmbeddedClipKey('HitReact_Body'), 'hitStun');
    assert.equal(matchEmbeddedClipKey('KnockoutFall'), 'ko');
    assert.equal(matchEmbeddedClipKey('VictoryTaunt'), 'taunt');
  });

  it('retargets Mixamo clip tracks onto target skeleton bones, scales hip height, and strips XZ drift', () => {
    const targetRoot = new THREE.Group();
    const tHips = new THREE.Bone();
    tHips.name = 'pelvis';
    tHips.position.set(0, 1.0, 0);
    const tHand = new THREE.Bone();
    tHand.name = 'hand_r';
    tHips.add(tHand);
    targetRoot.add(tHips);
    targetRoot.updateMatrixWorld(true);

    const boneMap = buildCanonicalBoneMap(targetRoot);
    assert.equal(boneMap.hips, tHips);
    assert.equal(boneMap.rightHand, tHand);

    const hipPosTrack = new THREE.VectorKeyframeTrack(
      'mixamorig:Hips.position',
      [0, 0.5],
      [0, 100, 0, 25, 110, -40], // 100cm hip height + XZ drift
    );
    const handRotTrack = new THREE.QuaternionKeyframeTrack(
      'mixamorig:RightHand.quaternion',
      [0, 0.5],
      [0, 0, 0, 1, 0, 0.707, 0, 0.707],
    );
    const nonHipPosTrack = new THREE.VectorKeyframeTrack(
      'mixamorig:RightHand.position',
      [0, 0.5],
      [1, 2, 3, 4, 5, 6],
    );
    const sourceClip = new THREE.AnimationClip('Punch', 0.5, [
      hipPosTrack,
      handRotTrack,
      nonHipPosTrack,
    ]);

    const res = retargetAnimationClip(sourceClip, boneMap, {
      targetHipHeight: 1.0,
      stripRootMotionXZ: true,
      name: 'heavyPunch',
    });

    assert.equal(res.mappedTracks, 2);
    assert.equal(res.skippedTracks, 1); // non-hip position stripped
    assert.equal(res.clip.name, 'heavyPunch');

    const retargetedHip = res.clip.tracks.find((t) => t.name === 'pelvis.position');
    assert.ok(retargetedHip, 'hips track should rename to pelvis.position');
    // XZ drift stripped to 0; Y scaled from 100 -> 1.0 and 110 -> 1.1
    assert.equal(retargetedHip.values[3], 0);
    assert.ok(Math.abs(retargetedHip.values[4] - 1.1) < 1e-4);
    assert.equal(retargetedHip.values[5], 0);

    const retargetedHand = res.clip.tracks.find((t) => t.name === 'hand_r.quaternion');
    assert.ok(retargetedHand, 'hand quaternion track should rename to hand_r.quaternion');
  });

  it('preserves vertical Z-axis hip height on Blender-exported Mixamo GLBs and strips horizontal drift', () => {
    const targetRoot = new THREE.Group();
    const tHips = new THREE.Bone();
    tHips.name = 'mixamorig:Hips';
    // Mukil GLB bind pose: Z is vertical (-90.67) under rotated Armature node
    tHips.position.set(0, -1.94, -90.67);
    targetRoot.add(tHips);
    targetRoot.updateMatrixWorld(true);

    const boneMap = buildCanonicalBoneMap(targetRoot);
    const hipTrack = new THREE.VectorKeyframeTrack(
      'mixamorig:Hips.position',
      [0, 0.5],
      [0, 0, -209.15, 22, 15, -199.15], // Remy GLB idle clip: Z=-209.15 -> -199.15 (+10 bob)
    );
    const sourceClip = new THREE.AnimationClip('idle', 0.5, [hipTrack]);

    const res = retargetAnimationClip(sourceClip, boneMap, {
      stripRootMotionXZ: true,
      name: 'idle',
    });

    const outTrack = res.clip.tracks[0];
    assert.ok(Math.abs(outTrack.values[0] - 0) < 1e-4);
    assert.ok(Math.abs(outTrack.values[1] - -1.94) < 1e-4);
    assert.ok(Math.abs(outTrack.values[2] - -90.67) < 1e-4, 'Frame 0 must stay at exact bind height');
    // Frame 1 horizontal drift stripped; vertical delta scaled by 90.67/209.15
    assert.ok(Math.abs(outTrack.values[3] - 0) < 1e-4);
    assert.ok(Math.abs(outTrack.values[4] - -1.94) < 1e-4);
    const expectedZ = -90.67 + 10 * (90.67 / 209.15);
    assert.ok(Math.abs(outTrack.values[5] - expectedZ) < 1e-3);
  });
});
