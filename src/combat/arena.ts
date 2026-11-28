// Arenaen: Brændte Marker under Blodmånen. Alt bygget af simple former.
import * as THREE from 'three';
import { makeRng } from '../core/rng';
import { mat } from '../models/materials';
import type { ArenaLayout } from './arenaLayout';

export interface Arena {
  group: THREE.Group;
  update(dt: number, time: number): void;
}

export function buildArena(scene: THREE.Scene, layout: ArenaLayout, seed = 7): Arena {
  const rnd = makeRng(seed + 101);
  const group = new THREE.Group();
  scene.add(group);

  scene.background = new THREE.Color(0x120810);
  scene.fog = new THREE.FogExp2(0x1a0b12, 0.028);

  // Lys: koldt blåt fra himlen, rødt fra månen.
  group.add(new THREE.HemisphereLight(0x5a6aa0, 0x2a160c, 2.4));
  const moonLight = new THREE.DirectionalLight(0xff6a50, 3.6);
  moonLight.position.set(-14, 18, -12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.bias = -0.0005;
  Object.assign(moonLight.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 60 });
  group.add(moonLight);
  const rim = new THREE.DirectionalLight(0x7f9cff, 1.4);
  rim.position.set(10, 6, 12);
  group.add(rim);

  // Månen og stjerner (uden tåge).
  const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(16, 1), new THREE.MeshBasicMaterial({ color: 0xc8321e, fog: false }));
  moon.position.set(-70, 48, -150);
  group.add(moon);
  const halo = new THREE.Mesh(
    new THREE.IcosahedronGeometry(24, 1),
    new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0.12, fog: false }),
  );
  halo.position.copy(moon.position);
  group.add(halo);
  {
    const p: number[] = [];
    for (let i = 0; i < 700; i++) {
      const a = rnd() * Math.PI * 2, e = 0.15 + rnd() * 1.2, r = 220;
      p.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    group.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xd9c9b0, size: 0.8, fog: false })));
  }

  // Jorden: flad i arenaen, bølgende udenfor.
  {
    const g = new THREE.PlaneGeometry(120, 120, 90, 90);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const flat = layout.radius + 0.5;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), d = Math.hypot(x, z);
      const k = Math.max(0, d - flat);
      pos.setY(i, d < flat ? (rnd() - 0.5) * 0.03 : (rnd() - 0.3) * Math.min(1.4, k * 0.12) + Math.sin(x * 0.2) * Math.cos(z * 0.15) * Math.min(2.5, k * 0.15));
    }
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, mat(0x2e1f15));
    ground.receiveShadow = true;
    group.add(ground);
    // Trampet jord i midten, så kamppladsen kan ses.
    const pit = new THREE.Mesh(new THREE.CircleGeometry(layout.radius - 0.3, 40), mat(0x3a281b));
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.015;
    pit.receiveShadow = true;
    group.add(pit);
  }

  // Afbrændte stubbe som instanser (billigt, selv i tusindvis).
  {
    const n = 1600;
    const m = new THREE.InstancedMesh(new THREE.ConeGeometry(0.05, 0.6, 3), mat(0x5a4320), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = layout.radius - 1.5 + rnd() ** 0.7 * 34;
      o.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r);
      o.rotation.set((rnd() - 0.5) * 0.7, rnd() * 3, (rnd() - 0.5) * 0.7);
      o.scale.setScalar(0.6 + rnd() * 0.9);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    group.add(m);
  }

  const bark = mat(0x1b120d), stone = mat(0x4a4448), ruin = mat(0x5a5258);
  const tree = (x: number, z: number, s: number, rot: number) => {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 3.4, 5), bark);
    trunk.position.y = 1.7;
    t.add(trunk);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, 1.6, 4), bark);
      b.position.y = 2.2 + i * 0.35;
      b.rotation.set(0, i * 1.9, 0.9 + rnd() * 0.5);
      b.translateY(0.7);
      t.add(b);
    }
    t.position.set(x, 0, z);
    t.scale.setScalar(s);
    t.rotation.y = rot;
    t.traverse((o) => (o.castShadow = true));
    group.add(t);
  };
  const rock = (x: number, z: number, r: number, rot: number) => {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(r * 1.15, 0), stone);
    s.position.set(x, r * 0.35, z);
    s.scale.y = 0.65;
    s.rotation.set(rot, rot * 2, rot * 0.5);
    s.castShadow = s.receiveShadow = true;
    group.add(s);
  };
  const pillar = (x: number, z: number) => {
    const h = 1.2 + rnd() * 2.4;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, h, 6), ruin);
    p.position.set(x, h / 2, z);
    p.rotation.set((rnd() - 0.5) * 0.12, rnd() * 3, (rnd() - 0.5) * 0.12);
    p.castShadow = p.receiveShadow = true;
    group.add(p);
    if (rnd() < 0.5) {
      // Et væltet stykke ved foden.
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.9, 6), ruin);
      c.position.set(x + (rnd() - 0.5) * 0.4, 0.3, z + (rnd() - 0.5) * 0.4);
      c.rotation.set(Math.PI / 2, rnd() * 3, 0);
      c.castShadow = true;
      group.add(c);
    }
  };
  for (const o of layout.obstacles) {
    if (o.kind === 'tree') tree(o.x, o.z, 0.8, rnd() * 6);
    else if (o.kind === 'pillar') pillar(o.x, o.z);
    else rock(o.x, o.z, o.r, rnd() * 3);
  }
  for (const s of layout.scenery) {
    if (s.kind === 'tree') tree(s.x, s.z, s.s, s.rot);
    else rock(s.x, s.z, 0.3 + s.s * 0.5, s.rot);
  }

  // Gløder, der stiger op fra den brændte jord.
  const n = 200, ep = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    ep[i * 3] = (rnd() - 0.5) * 36;
    ep[i * 3 + 1] = rnd() * 9;
    ep[i * 3 + 2] = (rnd() - 0.5) * 36;
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const embers = new THREE.Points(
    eg,
    new THREE.PointsMaterial({ color: 0xff7a30, size: 0.08, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  group.add(embers);

  return {
    group,
    update(dt, time) {
      const a = eg.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        let y = a.getY(i) + dt * 0.5;
        if (y > 9) y = 0;
        a.setY(i, y);
        a.setX(i, a.getX(i) + Math.sin(time + i) * dt * 0.1);
      }
      a.needsUpdate = true;
      halo.scale.setScalar(1 + Math.sin(time * 0.7) * 0.03);
    },
  };
}
