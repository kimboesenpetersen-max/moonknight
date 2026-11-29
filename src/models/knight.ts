// Ridderen er en "dukke" af led: hofte, torso, hoved, arme med albue og ben med knæ.
// Hoved, arme og ben er hver sin gruppe, så de kan hugges af og flyve som selvstændige ting.
import * as THREE from 'three';
import type { Height } from '../core/input';
import type { AttackKind, FState, Part } from '../combat/fighter';
import { mat } from './materials';

export interface KnightColors {
  tabard: number;
  plume: number;
  armor: number;
  /** Glødende øjne i visiret (kun Den Sorte). */
  eyes?: number;
}

/** Alt, poseringen behøver at vide om ridderen i dette øjeblik. */
export interface KnightPose {
  state: FState;
  attackKind: AttackKind | null;
  attackHeight: Height;
  /** 0..1 gennem den nuværende tilstand. */
  progress: number;
  blocking: boolean;
  height: Height;
  walkPhase: number;
  walk: number;
  exhausted: boolean;
  lost: Record<Part, boolean>;
  time: number;
}

type V3 = [number, number, number];

/** Alle led-vinkler. Poseringen regner mål-værdier ud, og dukken glider mod dem. */
interface Joints {
  hipsY: number;
  rootTiltX: number;
  rootTiltZ: number;
  lean: number;
  twist: number;
  side: number;
  headX: number;
  sArm: V3;
  sElbow: number;
  sword: number;
  hArm: V3;
  hElbow: number;
  legL: number;
  legR: number;
  kneeL: number;
  kneeR: number;
  cape: number;
}

export interface KnightModel {
  root: THREE.Group;
  /** Grupperne, der kan hugges af. */
  limbs: Record<Exclude<Part, 'torso'>, THREE.Group>;
  /** Hvor et lem sad (lokalt), til blod fra stumpen. */
  parts: {
    hips: THREE.Group;
    torso: THREE.Group;
    head: THREE.Group;
    sArm: THREE.Group;
    sElbow: THREE.Group;
    sword: THREE.Group;
    hArm: THREE.Group;
    hElbow: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
    kneeL: THREE.Group;
    kneeR: THREE.Group;
    cape: THREE.Group;
    swordTip: THREE.Object3D;
  };
  joints: Joints;
  ring: THREE.Mesh;
  /** Til at farve ridderen rød et øjeblik, når han rammes. */
  flashMats: THREE.MeshStandardMaterial[];
  flash: number;
  /** Materialer, der kun hører til denne ridder og skal frigives med ham. */
  ownMats: THREE.Material[];
}

function rest(): Joints {
  return {
    hipsY: 0.98, rootTiltX: 0, rootTiltZ: 0, lean: 0, twist: 0, side: 0, headX: 0,
    sArm: [-0.7, 0.15, -0.15], sElbow: -0.9, sword: 0.5,
    hArm: [-0.6, -0.35, 0.1], hElbow: -1.1,
    legL: 0, legR: 0, kneeL: 0, kneeR: 0, cape: 0.1,
  };
}

function heaterShield(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.3, 0.36);
  s.lineTo(0.3, 0.36);
  s.lineTo(0.3, 0.05);
  s.quadraticCurveTo(0.28, -0.28, 0, -0.42);
  s.quadraticCurveTo(-0.28, -0.28, -0.3, 0.05);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 1, curveSegments: 3 });
  g.translate(0, 0, -0.025);
  return g;
}

