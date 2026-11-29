// Blod, gnister, sværdspor og afhuggede lemmer. Faste puljer, så intet hober sig op.
import * as THREE from 'three';
import { makeRng } from '../core/rng';

const rnd = makeRng(99);

interface Drop {
  m: THREE.Mesh;
  v: THREE.Vector3;
  live: boolean;
}

interface Spurt {
  obj: THREE.Object3D;
  local: THREE.Vector3;
  dir: THREE.Vector3;
  left: number;
  rate: number;
  acc: number;
}

interface Limb {
  obj: THREE.Object3D;
  v: THREE.Vector3;
  w: THREE.Vector3;
  rest: boolean;
  bleed: number;
  minY: number;
}

interface Spark {
  m: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}

export class Gore {
  private drops: Drop[] = [];
  private dropNext = 0;
  private stains: THREE.Mesh[] = [];
  private stainNext = 0;
  private spurts: Spurt[] = [];
  private limbs: Limb[] = [];
  private sparks: Spark[] = [];
  private sparkNext = 0;
  private flash: THREE.PointLight;
  private flashLife = 0;
  private tmp = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    const dropGeo = new THREE.TetrahedronGeometry(0.045);
    const dropMat = new THREE.MeshStandardMaterial({ color: 0x8a0606, roughness: 0.35, flatShading: true });
    for (let i = 0; i < 500; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.visible = false;
      scene.add(m);
      this.drops.push({ m, v: new THREE.Vector3(), live: false });
    }
    const stainMats = [0x4a0303, 0x5a0606, 0x3a0202].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 0.1, flatShading: true }));
    const stainGeo = new THREE.CircleGeometry(1, 6);
    for (let i = 0; i < 700; i++) {
      const m = new THREE.Mesh(stainGeo, stainMats[i % 3]);
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.receiveShadow = true;
      scene.add(m);
      this.stains.push(m);
    }
    const sparkGeo = new THREE.BoxGeometry(0.025, 0.025, 0.12);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(sparkGeo, sparkMat);
      m.visible = false;
      scene.add(m);
      this.sparks.push({ m, v: new THREE.Vector3(), life: 0 });
    }
    this.flash = new THREE.PointLight(0xffc070, 0, 7, 2);
    scene.add(this.flash);
  }

  /** Et sprøjt blod fra et punkt i en retning. */
  bleed(p: THREE.Vector3, dir: THREE.Vector3, n: number, force = 1): void {
    for (let i = 0; i < n; i++) {
      const d = this.drops[this.dropNext];
      this.dropNext = (this.dropNext + 1) % this.drops.length;
      d.live = true;
      d.m.visible = true;
      d.m.position.copy(p);
      d.m.scale.setScalar(0.6 + rnd() * 1.1);
      const s = force * (1 + rnd() * 2.2);
      d.v.set(dir.x * s + (rnd() - 0.5) * 2.2, 0.8 + rnd() * 2.8 * force, dir.z * s + (rnd() - 0.5) * 2.2);
    }
  }

  /** Blod, der pumper ud af en stump i et par sekunder. */
  spurt(obj: THREE.Object3D, local: THREE.Vector3, dir: THREE.Vector3, seconds: number): void {
    this.spurts.push({ obj, local: local.clone(), dir: dir.clone(), left: seconds, rate: 60, acc: 0 });
  }

  /** Gnister fra stål mod stål. Større ved en parade. */
  sparksAt(p: THREE.Vector3, n: number, big: boolean): void {
    for (let i = 0; i < n; i++) {
      const s = this.sparks[this.sparkNext];
      this.sparkNext = (this.sparkNext + 1) % this.sparks.length;
      s.m.visible = true;
      s.m.position.copy(p);
      const sp = big ? 7 : 4.5;
      s.v.set((rnd() - 0.5) * sp, rnd() * sp * 0.8, (rnd() - 0.5) * sp);
      s.life = 0.25 + rnd() * (big ? 0.35 : 0.2);
    }
    this.flash.position.copy(p);
    this.flash.intensity = big ? 40 : 18;
    this.flashLife = big ? 0.18 : 0.1;
  }

  /** Løsner en kropsdel fra ridderen og lader den flyve. */
  sever(obj: THREE.Object3D, push: THREE.Vector3): void {
    this.scene.attach(obj);
    const up = obj.name === 'head' ? 4.5 : 3;
    this.limbs.push({
      obj,
      v: new THREE.Vector3(push.x * 2.5 + (rnd() - 0.5), up + rnd() * 1.5, push.z * 2.5 + (rnd() - 0.5)),
      w: new THREE.Vector3((rnd() - 0.5) * 14, (rnd() - 0.5) * 10, (rnd() - 0.5) * 14),
      rest: false,
      bleed: 2.5,
      minY: obj.name === 'head' ? 0.18 : 0.1,
    });
  }

  private stain(x: number, z: number, size: number): void {
    const s = this.stains[this.stainNext];
    this.stainNext = (this.stainNext + 1) % this.stains.length;
    s.visible = true;
    s.position.set(x, 0.02 + (this.stainNext % 50) * 0.0004, z);
    s.scale.setScalar(size);
    s.rotation.z = rnd() * 6;
  }

  update(dt: number): void {
    for (const d of this.drops) {
      if (!d.live) continue;
      d.v.y -= 14 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += dt * 12;
      if (d.m.position.y < 0.03) {
        d.live = false;
        d.m.visible = false;
        this.stain(d.m.position.x, d.m.position.z, 0.04 + rnd() * 0.12);
      }
    }
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i];
      s.left -= dt;
      if (s.left <= 0 || !s.obj.parent) { this.spurts.splice(i, 1); continue; }
      s.acc += dt * s.rate * Math.min(1, s.left);
      const n = Math.floor(s.acc);
      if (n > 0) {
        s.acc -= n;
        const p = s.obj.localToWorld(this.tmp.copy(s.local));
        const pulse = 0.6 + 0.6 * Math.max(0, Math.sin(s.left * 9));
        this.bleed(p, s.dir, n, pulse);
      }
    }
    for (const l of this.limbs) {
      if (l.rest) continue;
      l.v.y -= 14 * dt;
      l.obj.position.addScaledVector(l.v, dt);
      l.obj.rotation.x += l.w.x * dt;
      l.obj.rotation.y += l.w.y * dt;
      l.obj.rotation.z += l.w.z * dt;
      if (l.bleed > 0) {
        l.bleed -= dt;
        if (rnd() < 0.6) this.bleed(l.obj.position, l.v.clone().multiplyScalar(-0.1), 1, 0.3);
      }
      if (l.obj.position.y < l.minY) {
        l.obj.position.y = l.minY;
        this.stain(l.obj.position.x, l.obj.position.z, 0.2 + rnd() * 0.15);
        if (Math.abs(l.v.y) < 1.2) {
          l.rest = true;
          // Læg den ned på jorden.
          l.obj.rotation.x = Math.round(l.obj.rotation.x / (Math.PI / 2)) * (Math.PI / 2) + (rnd() - 0.5) * 0.3;
          l.obj.rotation.z = Math.round(l.obj.rotation.z / (Math.PI / 2)) * (Math.PI / 2) + (rnd() - 0.5) * 0.3;
        } else {
          l.v.y = -l.v.y * 0.35;
          l.v.x *= 0.6;
          l.v.z *= 0.6;
          l.w.multiplyScalar(0.5);
        }
      }
    }
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.m.visible = false; continue; }
      s.v.y -= 9 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.lookAt(this.tmp.copy(s.m.position).add(s.v));
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flash.intensity *= Math.pow(0.0005, dt);
      if (this.flashLife <= 0) this.flash.intensity = 0;
    }
  }

  /** Ny runde: fjern lemmer og (de fleste) pletter. */
  clear(keepStains = 0.25): void {
    for (const l of this.limbs) l.obj.removeFromParent();
    this.limbs = [];
    this.spurts = [];
    for (const d of this.drops) { d.live = false; d.m.visible = false; }
    for (const s of this.stains) if (rnd() > keepStains) s.visible = false;
  }

  get limbCount(): number {
    return this.limbs.length;
  }
}

