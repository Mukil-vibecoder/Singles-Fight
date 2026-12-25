import * as THREE from 'three';
import type { CharacterMaterialSettings, CharacterMorphMap } from '../data/characters.ts';

export type MaterialCategory = 'skin' | 'eye' | 'hair' | 'fabric';

/**
 * Classifies a mesh/material by name covering Mixamo (Remy), Ready Player Me,
 * and MakeHuman (Mukil, Prathik, Sarvesh, Siddhesh, Vishva Dev) naming conventions.
 */
export function classifyMaterialCategory(materialName: string, meshName: string): MaterialCategory {
  const token = `${materialName} ${meshName}`.toLowerCase();

  // MakeHuman names eyeballs "high-polyMesh"
  if (/(cornea|eye(?!brow|lash)|iris|sclera|eyeball|pupil|lens|high-poly)/.test(token)) {
    return 'eye';
  }
  if (/(hair|mhair|afro|wig|lash|eyelash|brow|eyebrow|beard|mustache|scalp|braid)/.test(token)) {
    return 'hair';
  }
  if (
    /(skin|body|head|face|hand|arm|neck|torso_skin|wolf3d_skin|ear|mukil|prathik|sarvesh|siddhesh|vishva)/.test(
      token,
    )
  ) {
    return 'skin';
  }
  return 'fabric';
}

export function isTrouserMaterial(materialName: string, meshName: string): boolean {
  const token = `${materialName} ${meshName}`.toLowerCase();
  return /(pant|trouser|jean|short|bottom|legwear|cargo)/.test(token);
}

/**
 * Detects shirt/top garment meshes for P2 color tinting.
 */
export function isShirtMaterial(materialName: string, meshName: string): boolean {
  const token = `${materialName} ${meshName}`.toLowerCase();
  if (
    /(pant|trouser|jean|short|shoe|boot|sneaker|hair|afro|mhair|eye|brow|lash|glass|optical|skin|body|head|hand|face)/.test(
      token,
    )
  ) {
    return false;
  }
  return /(shirt|top|torso|jacket|vest|tee|sweater|upper|cloth|hoodie|coat|suit|casualsuit|tank_top|outfit|remy_top)/.test(
    token,
  );
}

/**
 * Returns true if a texture material appears to be a MakeHuman FBX export where
 * FBXLoader wrongly flags solid meshes (skin, suits, shoes, eyes, hair) as transparent
 * with an unusable alphaMap.
 */
function isMakeHumanMesh(materialName: string, meshName: string): boolean {
  const token = `${materialName} ${meshName}`.toLowerCase();
  return /(hair_0|mhair|afro|eyebrow0|casualsuit|high-poly|glasses_library|tbm_glasses|m_opticals|shoes0|pants_wool|tank_top|mukil|prathik|sarvesh|siddhesh|vishva)/.test(
    token,
  );
}

export interface UpgradedMaterialRecord {
  material: THREE.MeshStandardMaterial;
  category: MaterialCategory;
  baseEmissive: THREE.Color;
}

/**
 * Upgrades MeshStandardMaterial AND Mixamo/MakeHuman MeshPhongMaterial instances:
 * - Fixes MakeHuman's bogus transparent=true / broken alphaMap on solid skin, clothing, shoes & eyes
 * - Preserves real hair strands (uses gentle diffuse-alpha cutout instead of clipping hair bald!)
 * - Lifts neutral mid-grey (#808080 / #a3a3a3) diffuse multipliers on textured meshes so fighters match Remy's brightness
 * - Uses fast MeshStandardMaterial on large skin/fabric meshes and MeshPhysicalMaterial on eyes/hair
 */
