// Fejlsøgning: ?poser viser ridderen i alle kampstillinger side om side.
import * as THREE from 'three';
import { buildKnight, poseKnight, type KnightPose } from '../models/knight';
import { KNIGHTS } from '../data/knights';
import type { Part } from '../combat/fighter';

const none: Record<Part, boolean> = { head: false, torso: false, swordArm: false, shieldArm: false, legL: false, legR: false };

export function runPoser(canvas: HTMLCanvasElement): void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x221418);
  scene.add(new THREE.HemisphereLight(0x8090c0, 0x302018, 2.5));
  const sun = new THREE.DirectionalLight(0xffb090, 3);
  sun.position.set(-4, 8, 6);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.MeshStandardMaterial({ color: 0x3a281b }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const base: KnightPose = { state: 'ready', attackKind: null, attackHeight: 0, progress: 0, blocking: false, height: 0, walkPhase: 0, walk: 0, exhausted: false, lost: none, time: 0 };
  const poses: [string, Partial<KnightPose>][] = [
    ['garde', {}],
    ['garde høj', { height: 1 }],
    ['garde lav', { height: -1 }],
    ['blok høj', { blocking: true, height: 1 }],
    ['blok lav', { blocking: true, height: -1 }],
    ['højt optræk', { state: 'windup', attackKind: 'hug', attackHeight: 1, progress: 1 }],
    ['højt hug', { state: 'strike', attackKind: 'hug', attackHeight: 1, progress: 1 }],
    ['mellem optræk', { state: 'windup', attackKind: 'hug', attackHeight: 0, progress: 1 }],
    ['mellemhug', { state: 'strike', attackKind: 'hug', attackHeight: 0, progress: 1 }],
    ['lavt optræk', { state: 'windup', attackKind: 'hug', attackHeight: -1, progress: 1 }],
    ['lavt hug', { state: 'strike', attackKind: 'hug', attackHeight: -1, progress: 1 }],
    ['stik optræk', { state: 'windup', attackKind: 'stik', attackHeight: 0, progress: 1 }],
    ['stik', { state: 'strike', attackKind: 'stik', attackHeight: 0, progress: 1 }],
    ['vakler', { state: 'stagger' }],
    ['på knæ', { state: 'down', lost: { ...none, swordArm: true } }],
    ['ben af', { state: 'down', lost: { ...none, legL: true } }],
    ['død', { state: 'dead' }],
  ];
  const params = new URLSearchParams(location.search);
  const yaw = Number(params.get('yaw') ?? '-0.6');
  const cols = 6, rows = Math.ceil(poses.length / cols);
  const W = innerWidth, H = innerHeight, cw = W / cols, ch = H / rows;
  renderer.setScissorTest(true);
  const cam = new THREE.PerspectiveCamera(30, cw / ch, 0.1, 200);
  poses.forEach(([label, p], i) => {
    const k = buildKnight(KNIGHTS[i % 4]);
    const x = i * 12;
    k.root.position.set(x, 0, 0);
    k.root.rotation.y = yaw;
    const pose = { ...base, ...p };
    for (let n = 0; n < 200; n++) poseKnight(k, pose, 1 / 30);
    if (pose.lost.swordArm) k.limbs.swordArm.visible = false;
    if (pose.lost.legL) k.limbs.legL.visible = false;
    scene.add(k.root);
    const col = i % cols, row = Math.floor(i / cols);
    const vy = H - (row + 1) * ch;
    renderer.setViewport(col * cw, vy, cw, ch);
    renderer.setScissor(col * cw, vy, cw, ch);
    cam.position.set(x + 1.2, 2.2, 5.2);
    cam.lookAt(x, 1.0, 0);
    renderer.render(scene, cam);
    const div = document.createElement('div');
    div.textContent = label;
    Object.assign(div.style, { position: 'fixed', left: `${col * cw + 8}px`, top: `${row * ch + 6}px`, color: '#fff', font: '14px sans-serif' });
    document.body.append(div);
  });
  (window as unknown as { __poserReady: boolean }).__poserReady = true;
}