/** Et lysende spor efter sværdspidsen under hugget. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private pts: { tip: THREE.Vector3; base: THREE.Vector3; age: number }[] = [];
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private alpha: Float32Array;
  private static MAX = 14;

  constructor(scene: THREE.Scene, color: number) {
    this.pos = new Float32Array(Trail.MAX * 2 * 3);
    this.alpha = new Float32Array(Trail.MAX * 2);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const idx: number[] = [];
    for (let i = 0; i < Trail.MAX - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ gl_FragColor = vec4(color * vA, vA); }',
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(active: boolean, tip: THREE.Vector3, base: THREE.Vector3, dt: number): void {
    for (const p of this.pts) p.age += dt;
    if (active) this.pts.unshift({ tip: tip.clone(), base: base.clone(), age: 0 });
    while (this.pts.length > Trail.MAX || (this.pts.length && this.pts[this.pts.length - 1].age > 0.14)) this.pts.pop();
    const n = this.pts.length;
    for (let i = 0; i < Trail.MAX; i++) {
      const p = this.pts[Math.min(i, n - 1)];
      const a = i < n && p ? Math.max(0, 1 - p.age / 0.14) * (1 - i / Trail.MAX) * 0.55 : 0;
      if (p) {
        this.pos.set([p.tip.x, p.tip.y, p.tip.z], i * 6);
        this.pos.set([p.base.x, p.base.y, p.base.z], i * 6 + 3);
      }
      this.alpha[i * 2] = a;
      this.alpha[i * 2 + 1] = a * 0.1;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
    this.mesh.visible = n > 1;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
  }
}