export function upgradeCharacterMaterials(
  root: THREE.Object3D,
  settings: CharacterMaterialSettings,
): UpgradedMaterialRecord[] {
  const records: UpgradedMaterialRecord[] = [];
  const upgradedByUuid = new Map<string, UpgradedMaterialRecord>();
  let shirtTintedAny = false;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !obj.geometry.attributes.normal) {
      obj.geometry.computeVertexNormals();
    }
    obj.castShadow = true;
    obj.receiveShadow = true;

    const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = srcMats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshPhongMaterial)) {
        return m;
      }
      const existing = upgradedByUuid.get(m.uuid);
      if (existing) return existing.material;

      const category = classifyMaterialCategory(m.name, obj.name);
      const makeHuman = isMakeHumanMesh(m.name, obj.name);
      const isStd = m instanceof THREE.MeshStandardMaterial;

      const baseColor = m.color ? m.color.clone() : new THREE.Color(0xffffff);

      // MakeHuman exports dim neutral grey multipliers (#808080 on Sarvesh/Siddhesh skin, #a3a3a3 on hair/pants)
      // Lift neutral greys on textured meshes back to full brightness so they match Remy.
      if (m.map) {
        const isNeutral =
          Math.abs(baseColor.r - baseColor.g) < 0.04 &&
          Math.abs(baseColor.g - baseColor.b) < 0.04;
        if (isNeutral && baseColor.r > 0.12 && baseColor.r < 0.8) {
          baseColor.setRGB(1, 1, 1);
        }
      }

      const shouldTintShirt =
        settings.shirtTint !== undefined && isShirtMaterial(m.name, obj.name);
      const shouldTintTrouser =
        settings.trouserTint !== undefined && isTrouserMaterial(m.name, obj.name);

      if (shouldTintShirt && settings.shirtTint !== undefined) {
        const tint = new THREE.Color(settings.shirtTint);
        baseColor.multiply(tint.clone().lerp(new THREE.Color(0xffffff), 0.18));
        shirtTintedAny = true;
      } else if (shouldTintTrouser && settings.trouserTint !== undefined) {
        const tint = new THREE.Color(settings.trouserTint);
        baseColor.multiply(tint.clone().lerp(new THREE.Color(0xffffff), 0.22));
      } else if (category === 'hair' && settings.hairTint !== undefined) {
        const tint = new THREE.Color(settings.hairTint);
        baseColor.lerp(tint, 0.72);
      } else if (category === 'skin' && settings.skinTint !== undefined) {
        const tint = new THREE.Color(settings.skinTint);
        baseColor.multiply(tint);
      }

      // Only Remy's Hairmat/Eyelashmat should retain their FBX alphaMap;
      // MakeHuman's exported alphaMaps clip solid bodies/suits/eyes/hair invisible!
      const keepAlphaMap = category === 'hair' && !makeHuman && Boolean(m.alphaMap);

      const common: THREE.MeshStandardMaterialParameters = {
        name: m.name,
        color: baseColor,
        map: m.map,
        normalMap: m.normalMap,
        normalScale: m.normalScale ? m.normalScale.clone() : new THREE.Vector2(1, 1),
        roughnessMap: isStd ? m.roughnessMap : null,
        metalnessMap: isStd ? m.metalnessMap : null,
        aoMap: m.aoMap,
        aoMapIntensity: m.aoMapIntensity,
        emissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: m.emissiveMap,
        emissiveIntensity: m.emissiveIntensity ?? 0,
        alphaMap: keepAlphaMap ? m.alphaMap : null,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        roughness: isStd ? m.roughness : 0.72,
        metalness: isStd ? m.metalness : 0.02,
        side: m.side,
      };

      let upgraded: THREE.MeshStandardMaterial;

      if (category === 'eye') {
        const phys = new THREE.MeshPhysicalMaterial(common);
        phys.roughness = 0.06;
        phys.metalness = 0.02;
        phys.clearcoat = settings.eyeClearcoat;
        phys.clearcoatRoughness = 0.04;
        phys.ior = 1.44;
        phys.envMapIntensity = 1.6;
        phys.side = THREE.FrontSide;
        upgraded = phys;
      } else if (category === 'hair') {
        const phys = new THREE.MeshPhysicalMaterial(common);
        phys.side = THREE.DoubleSide;
        phys.depthWrite = true;
        if (keepAlphaMap) {
          // Mixamo Remy real hair alphaMap
          phys.alphaTest = 0.35;
          phys.transparent = false;
        } else {
          // MakeHuman hair/afro/eyebrow: drop broken alphaMap; use gentle cutout on diffuse RGBA if any
          phys.alphaMap = null;
          phys.alphaTest = 0.15;
          phys.transparent = false;
        }
        phys.roughness = settings.hairRoughness;
        phys.metalness = 0.04;
        phys.anisotropy = settings.hairAnisotropy;
        phys.anisotropyRotation = Math.PI * 0.5;
        upgraded = phys;
      } else if (category === 'skin') {
        const std = new THREE.MeshStandardMaterial(common);
        std.roughness = Math.min(0.66, settings.skinRoughness);
        std.metalness = 0.0;
        std.envMapIntensity = 0.9;
        std.side = THREE.FrontSide;
        upgraded = std;
      } else {
        const std = new THREE.MeshStandardMaterial(common);
        std.roughness = Math.max(0.74, settings.fabricRoughness);
        std.metalness = 0.0;
        // Double-sided clothing avoids thin cuff/hem culling without making meshes see-through
        std.side = makeHuman ? THREE.DoubleSide : m.side;
        upgraded = std;
      }

      const rec: UpgradedMaterialRecord = {
        material: upgraded,
        category,
        baseEmissive: upgraded.emissive.clone(),
      };
      upgradedByUuid.set(m.uuid, rec);
      records.push(rec);
      return upgraded;
    });

    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });

  if (settings.shirtTint !== undefined && !shirtTintedAny) {
    const firstFabric = records.find((r) => r.category === 'fabric');
    if (firstFabric) {
      const tint = new THREE.Color(settings.shirtTint);
      firstFabric.material.color.multiply(tint.clone().lerp(new THREE.Color(0xffffff), 0.18));
    }
  }

  return records;
}

