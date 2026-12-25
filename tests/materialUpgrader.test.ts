import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  classifyMaterialCategory,
  MorphExpressionController,
  upgradeCharacterMaterials,
} from '../src/entities/materialUpgrader.ts';
import { getCharacterConfig } from '../src/data/characters.ts';

describe('Material Upgrader & Facial Morph Targets', () => {
  it('classifies skin, eyes, hair, and fabric accurately by name', () => {
    assert.equal(classifyMaterialCategory('Wolf3D_Skin', 'Body'), 'skin');
    assert.equal(classifyMaterialCategory('Cornea_Mat', 'LeftEye'), 'eye');
    assert.equal(classifyMaterialCategory('Hair_Cards', 'Scalp'), 'hair');
    assert.equal(classifyMaterialCategory('Uniform_Shirt', 'Torso'), 'fabric');
  });

  it('upgrades MeshStandardMaterial to MeshPhysicalMaterial with category properties', () => {
    const root = new THREE.Group();
    const eyeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.05),
      new THREE.MeshStandardMaterial({ name: 'Cornea' }),
    );
    const hairMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 0.1),
      new THREE.MeshStandardMaterial({ name: 'Hair_Strand' }),
    );
    const skinMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.2),
      new THREE.MeshStandardMaterial({ name: 'Skin_Body' }),
    );
    const clothMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.2),
      new THREE.MeshStandardMaterial({ name: 'Shirt_Fabric' }),
    );
    root.add(eyeMesh, hairMesh, skinMesh, clothMesh);

    const cfg = getCharacterConfig('karthik');
    upgradeCharacterMaterials(root, cfg.materials);

    const eyeMat = eyeMesh.material as THREE.MeshPhysicalMaterial;
    const hairMat = hairMesh.material as THREE.MeshPhysicalMaterial;
    const skinMat = skinMesh.material as THREE.MeshStandardMaterial;
    const clothMat = clothMesh.material as THREE.MeshStandardMaterial;

    assert.ok(eyeMat instanceof THREE.MeshPhysicalMaterial);
    assert.equal(eyeMat.clearcoat, cfg.materials.eyeClearcoat);
    assert.ok(hairMat instanceof THREE.MeshPhysicalMaterial);
    assert.ok(hairMat.anisotropy > 0.5);
    assert.ok(hairMat.alphaTest > 0.1);
    assert.ok(skinMat instanceof THREE.MeshStandardMaterial);
    assert.ok(clothMat instanceof THREE.MeshStandardMaterial);
  });

  it('upgrades Mixamo MeshPhongMaterial and tints shirt mesh uniquely for P2', () => {
    const root = new THREE.Group();
    const shirtMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.5, 0.2),
      new THREE.MeshPhongMaterial({ name: 'Top_Mat', color: 0xffffff }),
    );
    root.add(shirtMesh);

    const remy = getCharacterConfig('remy');
    upgradeCharacterMaterials(root, { ...remy.materials, shirtTint: 0x3b86d6 });

    const mat = shirtMesh.material as unknown as THREE.MeshStandardMaterial;
    assert.ok(mat instanceof THREE.MeshStandardMaterial);
    assert.ok(mat.color.b > mat.color.r, 'Blue shirt tint should shift blue channel above red');
  });

  it('fixes MakeHuman transparent/alphaMap/grey-tint body and afro hair materials', () => {
    const root = new THREE.Group();
    const fakeMap = new THREE.Texture();
    const fakeAlpha = new THREE.Texture();
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.5, 0.2),
      new THREE.MeshPhongMaterial({
        name: 'sarvesh',
        color: 0x808080,
        map: fakeMap,
        alphaMap: fakeAlpha,
        transparent: true,
      }),
    );
    bodyMesh.name = 'sarveshMesh';

    const afroMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.2),
      new THREE.MeshPhongMaterial({
        name: 'afro01',
        color: 0xa3a3a3,
        map: fakeMap,
        alphaMap: fakeAlpha,
        transparent: true,
      }),
    );
    afroMesh.name = 'afro01Mesh';
    root.add(bodyMesh, afroMesh);

    const cfg = getCharacterConfig('sarvesh');
    upgradeCharacterMaterials(root, cfg.materials);

    const bodyMat = bodyMesh.material as unknown as THREE.MeshStandardMaterial;
    const hairMat = afroMesh.material as unknown as THREE.MeshPhysicalMaterial;

    assert.equal(bodyMat.transparent, false);
    assert.equal(bodyMat.alphaMap, null);
    assert.equal(bodyMat.color.getHex(), 0xffffff, 'Grey #808080 multiplier should lift to white');

    assert.equal(classifyMaterialCategory('afro01', 'afro01Mesh'), 'hair');
    assert.equal(hairMat.alphaMap, null, 'Broken MakeHuman hair alphaMap should be dropped');
    assert.equal(hairMat.transparent, false);
    assert.ok(hairMat.alphaTest <= 0.2);
  });

  it('discovers and blends facial morph targets for hit, ko, and taunt', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.morphTargetDictionary = {
      jawOpen: 0,
      eyeBlinkLeft: 1,
      mouthSmileLeft: 2,
    };
    mesh.morphTargetInfluences = [0, 0, 0];

    const ctrl = new MorphExpressionController(mesh);
    assert.equal(ctrl.count, 3);

    for (let i = 0; i < 20; i++) ctrl.update('hit', 0.05);
    assert.ok(mesh.morphTargetInfluences[0] > 0.6, 'jawOpen should engage on hit');

    for (let i = 0; i < 20; i++) ctrl.update('ko', 0.05);
    assert.ok(mesh.morphTargetInfluences[1] > 0.6, 'eyeBlinkLeft should close on KO');

    for (let i = 0; i < 20; i++) ctrl.update('taunt', 0.05);
    assert.ok(mesh.morphTargetInfluences[2] > 0.5, 'mouthSmileLeft should engage on taunt');
  });
});
