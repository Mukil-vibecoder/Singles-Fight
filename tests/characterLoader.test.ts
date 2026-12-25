import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  countSceneBones,
  countSceneTriangles,
  normalizeCharacterScene,
} from '../src/entities/characterLoader.ts';

describe('Character Loader Normalization & Telemetry Helpers', () => {
  it('auto-normalizes scale, centers X/Z pivot, and aligns floor min.y === 0', () => {
    const root = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(20, 100, 10),
      new THREE.MeshBasicMaterial(),
    );
    // Deliberately off-center and hovering/sunk in cm units
    mesh.position.set(15, 35, -8);
    root.add(mesh);

    const res = normalizeCharacterScene(root, 1.75, 1.0, 0);
    assert.ok(Math.abs(res.normalizedHeight - 1.75) < 1e-4);

    const box = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    box.getCenter(center);

    assert.ok(Math.abs(box.min.y) < 1e-4, `Expected min.y === 0, got ${box.min.y}`);
    assert.ok(Math.abs(box.max.y - 1.75) < 1e-4);
    assert.ok(Math.abs(center.x) < 1e-4);
    assert.ok(Math.abs(center.z) < 1e-4);
  });

  it('counts scene triangles and skeleton bones accurately', () => {
    const root = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    root.add(box);
    const b1 = new THREE.Bone();
    const b2 = new THREE.Bone();
    b1.add(b2);
    root.add(b1);

    assert.equal(countSceneTriangles(root), 12);
    assert.equal(countSceneBones(root), 2);
  });
});
