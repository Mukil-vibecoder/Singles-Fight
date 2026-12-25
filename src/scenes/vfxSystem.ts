import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  scale0: number;
}

interface RingFlash {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

/**
 * Pooled 3D VFX system for crisp Tekken 8-style hit sparks, blue guard rings,
 * water-floor splash droplets, and landing dust puffs.
 */
export class VFXSystem {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly rings: RingFlash[] = [];
  private readonly maxParticles = 32;
  private readonly maxRings = 5;

  constructor() {
    const sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.18);
    for (let i = 0; i < this.maxParticles; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd06e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.3,
        gravity: 9.8,
        scale0: 1,
      });
    }

    const ringGeo = new THREE.RingGeometry(0.18, 0.28, 24);
    for (let i = 0; i < this.maxRings; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, life: 0, maxLife: 0.22, maxScale: 3.0 });
    }
  }

  private acquireParticle(): Particle | null {
    for (const p of this.particles) {
      if (p.life <= 0) return p;
    }
    return this.particles[0];
  }

  private acquireRing(): RingFlash | null {
    for (const r of this.rings) {
      if (r.life <= 0) return r;
    }
    return this.rings[0];
  }

  spawnHit(x: number, y: number, heavy: boolean, isKO: boolean): void {
    const count = isKO ? 26 : heavy ? 16 : 10;
    const ring = this.acquireRing();
    if (ring) {
      ring.mesh.position.set(x, y, 0.22);
      ring.mesh.scale.setScalar(0.35);
      ring.mesh.visible = true;
      ring.life = isKO ? 0.42 : heavy ? 0.26 : 0.18;
      ring.maxLife = ring.life;
      ring.maxScale = isKO ? 7.2 : heavy ? 4.4 : 2.6;
      const mat = ring.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isKO ? 0xff4038 : heavy ? 0xffae42 : 0xffe8a6);
      mat.opacity = 0.95;
    }

    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      if (!p) break;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (isKO ? 5.8 : heavy ? 4.6 : 3.2) * (0.55 + Math.random() * 0.7);
      p.mesh.position.set(x, y, 0.2 + (Math.random() - 0.5) * 0.2);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed + 1.2;
      p.vz = (Math.random() - 0.5) * 2.2;
      p.maxLife = isKO ? 0.52 : 0.24 + Math.random() * 0.14;
      p.life = p.maxLife;
      p.gravity = 9.0;
      p.scale0 = isKO ? 1.7 : heavy ? 1.3 : 0.85;
      p.mesh.visible = true;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isKO ? (i % 2 === 0 ? 0xff3b30 : 0xffdf7e) : heavy ? 0xffb347 : 0xfff1c4);
      mat.opacity = 1;
    }
  }

  spawnBlock(x: number, y: number): void {
    const ring = this.acquireRing();
    if (ring) {
      ring.mesh.position.set(x, y, 0.24);
      ring.mesh.scale.setScalar(0.4);
      ring.mesh.visible = true;
      ring.life = 0.2;
      ring.maxLife = 0.2;
      ring.maxScale = 2.8;
      const mat = ring.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(0x6bd5ff);
      mat.opacity = 0.9;
    }

    for (let i = 0; i < 8; i++) {
      const p = this.acquireParticle();
      if (!p) break;
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.25;
      const speed = 2.8 + Math.random() * 1.4;
      p.mesh.position.set(x, y, 0.22);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = (Math.random() - 0.5) * 1.0;
      p.maxLife = 0.2;
      p.life = 0.2;
      p.gravity = 2.0;
      p.scale0 = 0.72;
      p.mesh.visible = true;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(0x7be0ff);
      mat.opacity = 0.95;
    }
  }

  spawnFloorSplash(x: number): void {
    for (let i = 0; i < 7; i++) {
      const p = this.acquireParticle();
      if (!p) break;
      const spread = (Math.random() - 0.5) * 2.8;
      p.mesh.position.set(x, 0.05, (Math.random() - 0.5) * 0.35);
      p.vx = spread;
      p.vy = 1.6 + Math.random() * 1.4;
      p.vz = (Math.random() - 0.5) * 1.5;
      p.maxLife = 0.28 + Math.random() * 0.1;
      p.life = p.maxLife;
      p.gravity = 10.5;
      p.scale0 = 0.55;
      p.mesh.visible = true;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(0xcae6e4);
      mat.opacity = 0.65;
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.02, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.lookAt(
        p.mesh.position.x + p.vx,
        p.mesh.position.y + p.vy,
        p.mesh.position.z + p.vz,
      );
      const t = p.life / p.maxLife;
      p.mesh.scale.set(p.scale0 * t, p.scale0 * t, p.scale0 * (0.6 + t * 1.4));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
    }

    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.35 + prog * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - prog) * 0.92;
    }
  }
}
