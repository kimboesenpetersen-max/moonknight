// Milepæl 1: op til fire riddere går rundt i en low-poly arena med controller eller tastatur.
import * as THREE from 'three';
import { Sound } from './core/audio';
import { frameTargets } from './core/cameraRig';
import { InputManager, deviceLabel, type Controls, type DeviceId, type Height } from './core/input';
import { Roster } from './core/roster';
import { buildArena, type Arena } from './combat/arena';
import { makeArenaLayout, type ArenaLayout } from './combat/arenaLayout';
import { Dust } from './combat/effects';
import { makeBody, resolveCollisions, stepBody, type Body } from './combat/movement';
import { KNIGHTS, type KnightDef } from './data/knights';
import { tuning } from './data/tuning';
import { buildKnight, poseKnight, type KnightModel } from './models/knight';

export interface KnightState {
  def: KnightDef;
  slot: number;
  model: KnightModel;
  body: Body;
  device: DeviceId | null;
  connected: boolean;
  active: boolean;
  blocking: boolean;
  height: Height;
  walkPhase: number;
  stepCount: number;
}

export interface GameEvents {
  onJoin?(k: KnightState): void;
  onLeave?(k: KnightState): void;
  onChange?(): void;
  onDevice?(id: DeviceId, connected: boolean): void;
}