export type ExpressionName = 'neutral' | 'hit' | 'ko' | 'taunt';

interface MorphTargetRef {
  mesh: THREE.Mesh;
  index: number;
  name: string;
}

const DEFAULT_MORPH_PATTERNS: Record<'hit' | 'ko' | 'taunt' | 'blink', ReadonlyArray<RegExp>> = {
  hit: [/jawopen/, /mouthopen/, /browdown/, /squint/, /pain/, /grimace/, /wince/, /oh/],
  ko: [/eyeblink/, /eyeclose/, /eyesclosed/, /jawopen/, /mouthfrown/, /sad/, /ko/],
  taunt: [/smile/, /smirk/, /browinnerup/, /browouterup/, /grin/, /angry/],
  blink: [/eyeblink/, /eyeclose/, /blink/],
};

/**
 * Discovers and smoothly blends facial morph targets (blendshapes) for
 * hit reactions, KO expressions, intro/victory taunts, and natural eye blinks.
 */
export class MorphExpressionController {
  private readonly targets: Record<'hit' | 'ko' | 'taunt' | 'blink', MorphTargetRef[]> = {
    hit: [],
    ko: [],
    taunt: [],
    blink: [],
  };
  private readonly allRefs: MorphTargetRef[] = [];
  private readonly weights: Record<'hit' | 'ko' | 'taunt' | 'blink', number> = {
    hit: 0,
    ko: 0,
    taunt: 0,
    blink: 0,
  };
  private blinkTimer = 2.4;
  private blinkRemaining = 0;

  constructor(root: THREE.Object3D, morphMap?: CharacterMorphMap) {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const dict = obj.morphTargetDictionary;
      const influences = obj.morphTargetInfluences;
      if (!dict || !influences) return;

      for (const [name, index] of Object.entries(dict)) {
        const ref: MorphTargetRef = { mesh: obj, index, name };
        this.allRefs.push(ref);
        const lower = name.toLowerCase();

        for (const group of ['hit', 'ko', 'taunt', 'blink'] as const) {
          const explicit = morphMap?.[group];
          const matchedExplicit = explicit?.some((e) => lower === e.toLowerCase());
          const matchedPattern = DEFAULT_MORPH_PATTERNS[group].some((re) => re.test(lower));
          if (matchedExplicit || matchedPattern) {
            this.targets[group].push(ref);
          }
        }
      }
    });
  }

  get count(): number {
    return this.allRefs.length;
  }

  update(expression: ExpressionName, dt: number): void {
    if (this.allRefs.length === 0) return;

    if (expression === 'neutral' || expression === 'taunt') {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkRemaining = 0.14;
        this.blinkTimer = 2.6 + Math.random() * 2.4;
      }
    } else {
      this.blinkRemaining = 0;
    }

    const goalHit = expression === 'hit' ? 0.95 : 0;
    const goalKo = expression === 'ko' ? 0.9 : 0;
    const goalTaunt = expression === 'taunt' ? 0.8 : 0;
    const goalBlink = this.blinkRemaining > 0 ? 1.0 : 0;
    if (this.blinkRemaining > 0) this.blinkRemaining -= dt;

    const blend = Math.min(1, dt * 14);
    this.weights.hit += (goalHit - this.weights.hit) * blend;
    this.weights.ko += (goalKo - this.weights.ko) * blend;
    this.weights.taunt += (goalTaunt - this.weights.taunt) * blend;
    this.weights.blink += (goalBlink - this.weights.blink) * Math.min(1, dt * 24);

    for (const ref of this.allRefs) {
      if (ref.mesh.morphTargetInfluences) {
        ref.mesh.morphTargetInfluences[ref.index] = 0;
      }
    }

    for (const group of ['hit', 'ko', 'taunt', 'blink'] as const) {
      const w = this.weights[group];
      if (w < 0.005) continue;
      for (const ref of this.targets[group]) {
        const inf = ref.mesh.morphTargetInfluences;
        if (!inf) continue;
        inf[ref.index] = Math.min(1, Math.max(inf[ref.index], w * (group === 'hit' ? 0.85 : 0.9)));
      }
    }
  }
}
