// Ridderen er en "dukke" af led (hoved, torso, arme, ben, våben), så lemmer kan
// animeres hver for sig og senere hugges af.
import * as THREE from 'three';
import type { Height } from '../core/input';
import { mat } from './materials';

export interface KnightColors {
  tabard: number;
  plume: number;
  armor: number;
}

export interface KnightPose {
  /** Gangcyklus i radianer (et skridt = π). */
  walkPhase: number;
  /** 0 = står stille, 1 = fuld gangfart. */
  walk: number;
  blocking: boolean;
  height: Height;
  time: number;
}

export interface KnightModel {
  root: THREE.Group;
  parts: {
    body: THREE.Group;
    head: THREE.Group;
    legs: THREE.Group[];
    swordArm: THREE.Group;
    shieldArm: THREE.Group;
    sword: THREE.Group;
  };
  /** Glidende værdier, så skift mellem positurer ikke hopper. */
  smooth: { block: number; height: number; walk: number };
  ring: THREE.Mesh;
}

export function buildKnight(c: KnightColors): KnightModel {
  const root = new THREE.Group();
  const armor = mat(c.armor, { metalness: 0.6, roughness: 0.45 });
  const cloth = mat(c.tabard);
  const dark = mat(0x0a0a0a);
  const steel = mat(0xc9ccd2, { metalness: 0.9, roughness: 0.25 });
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };

  const body = new THREE.Group();
  body.position.y = 1.0;
  root.add(body);
  const legs = [-0.17, 0.17].map((x) => {
    const p = new THREE.Group();
    p.position.set(x, 1.0, 0);
    root.add(p);
    add(p, new THREE.BoxGeometry(0.22, 0.95, 0.26), armor, 0, -0.48, 0);
    add(p, new THREE.BoxGeometry(0.24, 0.12, 0.36), dark, 0, -0.94, 0.05);
    return p;
  });
  add(body, new THREE.CylinderGeometry(0.4, 0.32, 0.85, 6), armor, 0, 0.45, 0);
  add(body, new THREE.CylinderGeometry(0.42, 0.36, 0.75, 6, 1, true), cloth, 0, 0.32, 0);
  add(body, new THREE.BoxGeometry(0.86, 0.12, 0.3), armor, 0, 0.86, 0); // skuldre
  const head = new THREE.Group();
  head.position.y = 1.05;
  body.add(head);
  add(head, new THREE.CylinderGeometry(0.2, 0.22, 0.38, 7), armor, 0, 0, 0);
  add(head, new THREE.BoxGeometry(0.3, 0.04, 0.05), dark, 0, 0.03, 0.2);
  const plume = add(head, new THREE.ConeGeometry(0.08, 0.5, 4), mat(c.plume), 0, 0.38, -0.05);
  plume.rotation.x = -0.4;
  const arm = (x: number) => {
    const p = new THREE.Group();
    p.position.set(x, 0.78, 0);
    body.add(p);
    add(p, new THREE.BoxGeometry(0.17, 0.72, 0.2), armor, 0, -0.36, 0);
    return p;
  };
  const swordArm = arm(-0.5);
  const shieldArm = arm(0.5);
  const sword = new THREE.Group();
  sword.position.y = -0.72;
  swordArm.add(sword);
  add(sword, new THREE.BoxGeometry(0.07, 0.07, 1.25), steel, 0, 0, 0.7);
  add(sword, new THREE.BoxGeometry(0.4, 0.06, 0.06), dark, 0, 0, 0.08);
  const shield = add(shieldArm, new THREE.CylinderGeometry(0.42, 0.42, 0.06, 6), cloth, 0.08, -0.5, 0.15);
  shield.rotation.x = Math.PI / 2;
  add(shieldArm, new THREE.CylinderGeometry(0.1, 0.1, 0.08, 6), armor, 0.08, -0.5, 0.2).rotation.x = Math.PI / 2;

  // Farvet ring på jorden, så man altid kan finde sin ridder i mørket.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: c.plume, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  return { root, parts: { body, head, legs, swordArm, shieldArm, sword }, smooth: { block: 0, height: 0, walk: 0 }, ring };
}

const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Sætter leddene ud fra ridderens tilstand. Rent visuelt. */
export function poseKnight(k: KnightModel, p: KnightPose, dt: number): void {
  const s = k.smooth;
  s.block = damp(s.block, p.blocking ? 1 : 0, 18, dt);
  s.height = damp(s.height, p.height, 14, dt);
  s.walk = damp(s.walk, p.walk, 10, dt);
  const { body, head, legs, swordArm, shieldArm, sword } = k.parts;

  const swing = Math.sin(p.walkPhase) * s.walk;
  const bob = Math.abs(Math.cos(p.walkPhase)) * 0.06 * s.walk;
  const breathe = Math.sin(p.time * 2.1) * 0.015 * (1 - s.walk);

  legs[0].rotation.x = swing * 0.55;
  legs[1].rotation.x = -swing * 0.55;
  body.position.y = 1.0 - 0.06 * s.walk + bob + breathe - 0.05 * s.block;
  body.rotation.set(0.08 * s.walk + 0.1 * s.block, -swing * 0.12, swing * 0.04);
  head.rotation.x = -body.rotation.x * 0.6;

  // Sværdarmen holder garden i valgt højde: høj, mellem eller lav.
  const guard = -1.2 - s.height * 0.55;
  swordArm.rotation.set(guard - swing * 0.15 * (1 - s.block), 0, -0.15);
  sword.rotation.x = 0.25 + s.height * 0.35;

  // Skjoldarmen: hængende og svingende, eller løftet i blok (høj eller lav).
  const blockX = -1.45 - s.height * 0.35;
  shieldArm.rotation.set(
    (-0.35 + swing * 0.25) * (1 - s.block) + blockX * s.block,
    -0.45 * s.block,
    0.1 * (1 - s.block),
  );
}