export function buildKnight(c: KnightColors): KnightModel {
  // Egne materialer pr. ridder, så hans rustning kan blinke rødt, når han rammes.
  const armor = new THREE.MeshStandardMaterial({ color: c.armor, flatShading: true, metalness: 0.65, roughness: 0.42 });
  const cloth = new THREE.MeshStandardMaterial({ color: c.tabard, flatShading: true, roughness: 0.9, metalness: 0.02 });
  const plumeM = mat(c.plume);
  const dark = mat(0x0b0a0a);
  const leather = mat(0x2a1b12);
  const steel = mat(0xc9ccd2, { metalness: 0.9, roughness: 0.22 });
  const gold = mat(0x9a7a3a, { metalness: 0.8, roughness: 0.35 });
  const capeM = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.tabard).multiplyScalar(0.55), flatShading: true, roughness: 0.95, side: THREE.DoubleSide });

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const root = new THREE.Group();
  const hips = group(root, 0, 0.98, 0);
  add(hips, new THREE.CylinderGeometry(0.3, 0.27, 0.22, 7), armor, 0, 0, 0); // hofteplader
  add(hips, new THREE.CylinderGeometry(0.31, 0.31, 0.07, 7), leather, 0, 0.1, 0); // bælte
  add(hips, new THREE.BoxGeometry(0.08, 0.08, 0.04), gold, 0, 0.1, 0.3); // spænde

  // Ben: lår + knæ + skinneben + støvle.
  const leg = (x: number) => {
    const l = group(hips, x, -0.05, 0);
    add(l, new THREE.BoxGeometry(0.2, 0.46, 0.24), armor, 0, -0.23, 0);
    const knee = group(l, 0, -0.45, 0);
    add(knee, new THREE.IcosahedronGeometry(0.1, 0), armor, 0, 0, 0.06);
    add(knee, new THREE.BoxGeometry(0.18, 0.44, 0.21), armor, 0, -0.22, 0);
    add(knee, new THREE.BoxGeometry(0.21, 0.1, 0.34), dark, 0, -0.45, 0.05);
    return { l, knee };
  };
  const L = leg(0.15), R = leg(-0.15);

  // Våbenkjortel, der hænger fra bæltet.
  add(hips, new THREE.BoxGeometry(0.34, 0.5, 0.04), cloth, 0, -0.27, 0.27).rotation.x = 0.06;
  add(hips, new THREE.BoxGeometry(0.34, 0.46, 0.04), cloth, 0, -0.25, -0.26).rotation.x = -0.06;

  const torso = group(hips, 0, 0.08, 0);
  add(torso, new THREE.CylinderGeometry(0.38, 0.29, 0.62, 7), armor, 0, 0.34, 0); // brystplade
  add(torso, new THREE.CylinderGeometry(0.4, 0.33, 0.5, 7, 1, true), cloth, 0, 0.26, 0); // kjortel over
  add(torso, new THREE.BoxGeometry(0.12, 0.3, 0.02), mat(c.plume), 0, 0.33, 0.37); // brystmærke
  add(torso, new THREE.CylinderGeometry(0.17, 0.22, 0.12, 7), armor, 0, 0.7, 0); // halskrave

  // Kappe fra skuldrene.
  const cape = group(torso, 0, 0.66, -0.25);
  const capeGeo = new THREE.PlaneGeometry(0.66, 1.05, 2, 3);
  capeGeo.translate(0, -0.52, 0);
  add(cape, capeGeo, capeM, 0, 0, 0);

  // Hoved: spandhjelm med visir-sprække og fjerbusk.
  const head = group(torso, 0, 0.86, 0);
  head.name = 'head';
  add(head, new THREE.CylinderGeometry(0.19, 0.21, 0.34, 8), armor, 0, 0.04, 0);
  add(head, new THREE.ConeGeometry(0.2, 0.14, 8), armor, 0, 0.28, 0);
  add(head, new THREE.BoxGeometry(0.3, 0.035, 0.06), c.eyes ? new THREE.MeshBasicMaterial({ color: c.eyes }) : dark, 0, 0.08, 0.19);
  add(head, new THREE.BoxGeometry(0.03, 0.12, 0.05), dark, 0, -0.02, 0.2);
  add(head, new THREE.BoxGeometry(0.04, 0.32, 0.05), armor, 0, 0.04, 0.205); // næseplade
  const plume = add(head, new THREE.ConeGeometry(0.07, 0.55, 4), plumeM, 0, 0.5, -0.08);
  plume.rotation.x = -0.55;
  add(head, new THREE.ConeGeometry(0.05, 0.4, 4), plumeM, 0, 0.42, -0.2).rotation.x = -0.9;

  // Arme: skulderplade, overarm, albue, underarm med handske.
  const arm = (x: number) => {
    const a = group(torso, x, 0.58, 0);
    add(a, new THREE.SphereGeometry(0.17, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), armor, 0, 0.02, 0).scale.set(1.15, 0.9, 1.1);
    add(a, new THREE.BoxGeometry(0.15, 0.34, 0.17), armor, 0, -0.17, 0);
    const e = group(a, 0, -0.34, 0);
    add(e, new THREE.IcosahedronGeometry(0.085, 0), armor, 0, 0, 0);
    add(e, new THREE.BoxGeometry(0.14, 0.3, 0.16), armor, 0, -0.15, 0);
    add(e, new THREE.BoxGeometry(0.15, 0.1, 0.17), dark, 0, -0.32, 0);
    return { a, e };
  };
  const S = arm(-0.44), H = arm(0.44);

  // Sværd i hånden.
  const sword = group(S.e, 0, -0.33, 0.02);
  add(sword, new THREE.BoxGeometry(0.085, 0.03, 1.05), steel, 0, 0, 0.62);
  add(sword, new THREE.BoxGeometry(0.02, 0.04, 0.9), mat(0x7d828c, { metalness: 0.9, roughness: 0.3 }), 0, 0, 0.55); // blodrende
  add(sword, new THREE.ConeGeometry(0.035, 0.14, 4), steel, 0, 0, 1.2).rotation.x = Math.PI / 2;
  add(sword, new THREE.BoxGeometry(0.34, 0.05, 0.05), gold, 0, 0, 0.09);
  add(sword, new THREE.BoxGeometry(0.04, 0.04, 0.18), leather, 0, 0, -0.02);
  add(sword, new THREE.IcosahedronGeometry(0.045, 0), gold, 0, 0, -0.13);
  const swordTip = new THREE.Object3D();
  swordTip.position.set(0, 0, 1.2);
  sword.add(swordTip);

  // Skjold på venstre underarm, holdt ud foran.
  const shield = group(H.e, 0.02, -0.28, 0.04);
  const sh = add(shield, heaterShield(), cloth, 0, 0, 0);
  sh.rotation.x = Math.PI / 2;
  const boss = add(shield, new THREE.IcosahedronGeometry(0.07, 0), steel, 0, -0.05, 0);
  boss.scale.y = 0.6;
  const stripe = add(shield, new THREE.BoxGeometry(0.09, 0.02, 0.62), plumeM, 0, -0.035, 0.0);
  stripe.position.z = -0.02;
  add(shield, new THREE.BoxGeometry(0.64, 0.03, 0.05), armor, 0, -0.03, 0.36); // kant

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.62, 24),
    new THREE.MeshBasicMaterial({ color: c.plume, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  root.add(ring);

  const joints = rest();
  return {
    root,
    limbs: { head, swordArm: S.a, shieldArm: H.a, legL: L.l, legR: R.l },
    parts: { hips, torso, head, sArm: S.a, sElbow: S.e, sword, hArm: H.a, hElbow: H.e, legL: L.l, legR: R.l, kneeL: L.knee, kneeR: R.knee, cape, swordTip },
    joints,
    ring,
    flashMats: [armor, cloth],
    flash: 0,
    ownMats: [armor, cloth, capeM, ring.material as THREE.Material],
  };
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** Svingets start- og slutstilling for hver slags angreb. */
function swing(kind: AttackKind, h: Height) {
  if (kind !== 'hug') {
    // Stik: sværdet trækkes tilbage ved hoften og skydes lige frem.
    const up = h === 1 ? 0.35 : h === -1 ? -0.35 : 0;
    return {
      wArm: [-0.45 - up * 0.5, 0.25, -0.25] as V3, wElbow: -1.75, wSword: 2.2 - up * 0.3, wTwist: 0.55, wLean: -0.05,
      sArm: [-1.5 - up, 0.1, 0.12] as V3, sElbow: -0.05, sSword: 1.55 - up * 0.2, sTwist: -0.25, sLean: 0.28,
    };
  }
  if (h === 1) {
    // Højt hug: over hovedet og skråt ned.
    return {
      wArm: [-2.85, 0.25, -0.45] as V3, wElbow: -1.0, wSword: -0.35, wTwist: 0.45, wLean: -0.1,
      sArm: [-0.55, -0.1, 0.45] as V3, sElbow: -0.1, sSword: 0.9, sTwist: -0.55, sLean: 0.3,
    };
  }
  if (h === -1) {
    // Lavt hug: fejende mod benene.
    return {
      wArm: [-0.85, -1.05, -0.2] as V3, wElbow: -0.25, wSword: 1.25, wTwist: 0.7, wLean: 0.2,
      sArm: [-0.95, 0.95, 0.1] as V3, sElbow: -0.1, sSword: 1.35, sTwist: -0.6, sLean: 0.5,
    };
  }
  // Mellemhug: vandret fra højre mod venstre.
  return {
    wArm: [-1.5, -1.2, -0.1] as V3, wElbow: -0.35, wSword: 1.45, wTwist: 0.75, wLean: 0,
    sArm: [-1.5, 1.0, 0.1] as V3, sElbow: -0.1, sSword: 1.5, sTwist: -0.65, sLean: 0.18,
  };
}

/** Regner mål-positur ud fra ridderens tilstand. */
export function targetPose(p: KnightPose): Joints {
  const j = rest();
  const sw = Math.sin(p.walkPhase) * p.walk;
  const bob = Math.abs(Math.cos(p.walkPhase)) * 0.05 * p.walk;
  const breathe = Math.sin(p.time * 2.1) * 0.012 * (1 - p.walk);

  // Garde i valgt højde.
  const gh = p.height;
  j.sArm = [-0.75 - gh * 0.55, 0.2, -0.2];
  j.sElbow = -0.85 + gh * 0.2;
  j.sword = gh === 1 ? 0.15 : gh === -1 ? 1.05 : 0.6;
  j.hipsY = 0.98 - 0.04 * p.walk + bob + breathe;
  j.legL = sw * 0.6;
  j.legR = -sw * 0.6;
  j.kneeL = Math.max(0, -sw) * 0.7 + 0.05;
  j.kneeR = Math.max(0, sw) * 0.7 + 0.05;
  j.lean = 0.06 * p.walk;
  j.twist = -sw * 0.1;
  j.cape = 0.12 + p.walk * 0.35 + Math.sin(p.time * 3) * 0.04;
  if (p.exhausted) {
    j.lean += 0.25;
    j.hipsY -= 0.05;
    j.sArm = [-0.3, 0.1, -0.1];
    j.sword = 1.2;
    j.headX = 0.3;
  }

  if (p.blocking) {
    const low = p.height === -1;
    j.hArm = low ? [-0.25, -0.5, 0.05] : [-1.75, -0.55, 0.15];
    j.hElbow = low ? -0.7 : -0.35;
    j.lean += low ? 0.25 : 0.08;
    j.hipsY -= low ? 0.12 : 0.04;
    j.kneeL += low ? 0.45 : 0.15;
    j.kneeR += low ? 0.45 : 0.15;
    j.legL -= low ? 0.3 : 0.1;
    j.legR -= low ? 0.3 : 0.1;
    j.sArm = [-0.6, 0.35, -0.3];
    j.sElbow = -1.2;
    j.sword = 0.4;
  }

  const k = p.progress;
  if ((p.state === 'windup' || p.state === 'strike' || p.state === 'recover') && p.attackKind) {
    const s = swing(p.attackKind, p.attackHeight);
    let arm: V3, elbow: number, sword: number, twist: number, lean: number;
    if (p.state === 'windup') {
      const e = ease(k * 1.25);
      arm = lerp3(j.sArm, s.wArm, e); elbow = lerp(j.sElbow, s.wElbow, e); sword = lerp(j.sword, s.wSword, e);
      twist = lerp(0, s.wTwist, e); lean = lerp(0, s.wLean, e);
    } else if (p.state === 'strike') {
      const e = Math.min(1, k * 1.15);
      arm = lerp3(s.wArm, s.sArm, e); elbow = lerp(s.wElbow, s.sElbow, e); sword = lerp(s.wSword, s.sSword, e);
      twist = lerp(s.wTwist, s.sTwist, e); lean = lerp(s.wLean, s.sLean, e);
    } else {
      const e = ease(k);
      arm = lerp3(s.sArm, j.sArm, e); elbow = lerp(s.sElbow, j.sElbow, e); sword = lerp(s.sSword, j.sword, e);
      twist = lerp(s.sTwist, 0, e); lean = lerp(s.sLean, 0, e);
    }
    j.sArm = arm; j.sElbow = elbow; j.sword = sword; j.twist = twist; j.lean += lean;
    const plant = p.state === 'windup' ? 0.25 : p.state === 'strike' ? 0.45 : 0.45 * (1 - k);
    j.legL = plant; j.legR = -plant * 0.6; j.kneeL = 0.25; j.kneeR = 0.15 + plant * 0.3;
    j.hipsY -= 0.05;
    j.cape += 0.25;
  }

  if (p.state === 'stagger') {
    const w = Math.sin(p.time * 9) * 0.08;
    j.lean = -0.35 + w;
    j.side = Math.sin(p.time * 5) * 0.12;
    j.sArm = [-0.2, 0.6, -0.9];
    j.sElbow = -0.3;
    j.sword = 1.4;
    j.hArm = [-0.3, 0.2, 0.9];
    j.hElbow = -0.4;
    j.headX = -0.3;
    j.legL = -0.3; j.legR = 0.2; j.kneeL = 0.3; j.kneeR = 0.2;
  }
  if (p.state === 'hitstun') {
    const e = 1 - ease(k);
    j.lean = -0.45 * e;
    j.twist += 0.3 * e;
    j.headX = -0.5 * e;
    j.sArm = lerp3(j.sArm, [-0.2, 0.3, -0.7], e);
  }
  if (p.state === 'down') {
    if (p.lost.legL || p.lost.legR) {
      // Faldet om på siden.
      j.rootTiltZ = p.lost.legL ? 1.35 : -1.35;
      j.hipsY = 0.28;
      j.lean = 0.1;
      j.sArm = [-1.2, 0.4, -0.3];
      j.hArm = [-2.0, -0.2, 0.3];
    } else {
      // På knæ uden sværdarm, vaklende.
      j.hipsY = 0.5;
      j.legL = 0.1; j.legR = 0.05; j.kneeL = 1.55; j.kneeR = 1.55;
      j.lean = 0.35 + Math.sin(p.time * 1.7) * 0.06;
      j.headX = 0.45;
      j.hArm = [-0.4, -0.2, 0.2];
    }
    j.cape = 0.05;
  }
  if (p.state === 'dead') {
    j.rootTiltX = -1.5;
    j.hipsY = 0.22;
    j.lean = 0;
    j.twist = 0;
    j.sArm = [-2.6, -0.3, -0.8];
    j.sElbow = -0.2;
    j.hArm = [-2.4, 0.3, 0.8];
    j.hElbow = -0.2;
    j.legL = 0.15; j.legR = -0.1; j.kneeL = 0.2; j.kneeR = 0.4;
    j.headX = -0.2;
    j.cape = 0;
  }
  return j;
}

function rateFor(p: KnightPose): number {
  if (p.state === 'strike') return 38;
  if (p.state === 'windup') return 16;
  if (p.state === 'dead') return 7;
  if (p.state === 'down') return 8;
  if (p.state === 'hitstun') return 22;
  return p.blocking ? 22 : 12;
}

const damp = (cur: number, target: number, k: number) => cur + (target - cur) * k;

/** Lader dukkens led glide mod mål-posituren og sætter dem på modellen. */
export function poseKnight(m: KnightModel, p: KnightPose, dt: number): void {
  const t = targetPose(p);
  const j = m.joints;
  const k = 1 - Math.exp(-rateFor(p) * dt);
  for (const key of Object.keys(t) as (keyof Joints)[]) {
    const tv = t[key];
    if (Array.isArray(tv)) {
      const cv = j[key] as V3;
      for (let i = 0; i < 3; i++) cv[i] = damp(cv[i], tv[i], k);
    } else {
      (j[key] as number) = damp(j[key] as number, tv, k);
    }
  }
  const P = m.parts;
  P.hips.position.y = j.hipsY;
  P.hips.rotation.set(j.rootTiltX, 0, j.rootTiltZ);
  P.torso.rotation.set(j.lean, j.twist, j.side);
  P.head.rotation.x = j.headX - j.lean * 0.5;
  P.sArm.rotation.set(j.sArm[0], j.sArm[1], j.sArm[2]);
  P.sElbow.rotation.x = j.sElbow;
  P.sword.rotation.x = j.sword;
  P.hArm.rotation.set(j.hArm[0], j.hArm[1], j.hArm[2]);
  P.hElbow.rotation.x = j.hElbow;
  P.legL.rotation.x = -j.legL;
  P.legR.rotation.x = -j.legR;
  P.kneeL.rotation.x = j.kneeL;
  P.kneeR.rotation.x = j.kneeR;
  P.cape.rotation.x = j.cape;

  if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 5);
  for (const fm of m.flashMats) fm.emissive.setRGB(m.flash * 0.7, 0, 0);
}

/** Frigiver ridderens geometri og egne materialer (også afhuggede lemmer). */
export function disposeKnight(m: KnightModel): void {
  m.root.removeFromParent();
  for (const o of [m.root, ...Object.values(m.limbs)]) {
    o.traverse((c) => {
      if (c instanceof THREE.Mesh) c.geometry.dispose();
    });
  }
  for (const mt of m.ownMats) mt.dispose();
}
