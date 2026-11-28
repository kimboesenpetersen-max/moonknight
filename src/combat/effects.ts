// Støv fra skridt. En fast pulje af partikler, så der aldrig bliver lavet nyt affald.
import * as THREE from 'three';

interface Puff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
}

export class Dust {
  private pool: Puff[] = [];
  private next = 0;

  constructor(scene: THREE.Scene, size = 90) {
    const geo = new THREE.IcosahedronGeometry(0.06, 0);
    for (let i = 0; i < size; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x6b5442, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      scene.add(m);
      this.pool.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, max: 1 });
    }
  }

  burst(x: number, z: number, n = 5, strength = 1): void {
    for (let i = 0; i < n; i++) {
      const p = this.pool[this.next];
      this.next = (this.next + 1) % this.pool.length;
      const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random() * 0.5) * strength;
      p.vx = Math.cos(a) * s;
      p.vz = Math.sin(a) * s;
      p.vy = 0.2 + Math.random() * 0.4;
      p.max = p.life = 0.5 + Math.random() * 0.4;
      p.mesh.position.set(x + Math.cos(a) * 0.15, 0.05, z + Math.sin(a) * 0.15);
      p.mesh.visible = true;
    }
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vx *= 1 - 3 * dt;
      p.vz *= 1 - 3 * dt;
      p.vy -= 0.4 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.03, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const k = p.life / p.max;
      p.mesh.scale.setScalar(1 + (1 - k) * 2.5);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.45 * k;
    }
  }
}
