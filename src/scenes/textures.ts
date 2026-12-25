import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Classic South Indian school glazed mint-teal lower dado ceramic tiles with grout,
 * subtle gloss variation, and light hard-water staining near the bottom.
 */
export function createDadoTileTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cols = 4;
  const rows = 4;
  const cell = size / cols;
  const rand = seededRand(4021);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Grout background
  ctx.fillStyle = '#53625d';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  const grout = 5;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cell + grout * 0.5;
      const y = r * cell + grout * 0.5;
      const w = cell - grout;
      const h = cell - grout;

      const hueShift = (rand() - 0.5) * 10;
      const sat = 28 + (rand() - 0.5) * 6;
      const light = 46 + (rand() - 0.5) * 7;
      ctx.fillStyle = `hsl(${168 + hueShift}, ${sat}%, ${light}%)`;
      ctx.fillRect(x, y, w, h);

      // Subtle ceramic sheen gradient per tile
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, 'rgba(230,255,248,0.13)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(18,38,34,0.14)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Raised tile face in bump
      bCtx.fillStyle = '#eaeaea';
      bCtx.fillRect(x + 2, y + 2, w - 4, h - 4);

      // Glossy glaze in roughness (dark = shiny)
      const rv = Math.floor(60 + rand() * 38);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, w, h);

      // Tiny water speckling
      for (let s = 0; s < 14; s++) {
        const sx = x + rand() * w;
        const sy = y + rand() * h;
        const sr = 1 + rand() * 3.5;
        ctx.fillStyle = `rgba(218, 224, 210, ${rand() * 0.08})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  for (const t of [map, bumpMap, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap, roughnessMap };
}

/**
 * Weathered warm lime-washed plaster upper wall texture typical of South Indian schools.
 */
export function createPlasterWallTexture(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = seededRand(8871);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#d3cbb4';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle patchy limewash blooms
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 18 + rand() * 64;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    const tone = rand() > 0.5 ? 'rgba(235, 228, 206, 0.08)' : 'rgba(130, 128, 106, 0.08)';
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Slight damp streaks near lower edge
  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const w = 10 + rand() * 28;
    const h = 40 + rand() * 110;
    const g = ctx.createLinearGradient(0, size - h, 0, size);
    g.addColorStop(0, 'rgba(72, 86, 76, 0)');
    g.addColorStop(1, 'rgba(62, 74, 65, 0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(x, size - h, w, h);
  }

  // Fine plaster grain
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * 0.08;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,250,235,${a})` : `rgba(80,74,60,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  for (const t of [map, roughnessMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap };
}

/**
 * Classic South Indian speckled mosaic / terrazzo cement floor tile texture
 * with wet puddle transparency so the planar Reflector underneath shines realistically.
 */
export function createMosaicFloorTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cells = 2;
  const cell = size / cells;
  const rand = seededRand(5150);

  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  ctx.fillStyle = '#4e5451';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#bcbcbc'; // ~74% opaque so ~26% reflection shows globally
  aCtx.fillRect(0, 0, size, size);

  const chipColors = ['#d8d1c2', '#6a706b', '#8e624d', '#b8b1a0', '#3d4542', '#9ea89e'];
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const x = c * cell + 3;
      const y = r * cell + 3;
      const w = cell - 6;
      const h = cell - 6;

      ctx.fillStyle = (r + c) % 2 === 0 ? '#8c9085' : '#80857a';
      ctx.fillRect(x, y, w, h);

      // Terrazzo stone chips
      for (let k = 0; k < 210; k++) {
        const cx = x + rand() * w;
        const cy = y + rand() * h;
        const cw = 3 + rand() * 8;
        const ch = 2 + rand() * 7;
        ctx.fillStyle = chipColors[Math.floor(rand() * chipColors.length)];
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rand() * Math.PI);
        ctx.fillRect(-cw * 0.5, -ch * 0.5, cw, ch);
        ctx.restore();
      }
    }
  }

  // Wet puddle zones: lower alpha (more mirror reflection) + darker roughness
  for (let p = 0; p < 5; p++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 58 + rand() * 90;

    const ag = aCtx.createRadialGradient(px, py, pr * 0.15, px, py, pr);
    ag.addColorStop(0, 'rgba(110, 110, 110, 0.95)');
    ag.addColorStop(1, 'rgba(188, 188, 188, 0)');
    aCtx.fillStyle = ag;
    aCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);

    const rg = rCtx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
    rg.addColorStop(0, 'rgba(20, 20, 20, 0.9)');
    rg.addColorStop(1, 'rgba(144, 144, 144, 0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  const alphaMap = new THREE.CanvasTexture(aCanvas);
  for (const t of [map, roughnessMap, alphaMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 4);
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, roughnessMap, alphaMap };
}

/**
 * Painted faded steel stall door texture with subtle wear and bottom splash darkening.
 */
export function createStallDoorTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const rand = seededRand(9921);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#385d66';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical brushed paint streaks
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(210,235,235,0.04)' : 'rgba(15,28,32,0.06)';
    ctx.fillRect(rand() * w, 0, 2 + rand() * 8, h);
  }

  // Bottom damp wear
  const botGrad = ctx.createLinearGradient(0, h - 120, 0, h);
  botGrad.addColorStop(0, 'rgba(18, 28, 28, 0)');
  botGrad.addColorStop(1, 'rgba(16, 22, 22, 0.42)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h - 120, w, 120);

  // Top & middle inset border lines
  ctx.strokeStyle = 'rgba(14, 30, 34, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 22, w - 36, h - 44);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Classic painted school wall stencil sign ("BOYS" / "WASHROOM").
 */
export function createSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f3b40';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#d4c391';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#f2ead3';
  ctx.font = '800 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);

  ctx.fillStyle = '#d4c391';
  ctx.font = '700 24px sans-serif';
  ctx.fillText(subtitle, 256, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
