import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterConfig } from '../data/characters.ts';
import { assetUrl } from '../utils/assetUrl.ts';

export interface NormalizationResult {
  scaleApplied: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  normalizedHeight: number;
}

/**
 * Pure, testable normalization helper:
 * - Uniformly scales root so bounding box height equals `targetHeight * scaleMultiplier`
 *   (e.g. Mixamo FBX ~175cm -> scale ~0.01 -> ~1.75m)
 * - Centers X/Z pivot at midpoint of feet
 * - Shifts Y so `box.min.y === 0` (exact floor alignment)
 */
export function normalizeCharacterScene(
  root: THREE.Object3D,
  targetHeight = 1.74,
  scaleMultiplier = 1.0,
  facingOffsetY = 0,
): NormalizationResult {
  root.position.set(0, 0, 0);
  root.rotation.set(0, facingOffsetY, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return { scaleApplied: 1, offsetX: 0, offsetY: 0, offsetZ: 0, normalizedHeight: 0 };
  }

  const size = new THREE.Vector3();
  box.getSize(size);

  const desiredHeight = Math.max(0.1, targetHeight * scaleMultiplier);
  const rawHeight = Math.max(1e-4, size.y);
  const scaleApplied = desiredHeight / rawHeight;

  root.scale.setScalar(scaleApplied);
  root.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  const offsetX = -scaledCenter.x;
  const offsetY = -scaledBox.min.y;
  const offsetZ = -scaledCenter.z;

  root.position.set(offsetX, offsetY, offsetZ);
  root.updateMatrixWorld(true);

  return {
    scaleApplied,
    offsetX,
    offsetY,
    offsetZ,
    normalizedHeight: scaledBox.max.y - scaledBox.min.y,
  };
}

/**
 * Counts triangles across all Mesh / SkinnedMesh nodes in a scene subtree.
 */
export function countSceneTriangles(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry;
    if (!geo) return;
    if (geo.index) {
      total += geo.index.count / 3;
    } else if (geo.attributes.position) {
      total += geo.attributes.position.count / 3;
    }
  });
  return Math.round(total);
}

/**
 * Releases geometries, materials, and textures owned by an unused character Object3D subtree.
 */
export function disposeObject3DResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      materials.add(m);
      const record = m as unknown as Record<string, unknown>;
      for (const val of Object.values(record)) {
        if (val instanceof THREE.Texture) {
          textures.add(val);
        }
      }
    }
  });

  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

/**
 * Counts bones across SkinnedMesh skeletons / Bone nodes in a subtree.
 */
export function countSceneBones(root: THREE.Object3D): number {
  const seen = new Set<string>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) seen.add(obj.uuid);
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      for (const b of obj.skeleton.bones) seen.add(b.uuid);
    }
  });
  return seen.size;
}

/**
 * Clones materials uniquely for one character instance so tinting P2's shirt never mutates P1.
 */