const MAX_DT = 1 / 20;
const SUB_DT = 1 / 120;

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  readonly input = new InputManager();
  readonly roster = new Roster();
  readonly sound = new Sound();
  readonly layout: ArenaLayout;
  readonly knights: KnightState[];
  private arena: Arena;
  private dust: Dust;
  private time = 0;
  private knownDevices = new Set<DeviceId>();
  private camLook = new THREE.Vector3(0, 1, 0);
  private raf = 0;
  private last = 0;
  frames = 0;
  events: GameEvents = {};

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.layout = makeArenaLayout(7);
    this.arena = buildArena(this.scene, this.layout);
    this.dust = new Dust(this.scene);
    this.knights = KNIGHTS.map((def, slot) => {
      const model = buildKnight(def);
      const sp = this.layout.spawns[slot];
      model.root.visible = false;
      this.scene.add(model.root);
      return {
        def, slot, model,
        body: makeBody(sp.x, sp.z, sp.facing, tuning.knightRadius),
        device: null, connected: true, active: false, blocking: false, height: 0 as Height, walkPhase: 0, stepCount: 0,
      };
    });
    this.camera.position.set(0, tuning.camHeight, tuning.camDistance);
    this.resize();
  }

  start(): void {
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(MAX_DT, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.tick(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  resize(): void {
    const w = Math.max(1, this.canvas.clientWidth || innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || innerHeight);
    // Begræns antal pixels, så 4K-tv og Steam Deck holder billedraten.
    const budget = Math.sqrt(3_700_000 / (w * h));
    this.renderer.setPixelRatio(Math.max(0.5, Math.min(devicePixelRatio || 1, 2, budget)));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 62 : 50;
    this.camera.updateProjectionMatrix();
  }

  get activeKnights(): KnightState[] {
    return this.knights.filter((k) => k.active);
  }

  join(device: DeviceId): KnightState | null {
    const slot = this.roster.join(device);
    if (slot === -1) return null;
    const k = this.knights[slot];
    const sp = this.layout.spawns[slot];
    k.body = makeBody(sp.x, sp.z, sp.facing, tuning.knightRadius);
    k.device = device;
    k.connected = true;
    k.active = true;
    k.blocking = false;
    k.model.root.visible = true;
    this.dust.burst(sp.x, sp.z, 14, 1.6);
    this.sound.join();
    this.events.onJoin?.(k);
    this.events.onChange?.();
    return k;
  }

  leave(device: DeviceId): KnightState | null {
    const slot = this.roster.leave(device);
    if (slot === -1) return null;
    const k = this.knights[slot];
    k.active = false;
    k.device = null;
    k.model.root.visible = false;
    this.events.onLeave?.(k);
    this.events.onChange?.();
    return k;
  }

  /** Én frame: læs input, flyt riddere, animér og tegn. */
  tick(dt: number): void {
    this.input.deadzone = tuning.stickDeadzone;
    const state = this.input.poll();
    this.trackDevices(state);

    for (const [id, c] of state) {
      if (c.pressed.join || c.pressed.attack || c.pressed.block) this.sound.unlock();
      const slot = this.roster.indexOf(id);
      if (slot === -1 && c.pressed.join) this.join(id);
      else if (slot !== -1 && c.pressed.leave) this.leave(id);
    }

    const active = this.activeKnights;
    for (const k of active) {
      const c: Controls | undefined = k.device ? state.get(k.device) : undefined;
      k.connected = !!c;
      const wasBlocking = k.blocking;
      k.blocking = !!c?.held.block;
      k.height = c?.height ?? 0;
      if (k.blocking && !wasBlocking) this.sound.shield(this.pan(k));
    }

    // Fysik i små faste skridt, så den opfører sig ens på 30, 60 og 144 Hz.
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(SUB_DT, left);
      left -= h;
      for (const k of active) {
        const c = k.device ? state.get(k.device) : undefined;
        k.body.radius = tuning.knightRadius;
        stepBody(k.body, { moveX: c?.moveX ?? 0, moveY: c?.moveY ?? 0, blocking: k.blocking }, tuning, h);
      }
      resolveCollisions(active.map((k) => k.body), this.layout.obstacles, this.layout.radius);
    }

    this.time += dt;
    for (const k of this.knights) {
      if (!k.active) continue;
      const speed = Math.hypot(k.body.vx, k.body.vz);
      k.walkPhase += (speed / Math.max(0.1, tuning.stepLength)) * Math.PI * dt;
      const steps = Math.floor(k.walkPhase / Math.PI + 0.5);
      if (steps !== k.stepCount) {
        k.stepCount = steps;
        if (speed > 0.4) {
          const fx = k.body.x + Math.cos(k.body.facing) * (steps % 2 ? 0.17 : -0.17);
          const fz = k.body.z - Math.sin(k.body.facing) * (steps % 2 ? 0.17 : -0.17);
          this.dust.burst(fx, fz, 3, 0.7);
          this.sound.step(Math.min(1, speed / tuning.walkSpeed), this.pan(k));
        }
      }
      k.model.root.position.set(k.body.x, 0, k.body.z);
      k.model.root.rotation.y = k.body.facing;
      poseKnight(k.model, {
        walkPhase: k.walkPhase,
        walk: Math.min(1, speed / Math.max(0.1, tuning.walkSpeed)),
        blocking: k.blocking,
        height: k.height,
        time: this.time + k.slot * 1.7,
      }, dt);
      const ring = k.model.ring.material as THREE.MeshBasicMaterial;
      ring.opacity = k.connected ? 0.55 : 0.15 + 0.2 * (Math.sin(this.time * 6) * 0.5 + 0.5);
    }

    this.dust.update(dt);
    this.arena.update(dt, this.time);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.frames++;
  }

  private pan(k: KnightState): number {
    return k.body.x / this.layout.radius;
  }

  private trackDevices(state: Map<DeviceId, Controls>): void {
    for (const id of state.keys()) {
      if (id.startsWith('pad-') && !this.knownDevices.has(id)) {
        this.knownDevices.add(id);
        this.events.onDevice?.(id, true);
      }
    }
    for (const id of [...this.knownDevices]) {
      if (!state.has(id)) {
        this.knownDevices.delete(id);
        this.events.onDevice?.(id, false);
      }
    }
  }

  private updateCamera(dt: number): void {
    const active = this.activeKnights;
    const k = 1 - Math.exp(-tuning.camFollow * dt);
    if (active.length === 0) {
      // Ingen spillere endnu: kameraet kredser langsomt om arenaen.
      const a = 0.9 + this.time * 0.06;
      const target = new THREE.Vector3(Math.sin(a) * 13, 5.5, Math.cos(a) * 13);
      this.camera.position.lerp(target, 1 - Math.exp(-1.5 * dt));
      this.camLook.lerp(new THREE.Vector3(0, 1.2, 0), k);
    } else {
      const t = frameTargets(active.map((x) => x.body), tuning.camHeight, tuning.camDistance, this.camera.aspect);
      this.camera.position.lerp(new THREE.Vector3(t.pos.x, t.pos.y, t.pos.z), k);
      this.camLook.lerp(new THREE.Vector3(t.look.x, t.look.y, t.look.z), k);
    }
    this.camera.lookAt(this.camLook);
  }

  /** Lille, stabil snapshot til tests og fejlsøgning. */
  snapshot() {
    return {
      frames: this.frames,
      players: this.activeKnights.map((k) => ({
        name: k.def.name,
        device: k.device,
        deviceLabel: k.device ? deviceLabel(k.device) : '',
        x: k.body.x,
        z: k.body.z,
        facing: k.body.facing,
        blocking: k.blocking,
        height: k.height,
        connected: k.connected,
      })),
    };
  }

  dispose(): void {
    this.stop();
    this.sound.dispose();
    this.renderer.dispose();
  }
}
