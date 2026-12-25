import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  createDadoTileTextures,
  createMosaicFloorTextures,
  createPlasterWallTexture,
  createSignTexture,
  createStallDoorTexture,
} from './textures.ts';

export type ArenaMood = 'afternoon' | 'golden' | 'dusk' | 'cloudy' | 'finale';

export interface BathroomArena {
  group: THREE.Group;
  setMood(mood: ArenaMood): void;
  update(elapsedSec: number): void;
  dispose(): void;
}

/**
 * Builds an atmospheric late-afternoon South Indian school bathroom arena:
 * - Glazed mint-teal lower dado tiles + warm weathered lime-plaster upper walls
 * - Real-time Reflector wet floor beneath a translucent terrazzo mosaic overlay
 * - 3 back-wall stalls (steel doors, vents, latches, one slightly ajar)
 * - Left-side concrete trough washbasin with steel taps, bucket & mug, and Reflector mirror
 * - High barred/louvered right-wall window casting ONE dramatic golden afternoon light shaft
 *   plus volumetric god-ray cone and drifting dust motes
 */
export function buildBathroomArena(): BathroomArena {
  const group = new THREE.Group();

  const roomW = 13.6;
  const roomD = 7.4;
  const roomH = 4.65;
  const dadoH = 1.62;
  const backZ = -2.85;
  const leftX = -roomW * 0.5;
  const rightX = roomW * 0.5;

  const dadoTex = createDadoTileTextures();
  const plasterTex = createPlasterWallTexture();
  const floorTex = createMosaicFloorTextures();
  const stallDoorTex = createStallDoorTexture();
  const signTex = createSignTexture('BOYS', 'WASHROOM · BLOCK B');

  const cloneRepeat = (tex: THREE.CanvasTexture, rx: number, ry: number) => {
    const t = tex.clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return t;
  };

  // --- FLOOR WITH REAL-TIME REFLECTIONS (256x256 softly blurred through terrazzo overlay) ---
  const floorReflector = new Reflector(new THREE.PlaneGeometry(roomW, roomD), {
    clipBias: 0.004,
    textureWidth: 256,
    textureHeight: 256,
    color: 0x778985,
  });
  floorReflector.rotation.x = -Math.PI * 0.5;
  floorReflector.position.set(0, -0.004, backZ + roomD * 0.5);
  group.add(floorReflector);

  // Translucent wet mosaic overlay so fighters & window light reflect realistically in puddles
  const mosaicMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    roughnessMap: floorTex.roughnessMap,
    alphaMap: floorTex.alphaMap,
    transparent: true,
    opacity: 0.92,
    roughness: 0.36,
    metalness: 0.1,
    envMapIntensity: 1.0,
  });
  const mosaicFloor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), mosaicMat);
  mosaicFloor.rotation.x = -Math.PI * 0.5;
  mosaicFloor.position.set(0, 0, backZ + roomD * 0.5);
  mosaicFloor.receiveShadow = true;
  group.add(mosaicFloor);

  // Dark recessed border trim along lane front/back for grounded framing
  const drainGrate = new THREE.Mesh(
    new THREE.BoxGeometry(8.8, 0.015, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x262c2b, roughness: 0.55, metalness: 0.72 }),
  );
  drainGrate.position.set(0, 0.005, backZ + 0.32);
  drainGrate.receiveShadow = true;
  group.add(drainGrate);

  // --- WALLS (Dado lower + Plaster upper) ---
  const makeWall = (
    w: number,
    h: number,
    isDado: boolean,
    repX: number,
    repY: number,
  ): THREE.Mesh => {
    const mat = isDado
      ? new THREE.MeshStandardMaterial({
          map: cloneRepeat(dadoTex.map, repX, repY),
          bumpMap: cloneRepeat(dadoTex.bumpMap, repX, repY),
          bumpScale: 0.025,
          roughnessMap: cloneRepeat(dadoTex.roughnessMap, repX, repY),
          roughness: 0.32,
          metalness: 0.08,
        })
      : new THREE.MeshStandardMaterial({
          map: cloneRepeat(plasterTex.map, repX, repY),
          roughnessMap: cloneRepeat(plasterTex.roughnessMap, repX, repY),
          roughness: 0.92,
          metalness: 0.02,
        });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.receiveShadow = true;
    return m;
  };

  // Back Wall
  const backDado = makeWall(roomW, dadoH, true, 8.5, 1.0);
  backDado.position.set(0, dadoH * 0.5, backZ);
  group.add(backDado);

  const backUpper = makeWall(roomW, roomH - dadoH, false, 4.2, 1.2);
  backUpper.position.set(0, dadoH + (roomH - dadoH) * 0.5, backZ);
  group.add(backUpper);

  // Dado border cap rail (dark glazed maroon/slate strip classic in Indian schools)
  const capMat = new THREE.MeshStandardMaterial({ color: 0x263f3d, roughness: 0.28, metalness: 0.15 });
  const backCap = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.075, 0.05), capMat);
  backCap.position.set(0, dadoH, backZ + 0.02);
  group.add(backCap);

  // Left Wall (washbasin + mirror wall)
  const leftDado = makeWall(roomD, dadoH, true, 4.6, 1.0);
  leftDado.rotation.y = Math.PI * 0.5;
  leftDado.position.set(leftX, dadoH * 0.5, backZ + roomD * 0.5);
  group.add(leftDado);

  const leftUpper = makeWall(roomD, roomH - dadoH, false, 2.4, 1.2);
  leftUpper.rotation.y = Math.PI * 0.5;
  leftUpper.position.set(leftX, dadoH + (roomH - dadoH) * 0.5, backZ + roomD * 0.5);
  group.add(leftUpper);

  const leftCap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, roomD), capMat);
  leftCap.position.set(leftX + 0.02, dadoH, backZ + roomD * 0.5);
  group.add(leftCap);

  // Right Wall (with cutout frame around the single high window)
  const rightDado = makeWall(roomD, dadoH, true, 4.6, 1.0);
  rightDado.rotation.y = -Math.PI * 0.5;
  rightDado.position.set(rightX, dadoH * 0.5, backZ + roomD * 0.5);
  group.add(rightDado);

  const rightUpper = makeWall(roomD, roomH - dadoH, false, 2.4, 1.2);
  rightUpper.rotation.y = -Math.PI * 0.5;
  rightUpper.position.set(rightX, dadoH + (roomH - dadoH) * 0.5, backZ + roomD * 0.5);
  group.add(rightUpper);

  const rightCap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, roomD), capMat);
  rightCap.position.set(rightX - 0.02, dadoH, backZ + roomD * 0.5);
  group.add(rightCap);

  // Ceiling (weathered concrete slab + beam)
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(roomW, roomD),
    new THREE.MeshStandardMaterial({ color: 0xb5ae9b, roughness: 0.96 }),
  );
  ceiling.rotation.x = Math.PI * 0.5;
  ceiling.position.set(0, roomH, backZ + roomD * 0.5);
  group.add(ceiling);

  // Exposed concrete ceiling beam + PVC overhead pipe
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x999280, roughness: 0.94 });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.28, 0.34), beamMat);
  beam.position.set(0, roomH - 0.14, backZ + 1.45);
  group.add(beam);

  const pvcMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d1, roughness: 0.48, metalness: 0.05 });
  const ceilingPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, roomW - 0.2, 12), pvcMat);
  ceilingPipe.rotation.z = Math.PI * 0.5;
  ceilingPipe.position.set(0, 3.85, backZ + 0.12);
  group.add(ceilingPipe);

  // Unlit/dim classic tubelight fixture mounted on back wall (atmospheric prop only — main light is the window!)
  const tubeHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.07, 0.09),
    new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.65 }),
  );
  tubeHousing.position.set(-1.35, 3.45, backZ + 0.06);
  group.add(tubeHousing);

  const tubeBulb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 1.38, 10),
    new THREE.MeshStandardMaterial({
      color: 0xeaf6f4,
      emissive: 0xaad6d4,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );
  tubeBulb.rotation.z = Math.PI * 0.5;
  tubeBulb.position.set(-1.35, 3.4, backZ + 0.08);
  group.add(tubeBulb);

  // School Washroom Sign
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 0.52, 0.04),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 }),
  );
  signMesh.position.set(-2.55, 2.72, backZ + 0.03);
  group.add(signMesh);

  // --- 3 CLASSIC BATHROOM STALLS (back right/center) ---
  const partitionMat = new THREE.MeshStandardMaterial({ color: 0x7c8a85, roughness: 0.68, metalness: 0.05 });
  const steelFrameMat = new THREE.MeshStandardMaterial({ color: 0x2a454d, roughness: 0.48, metalness: 0.45 });
  const stallDoorMat = new THREE.MeshStandardMaterial({
    map: stallDoorTex,
    roughness: 0.44,
    metalness: 0.38,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb89649, roughness: 0.35, metalness: 0.85 });

  const stallStartX = 0.05;
  const stallWidth = 1.48;
  const stallDepth = 1.25;
  const stallHeight = 2.28;
  const stallCount = 3;

  for (let i = 0; i < stallCount; i++) {
    const sx = stallStartX + i * stallWidth;
    const stallGroup = new THREE.Group();
    stallGroup.position.set(sx, 0, backZ);
    group.add(stallGroup);

    // Side dividing wall
    if (i === 0) {
      const leftPart = new THREE.Mesh(new THREE.BoxGeometry(0.11, stallHeight, stallDepth), partitionMat);
      leftPart.position.set(0, stallHeight * 0.5, stallDepth * 0.5);
      leftPart.castShadow = true;
      leftPart.receiveShadow = true;
      stallGroup.add(leftPart);
    }

    const rightPart = new THREE.Mesh(new THREE.BoxGeometry(0.11, stallHeight, stallDepth), partitionMat);
    rightPart.position.set(stallWidth, stallHeight * 0.5, stallDepth * 0.5);
    rightPart.castShadow = true;
    rightPart.receiveShadow = true;
    stallGroup.add(rightPart);

    // Front steel lintel header
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(stallWidth, 0.14, 0.12), steelFrameMat);
    lintel.position.set(stallWidth * 0.5, stallHeight - 0.07, stallDepth);
    lintel.castShadow = true;
    stallGroup.add(lintel);

    // Recessed stall interior details (flush pipe + white cistern silhouette)
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 8), pvcMat);
    pipe.position.set(stallWidth * 0.5, 1.1, 0.1);
    stallGroup.add(pipe);

    const cistern = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.34, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xe6e5df, roughness: 0.28 }),
    );
    cistern.position.set(stallWidth * 0.5, 1.85, 0.16);
    stallGroup.add(cistern);

    // Hinged steel stall door (raised gap at bottom for authenticity; middle door slightly ajar!)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(0.12, 0.22, stallDepth);
    if (i === 1) {
      doorPivot.rotation.y = 0.36; // ajar inward slightly
    } else if (i === 2) {
      doorPivot.rotation.y = 0.07;
    }
    stallGroup.add(doorPivot);

    const doorW = stallWidth - 0.24;
    const doorH = stallHeight - 0.42;
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.05), stallDoorMat);
    doorMesh.position.set(doorW * 0.5, doorH * 0.5, 0);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;
    doorPivot.add(doorMesh);

    // Louvered vent slats near top of door
    for (let v = 0; v < 4; v++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.45, 0.032, 0.07), steelFrameMat);
      slat.position.set(doorW * 0.5, doorH - 0.28 - v * 0.075, 0);
      doorPivot.add(slat);
    }

    // Brass slide bolt latch
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.065), brassMat);
    latch.position.set(doorW - 0.12, 0.92, 0.035);
    doorPivot.add(latch);
  }

  // --- WASHBASIN COUNTER & REAL-TIME MIRROR (Back-left wall) ---
  const sinkGroup = new THREE.Group();
  sinkGroup.position.set(-3.25, 0, backZ + 0.52);
  group.add(sinkGroup);

  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x3b403f, roughness: 0.24, metalness: 0.18 });
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.11, 0.72), graniteMat);
  counterTop.position.y = 0.86;
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  sinkGroup.add(counterTop);

  // Two masonry pedestal legs
  for (const lx of [-1.35, 1.35]) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.86, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x5c6864, roughness: 0.62 }),
    );
    leg.position.set(lx, 0.43, -0.02);
    leg.castShadow = true;
    sinkGroup.add(leg);
  }

  // Opposite reflection-backdrop wall behind the camera so the wall mirror shows a lit bathroom
  // instead of dark void (placed behind max camera Z so it never blocks camera view).
  const rearDado = makeWall(roomW, dadoH, true, 8.5, 1.0);
  rearDado.rotation.y = Math.PI;
  rearDado.position.set(0, dadoH * 0.5, 10.6);
  group.add(rearDado);

  const rearUpper = makeWall(roomW, roomH - dadoH, false, 4.2, 1.2);
  rearUpper.rotation.y = Math.PI;
  rearUpper.position.set(0, dadoH + (roomH - dadoH) * 0.5, 10.6);
  group.add(rearUpper);

  // Two ceramic sinks + chrome taps + PVC S-bend drains (seated cleanly ON top of granite counter)
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd1d4, roughness: 0.22, metalness: 0.92 });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xeae9e3, roughness: 0.2 });
  const darkHoleMat = new THREE.MeshStandardMaterial({ color: 0x1b2121, roughness: 0.8 });
  for (const bx of [-0.72, 0.72]) {
    const basin = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.46), porcelainMat);
    basin.position.set(bx, 0.985, 0.02);
    basin.castShadow = true;
    basin.receiveShadow = true;
    sinkGroup.add(basin);

    const bowl = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34), darkHoleMat);
    bowl.rotation.x = -Math.PI * 0.5;
    bowl.position.set(bx, 1.057, 0.02);
    sinkGroup.add(bowl);

    const faucetBase = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.2, 10), chromeMat);
    faucetBase.position.set(bx, 1.02, -0.24);
    sinkGroup.add(faucetBase);

    const spout = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.03, 0.22), chromeMat);
    spout.position.set(bx, 1.11, -0.15);
    sinkGroup.add(spout);

    const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.82, 8), pvcMat);
    drain.position.set(bx, 0.41, -0.14);
    sinkGroup.add(drain);
  }

  // Real-time Wall MIRROR above the washbasins
  const mirrorW = 2.86;
  const mirrorH = 1.08;
  const mirrorY = 1.92;
  const mirrorZ = backZ + 0.06;
  const mirrorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(mirrorW + 0.14, mirrorH + 0.14, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x263235, roughness: 0.36, metalness: 0.65 }),
  );
  mirrorFrame.position.set(-3.25, mirrorY, mirrorZ - 0.035);
  group.add(mirrorFrame);

  const wallMirror = new Reflector(new THREE.PlaneGeometry(mirrorW, mirrorH), {
    clipBias: 0.005,
    textureWidth: 160,
    textureHeight: 80,
    color: 0xc2cfcc,
  });
  // Throttle distant wall mirror reflection to every 3rd frame for huge FPS gain
  const origMirrorRender = wallMirror.onBeforeRender;
  let mirrorTick = 0;
  wallMirror.onBeforeRender = function (...args) {
    mirrorTick += 1;
    if (mirrorTick % 3 !== 1) return;
    origMirrorRender.apply(this, args);
  };
  wallMirror.position.set(-3.25, mirrorY, mirrorZ + 0.01);
  group.add(wallMirror);

  // Subtle dusty glass vignette strip on bottom edge of mirror
  const grimeBar = new THREE.Mesh(
    new THREE.PlaneGeometry(mirrorW, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x263736, transparent: true, opacity: 0.2 }),
  );
  grimeBar.position.set(-3.25, mirrorY - mirrorH * 0.5 + 0.05, mirrorZ + 0.015);
  group.add(grimeBar);

  // Authentic South Indian school prop: blue plastic bucket + mug tucked near left wall
  const bucketMat = new THREE.MeshStandardMaterial({ color: 0x1f6aa5, roughness: 0.42, metalness: 0.05 });
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.165, 0.38, 16), bucketMat);
  bucket.position.set(-5.35, 0.19, backZ + 1.05);
  bucket.castShadow = true;
  bucket.receiveShadow = true;
  group.add(bucket);

  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.072, 0.16, 12),
    new THREE.MeshStandardMaterial({ color: 0xcf4a3c, roughness: 0.45 }),
  );
  mug.position.set(-4.95, 0.08, backZ + 1.25);
  mug.castShadow = true;
  group.add(mug);

  // --- SINGLE DRAMATIC HIGH WINDOW + GOLDEN SUNLIGHT SHAFT (Right wall) ---
  const winY = 3.15;
  const winZ = backZ + 2.85;
  const winH = 1.18;
  const winW = 1.95;

  // Glowing frosted window pane (warm late-afternoon sky)
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe6b8 });
  const windowPane = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), windowGlowMat);
  windowPane.rotation.y = -Math.PI * 0.5;
  windowPane.position.set(rightX - 0.03, winY, winZ);
  group.add(windowPane);

  // Concrete outer window frame
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x4b514c, roughness: 0.85 });
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, winW + 0.18), frameMat);
  topFrame.position.set(rightX - 0.06, winY + winH * 0.5, winZ);
  group.add(topFrame);
  const botFrame = topFrame.clone();
  botFrame.position.y = winY - winH * 0.5;
  group.add(botFrame);
  const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, winH, 0.12), frameMat);
  leftFrame.position.set(rightX - 0.06, winY, winZ - winW * 0.5);
  group.add(leftFrame);
  const rightFrame = leftFrame.clone();
  rightFrame.position.z = winZ + winW * 0.5;
  group.add(rightFrame);

  // Classic Indian school horizontal iron grill bars & louver slats
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2221, roughness: 0.65, metalness: 0.72 });
  for (let b = -2; b <= 2; b++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, winW, 6), ironMat);
    bar.rotation.x = Math.PI * 0.5;
    bar.position.set(rightX - 0.07, winY + b * 0.21, winZ);
    group.add(bar);
  }
  for (let s = -2; s <= 2; s++) {
    const vBar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, winH, 6), ironMat);
    vBar.position.set(rightX - 0.07, winY, winZ + s * 0.36);
    group.add(vBar);
  }

  // --- LIGHTING (One dominant warm window shaft + cool teal tile bounce) ---
  const hemiLight = new THREE.HemisphereLight(0x9dc9c3, 0x38504d, 0.95);
  group.add(hemiLight);

  // Subtle ambient bounce so shadowed fighters still pop crisply
  const ambient = new THREE.AmbientLight(0x63827e, 0.54);
  group.add(ambient);

  // The ONE hero window key light casting dramatic diagonal afternoon shadows
  const windowLight = new THREE.SpotLight(0xffcf8b, 92, 22, Math.PI * 0.31, 0.52, 1.35);
  windowLight.position.set(rightX - 0.15, winY + 0.1, winZ + 0.3);
  windowLight.target.position.set(-1.35, 0.0, 0.05);
  windowLight.castShadow = true;
  windowLight.shadow.mapSize.set(512, 512);
  windowLight.shadow.bias = -0.0005;
  windowLight.shadow.normalBias = 0.02;
  group.add(windowLight);
  group.add(windowLight.target);

  // Soft cool rim fill from opposite side for Tekken 8 fighter readability
  const rimLight = new THREE.DirectionalLight(0x8ad3d6, 1.05);
  rimLight.position.set(-6.0, 2.8, 3.6);
  group.add(rimLight);

  // Warm front key bounce so faces, hair, and uniforms read clearly across the whole lane
  const frontFill = new THREE.DirectionalLight(0xffeed6, 0.82);
  frontFill.position.set(2.5, 2.4, 5.5);
  group.add(frontFill);

  // --- VOLUMETRIC SUNBEAM GOD-RAY CONE ---
  const beamGeo = new THREE.ConeGeometry(2.65, 9.6, 28, 1, true);
  beamGeo.translate(0, -4.8, 0);
  const beamShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd796) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 2.15);
        float vertical = smoothstep(0.0, 0.52, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float shimmer = 0.94 + 0.06 * sin(uTime * 0.7 + vUv.x * 12.0);
        float alpha = fresnel * vertical * 0.11 * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const sunbeam = new THREE.Mesh(beamGeo, beamShaderMat);
  sunbeam.position.set(rightX - 0.1, winY, winZ);
  const dir = new THREE.Vector3(-1.35 - (rightX - 0.1), -0.2 - winY, 0.1 - winZ).normalize();
  sunbeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  group.add(sunbeam);

  // --- DRIFTING DUST MOTES IN SUNBEAM ---
  const dustCount = 40;
  const dustPos = new Float32Array(dustCount * 3);
  const dustBase = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const t = Math.random();
    const x = THREE.MathUtils.lerp(rightX - 0.4, -2.5, t) + (Math.random() - 0.5) * 1.8;
    const y = THREE.MathUtils.lerp(winY + 0.2, 0.3, t) + (Math.random() - 0.5) * 1.4;
    const z = THREE.MathUtils.lerp(winZ, 0.1, t) + (Math.random() - 0.5) * 1.6;
    dustBase[i * 3] = dustPos[i * 3] = x;
    dustBase[i * 3 + 1] = dustPos[i * 3 + 1] = y;
    dustBase[i * 3 + 2] = dustPos[i * 3 + 2] = z;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe4ad,
    size: 0.045,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  const MOOD_PRESETS: Record<
    ArenaMood,
    { keyColor: number; keyIntensity: number; hemiSky: number; beamColor: number; winColor: number }
  > = {
    afternoon: { keyColor: 0xffcf8b, keyIntensity: 92, hemiSky: 0x88b3ad, beamColor: 0xffd796, winColor: 0xffe6b8 },
    golden: { keyColor: 0xffb35c, keyIntensity: 108, hemiSky: 0x8a9d96, beamColor: 0xffbc69, winColor: 0xffd896 },
    dusk: { keyColor: 0xff9361, keyIntensity: 84, hemiSky: 0x5c7a85, beamColor: 0xff8d5e, winColor: 0xffb48f },
    cloudy: { keyColor: 0xd9e8e6, keyIntensity: 68, hemiSky: 0x8da6a8, beamColor: 0xd5ece8, winColor: 0xe6f2f0 },
    finale: { keyColor: 0xff7b47, keyIntensity: 118, hemiSky: 0x6f6e8a, beamColor: 0xff8c52, winColor: 0xffc096 },
  };

  return {
    group,
    setMood(mood: ArenaMood) {
      const m = MOOD_PRESETS[mood];
      windowLight.color.setHex(m.keyColor);
      windowLight.intensity = m.keyIntensity;
      hemiLight.color.setHex(m.hemiSky);
      beamShaderMat.uniforms.uColor.value.setHex(m.beamColor);
      windowGlowMat.color.setHex(m.winColor);
    },
    update(elapsedSec: number) {
      beamShaderMat.uniforms.uTime.value = elapsedSec;
      const arr = dustGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < dustCount; i++) {
        const i3 = i * 3;
        arr[i3] = dustBase[i3] + Math.sin(elapsedSec * 0.35 + i * 1.7) * 0.16;
        arr[i3 + 1] = dustBase[i3 + 1] + Math.cos(elapsedSec * 0.28 + i * 2.1) * 0.14;
        arr[i3 + 2] = dustBase[i3 + 2] + Math.sin(elapsedSec * 0.22 + i * 0.9) * 0.12;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
    dispose() {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          const m = obj.material;
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m.dispose();
        }
      });
      dadoTex.map.dispose();
      dadoTex.bumpMap.dispose();
      dadoTex.roughnessMap.dispose();
      plasterTex.map.dispose();
      plasterTex.roughnessMap.dispose();
      floorTex.map.dispose();
      floorTex.roughnessMap.dispose();
      floorTex.alphaMap.dispose();
      stallDoorTex.dispose();
      signTex.dispose();
    },
  };
}