function cloneMaterialsPerInstance(root: THREE.Object3D): void {
  const map = new Map<string, THREE.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = src.map((m) => {
      const existing = map.get(m.uuid);
      if (existing) return existing;
      const copy = m.clone();
      map.set(m.uuid, copy);
      return copy;
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
}

export interface LoadedCharacterAsset {
  scene: THREE.Group;
  embeddedClips: THREE.AnimationClip[];
  triangles: number;
  bones: number;
}

interface CachedModelEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export type AssetErrorHandler = (path: string, message: string) => void;

/**
 * Shared loader pipeline supporting BOTH Mixamo FBX and GLB/GLTF (DRACO, Meshopt, KTX2).
 * Caches each parsed 3D model so cloning Remy for P2 parses the 28 MB FBX only ONCE.
 */
export class CharacterLoader {
  private readonly gltfLoader: GLTFLoader;
  private readonly fbxLoader: FBXLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly modelCache = new Map<string, Promise<CachedModelEntry | null>>();
  private readonly clipCache = new Map<string, Promise<THREE.AnimationClip | null>>();
  private readonly availability = new Map<string, boolean>();
  private readonly onError?: AssetErrorHandler;

  constructor(renderer?: THREE.WebGLRenderer, onError?: AssetErrorHandler) {
    this.onError = onError;

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(assetUrl('decoders/draco/'));
    this.dracoLoader.preload();

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(assetUrl('decoders/basis/'));
    if (renderer) {
      this.ktx2Loader.detectSupport(renderer);
    }

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.fbxLoader = new FBXLoader();
  }

  getAvailability(modelPath: string): 'loaded' | 'fallback' | 'pending' {
    if (!this.availability.has(modelPath)) return 'pending';
    return this.availability.get(modelPath) ? 'loaded' : 'fallback';
  }

  private reportError(path: string, err: unknown): void {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[Asset Load Failed] ${path}:`, err);
    this.onError?.(path, msg);
  }

  private async fetchBinaryAsset(rawPath: string): Promise<{ buffer: ArrayBuffer; resolvedUrl: string }> {
    const resolvedUrl = assetUrl(rawPath);
    const res = await fetch(resolvedUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText || 'Error'} fetching ${resolvedUrl}`);
    }
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (ct.includes('text/html')) {
      throw new Error(
        `HTTP ${res.status} returned HTML (SPA fallback instead of binary asset) for ${resolvedUrl}`,
      );
    }
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 64) {
      throw new Error(`Asset too small (${buffer.byteLength} bytes) at ${resolvedUrl}`);
    }
    console.info(`[Asset Loaded] ${resolvedUrl} (${Math.round(buffer.byteLength / 1024)} KB)`);
    return { buffer, resolvedUrl };
  }

  private parseGLTFBuffer(buffer: ArrayBuffer, resourcePath: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.parse(buffer, resourcePath, resolve, reject);
    });
  }

  private loadRawModel(url: string): Promise<CachedModelEntry | null> {
    const cached = this.modelCache.get(url);
    if (cached) return cached;

    const promise = (async () => {
      try {
        const { buffer, resolvedUrl } = await this.fetchBinaryAsset(url);
        const dir = resolvedUrl.slice(0, resolvedUrl.lastIndexOf('/') + 1);
        if (url.toLowerCase().endsWith('.fbx')) {
          const fbx = this.fbxLoader.parse(buffer, dir);
          this.availability.set(url, true);
          return { scene: fbx, animations: fbx.animations ?? [] };
        }
        const gltf = await this.parseGLTFBuffer(buffer, dir);
        this.availability.set(url, true);
        return { scene: gltf.scene, animations: gltf.animations ?? [] };
      } catch (err) {
        this.availability.set(url, false);
        this.reportError(assetUrl(url), err);
        return null;
      }
    })();

    this.modelCache.set(url, promise);
    return promise;
  }

  async loadCharacter(config: CharacterConfig): Promise<LoadedCharacterAsset | null> {
    const entry = await this.loadRawModel(config.modelPath);
    if (!entry) return null;

    // Clone skeleton/hierarchy safely so P1 and P2 can share Remy.fbx cleanly
    const cloned = cloneSkinned(entry.scene) as THREE.Group;
    cloneMaterialsPerInstance(cloned);

    normalizeCharacterScene(cloned, config.targetHeight, config.scale, config.facingOffsetY);

    return {
      scene: cloned,
      embeddedClips: entry.animations,
      triangles: countSceneTriangles(cloned),
      bones: countSceneBones(cloned),
    };
  }

  async loadAnimationClip(url: string): Promise<THREE.AnimationClip | null> {
    const cached = this.clipCache.get(url);
    if (cached) return cached;

    const promise = (async () => {
      try {
        const { buffer, resolvedUrl } = await this.fetchBinaryAsset(url);
        const dir = resolvedUrl.slice(0, resolvedUrl.lastIndexOf('/') + 1);
        if (url.toLowerCase().endsWith('.fbx')) {
          const group = this.fbxLoader.parse(buffer, dir);
          const clip = group.animations[0] ?? null;
          if (!clip) {
            this.reportError(resolvedUrl, 'No animation clip found inside FBX');
          }
          return clip;
        }
        const gltf = await this.parseGLTFBuffer(buffer, dir);
        const clip = gltf.animations[0] ?? null;
        if (!clip) {
          this.reportError(resolvedUrl, 'No animation clip found inside GLB');
        }
        return clip;
      } catch (err) {
        this.reportError(assetUrl(url), err);
        return null;
      }
    })();

    this.clipCache.set(url, promise);
    return promise;
  }

  /**
   * Evicts cached raw models NOT used by either currently selected fighter.
   * Note: SkeletonUtils.clone() shares BufferGeometry and Texture references with the
   * template scene, so we intentionally do NOT call .dispose() on the shared template
   * here (which would destroy geometry/textures on active FighterViews or in-flight loads
   * during Skip Intro on slower connections like Vercel).
   */
  async releaseUnusedModels(keepPaths: ReadonlyArray<string>): Promise<number> {
    const keepSet = new Set(keepPaths);
    let evictedCount = 0;

    for (const url of Array.from(this.modelCache.keys())) {
      if (keepSet.has(url)) continue;
      this.modelCache.delete(url);
      this.availability.delete(url);
      evictedCount += 1;
    }

    if (evictedCount > 0) {
      console.info(
        `[CharacterLoader] Evicted ${evictedCount} unused model(s). Active cache: ${this.modelCache.size}`,
      );
    }
    return evictedCount;
  }

  getCachedModelCount(): number {
    return this.modelCache.size;
  }

  dispose(): void {
    for (const [, promise] of this.modelCache.entries()) {
      void promise.then((entry) => {
        if (entry) disposeObject3DResources(entry.scene);
      });
    }
    this.modelCache.clear();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
