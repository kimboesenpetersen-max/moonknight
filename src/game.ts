// Milepæl 2: Kamp-laboratoriet. Op til fire riddere (eller én mod Den Sorte) kæmper i arenaen.
import * as THREE from 'three';
import { Sound } from './core/audio';
import { frameTargets } from './core/cameraRig';
import { InputManager, deviceLabel, type Controls, type DeviceId } from './core/input';
import { makeRng } from './core/rng';
import { Roster } from './core/roster';
import { buildArena, type Arena } from './combat/arena';
import { makeArenaLayout, type ArenaLayout } from './combat/arenaLayout';
import { Dust } from './combat/effects';
import type { CombatEvent, FState, Fighter, Part } from './combat/fighter';
import { Gore, Trail } from './combat/gore';
import { AI_SLOT, Match, type Combatant } from './combat/match';
import { tuning } from './data/tuning';
import { buildKnight, disposeKnight, poseKnight, type KnightModel } from './models/knight';
import { Floaters } from './ui/floaters';

interface View {
  c: Combatant;
  model: KnightModel;
  trail: Trail;
  walkPhase: number;
  stepCount: number;
  lastState: FState;
}

export interface GameEvents {
  onChange?(): void;
  onDevice?(id: DeviceId, connected: boolean): void;
  onCombat?(e: CombatEvent, game: Game): void;
}

const MAX_DT = 1 / 20;
const PART_Y: Record<Part, number> = { head: 1.95, torso: 1.4, swordArm: 1.45, shieldArm: 1.45, legL: 0.55, legR: 0.55 };
const SEVER_TEXT: Partial<Record<Part, string>> = { head: 'HALSHUGGET!', swordArm: 'SVÆRDARMEN AF!', shieldArm: 'SKJOLDARMEN AF!', legL: 'BENET AF!', legR: 'BENET AF!' };

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  readonly input = new InputManager();
  readonly roster = new Roster();
  readonly sound = new Sound();
  readonly layout: ArenaLayout;
  readonly match: Match;
  readonly gore: Gore;
  readonly floaters: Floaters;
  private arena: Arena;
  private dust: Dust;
  private views = new Map<number, View>();
  private time = 0;
  private freeze = 0;
  private shake = 0;
  private knownDevices = new Set<DeviceId>();
  private camLook = new THREE.Vector3(0, 1, 0);
  private camBase = new THREE.Vector3();
  private raf = 0;
  private last = 0;
  private lastControls = new Map<DeviceId, Controls>();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  frames = 0;
  events: GameEvents = {};

  constructor(private canvas: HTMLCanvasElement, overlay: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.layout = makeArenaLayout(7);
    this.arena = buildArena(this.scene, this.layout);
    this.dust = new Dust(this.scene);
    this.gore = new Gore(this.scene);
    this.floaters = new Floaters(overlay);
    this.match = new Match(this.layout, tuning, makeRng(Date.now() % 100000));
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

  private entrants() {
    return this.roster.slots.flatMap((d, slot) => (d ? [{ slot, device: d }] : []));
  }

  join(device: DeviceId): boolean {
    const slot = this.roster.join(device);
    if (slot === -1) return false;
    this.sound.join();
    this.match.setEntrants(this.entrants());
    this.events.onChange?.();
    return true;
  }

  leave(device: DeviceId): boolean {
    const slot = this.roster.leave(device);
    if (slot === -1) return false;
    this.match.setEntrants(this.entrants());
    this.events.onChange?.();
    return true;
  }

  /** Én frame: læs input, kæmp, animér og tegn. */
  tick(dt: number): void {
    this.input.deadzone = tuning.stickDeadzone;
    const state = this.input.poll();
    this.lastControls = state;
    this.trackDevices(state);

    for (const [id, c] of state) {
      if (c.pressed.join || c.pressed.attack || c.pressed.block) this.sound.unlock();
      const slot = this.roster.indexOf(id);
      if (slot === -1 && c.pressed.join) this.join(id);
      else if (slot !== -1 && c.pressed.leave) this.leave(id);
    }

    const events: CombatEvent[] = [];
    const frozen = this.freeze > 0;
    if (frozen) this.freeze = Math.max(0, this.freeze - dt);
    const phaseBefore = this.match.phase;
    this.match.step(frozen ? 0 : dt, state, events);
    if (this.match.roundStarted) this.newRound();
    this.syncViews();
    for (const e of events) this.handle(e);
    if (phaseBefore === 'fight' && this.match.phase === 'finish') {
      this.sound.victory();
      this.events.onChange?.();
    }

    const sdt = frozen ? 0 : dt;
    this.time += sdt;
    for (const v of this.views.values()) this.updateView(v, sdt);
    if (!frozen) {
      this.gore.update(dt);
      this.dust.update(dt);
    }
    this.arena.update(dt, this.time);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.floaters.update(dt, this.camera, this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight);
    this.frames++;
  }

  private newRound(): void {
    this.match.roundStarted = false;
    this.gore.clear();
    this.floaters.clear();
    for (const v of this.views.values()) this.dropView(v);
    this.views.clear();
    for (const c of this.match.combatants) this.dust.burst(c.fighter.body.x, c.fighter.body.z, 12, 1.5);
    this.events.onChange?.();
  }

  private dropView(v: View): void {
    disposeKnight(v.model);
    v.trail.dispose();
  }

  private syncViews(): void {
    const ids = new Set(this.match.combatants.map((c) => c.fighter.id));
    for (const [id, v] of this.views) {
      if (!ids.has(id)) {
        this.dropView(v);
        this.views.delete(id);
      }
    }
    for (const c of this.match.combatants) {
      if (this.views.has(c.fighter.id)) continue;
      const model = buildKnight(c.def);
      this.scene.add(model.root);
      this.views.set(c.fighter.id, { c, model, trail: new Trail(this.scene, c.def.plume), walkPhase: 0, stepCount: 0, lastState: 'ready' });
    }
  }

  private pan(f: Fighter): number {
    return f.body.x / this.layout.radius;
  }

  private hitPoint(target: Fighter, attacker: Fighter | undefined, part: Part): THREE.Vector3 {
    const p = new THREE.Vector3(target.body.x, PART_Y[part], target.body.z);
    if (attacker) {
      const dx = attacker.body.x - target.body.x, dz = attacker.body.z - target.body.z, d = Math.hypot(dx, dz) || 1;
      p.x += (dx / d) * 0.3;
      p.z += (dz / d) * 0.3;
    }
    return p;
  }

  private dirFrom(a: Fighter | undefined, b: Fighter): THREE.Vector3 {
    if (!a) return new THREE.Vector3(0, 0, 0);
    const dx = b.body.x - a.body.x, dz = b.body.z - a.body.z, d = Math.hypot(dx, dz) || 1;
    return new THREE.Vector3(dx / d, 0, dz / d);
  }

  private addShake(a: number): void {
    this.shake = Math.min(1.2, this.shake + a * tuning.shake);
  }

  private handle(e: CombatEvent): void {
    const m = this.match;
    const fOf = (id: number) => m.byId(id)?.fighter;
    this.events.onCombat?.(e, this);
    switch (e.type) {
      case 'swing': {
        const f = fOf(e.f);
        if (f) this.sound.whoosh(e.kind === 'hug' && e.height !== 0, this.pan(f));
        break;
      }
      case 'hit': {
        const a = fOf(e.f), g = fOf(e.target);
        if (!g) break;
        const p = this.hitPoint(g, a, e.part);
        const dir = this.dirFrom(a, g);
        const amount = Math.round((8 + e.damage * 0.9) * tuning.bloodAmount);
        this.gore.bleed(p, dir, amount, 1 + e.damage / 40);
        const v = this.views.get(e.target);
        if (v) v.model.flash = 1;
        this.freeze = Math.max(this.freeze, tuning.hitstop * (e.damage > 25 ? 1.5 : 1));
        this.addShake(0.5 + e.damage / 40);
        this.sound.flesh(e.damage > 25, this.pan(g));
        if (e.kind === 'riposte') this.floaters.add('MODSTØD!', p, 'gold');
        else if (e.open) this.floaters.add('ÅBEN!', p, 'red');
        break;
      }
      case 'block': {
        const g = fOf(e.target), a = fOf(e.f);
        if (!g) break;
        const p = this.hitPoint(g, a, 'shieldArm');
        this.gore.sparksAt(p, 12, false);
        this.freeze = Math.max(this.freeze, tuning.hitstopBlock);
        this.addShake(0.25);
        this.sound.clang(this.pan(g));
        break;
      }
      case 'parry': {
        const g = fOf(e.f), a = fOf(e.target);
        if (!g) break;
        const p = this.hitPoint(g, a, 'shieldArm');
        this.gore.sparksAt(p, 30, true);
        this.freeze = Math.max(this.freeze, tuning.hitstop * 1.6);
        this.addShake(0.4);
        this.sound.parry(this.pan(g));
        this.floaters.add('PARADE!', p.clone().setY(2.3), 'gold');
        break;
      }
      case 'guardbreak': {
        const g = fOf(e.target), a = fOf(e.f);
        if (!g) break;
        const p = this.hitPoint(g, a, 'shieldArm');
        this.gore.sparksAt(p, 18, true);
        this.sound.clang(this.pan(g));
        this.addShake(0.5);
        this.floaters.add('BLOKKEN BRUDT!', p.clone().setY(2.3), 'red');
        break;
      }
      case 'sever': {
        const g = fOf(e.target), a = fOf(e.f), v = this.views.get(e.target);
        if (!g || !v) break;
        const limb = v.model.limbs[e.part as Exclude<Part, 'torso'>];
        if (limb && limb.parent) {
          const stump = limb.position.clone();
          const parent = limb.parent;
          this.gore.sever(limb, this.dirFrom(a, g));
          const up = e.part === 'legL' || e.part === 'legR' ? new THREE.Vector3(0, -0.2, 0) : new THREE.Vector3(0, 0.6, 0);
          this.gore.spurt(parent, stump, up.add(this.dirFrom(a, g).multiplyScalar(0.3)), e.part === 'head' ? 4 : 3);
        }
        this.gore.bleed(this.hitPoint(g, a, e.part), this.dirFrom(a, g), Math.round(40 * tuning.bloodAmount), 1.6);
        this.sound.sever(this.pan(g));
        this.freeze = Math.max(this.freeze, tuning.hitstop * 2.2);
        this.addShake(1.2);
        this.floaters.add(SEVER_TEXT[e.part] ?? '', this.hitPoint(g, undefined, 'head').setY(2.5), 'red');
        break;
      }
      case 'down': {
        const g = fOf(e.target);
        if (g) this.sound.fall(this.pan(g), 0.15);
        break;
      }
      case 'death': {
        const g = fOf(e.target);
        if (!g) break;
        this.sound.death(this.pan(g));
        if (e.reason === 'fik nådesstødet') this.floaters.add('NÅDESSTØD', this.hitPoint(g, undefined, 'head').setY(1.4), 'red');
        if (e.reason === 'forblødte') this.floaters.add('FORBLØDTE', this.hitPoint(g, undefined, 'head').setY(1.2), 'small');
        this.events.onChange?.();
        break;
      }
      case 'exhausted': {
        const f = fOf(e.f);
        if (!f) break;
        this.sound.pant(this.pan(f));
        this.floaters.add('UDMATTET', this.hitPoint(f, undefined, 'head').setY(2.4), 'small');
        break;
      }
      case 'noRiposte': {
        const f = fOf(e.f), c = m.byId(e.f);
        if (!f || c?.slot === AI_SLOT) break;
        this.sound.deny(this.pan(f));
        this.floaters.add('B virker kun lige efter en parade', this.hitPoint(f, undefined, 'head').setY(2.4), 'small');
        break;
      }
    }
  }

  private updateView(v: View, dt: number): void {
    const f = v.c.fighter, m = v.model;
    const b = f.body;
    const speed = f.state === 'ready' ? Math.hypot(b.vx, b.vz) : 0;
    v.walkPhase += (speed / Math.max(0.1, tuning.stepLength)) * Math.PI * dt;
    const steps = Math.floor(v.walkPhase / Math.PI + 0.5);
    if (steps !== v.stepCount) {
      v.stepCount = steps;
      if (speed > 0.4) {
        const side = steps % 2 ? 0.15 : -0.15;
        this.dust.burst(b.x + Math.cos(b.facing) * side, b.z - Math.sin(b.facing) * side, 3, 0.7);
        this.sound.step(Math.min(1, speed / tuning.walkSpeed), this.pan(f));
      }
    }
    if (v.lastState !== f.state && (f.state === 'dead' || f.state === 'down')) this.dust.burst(b.x, b.z, 16, 1.6);
    v.lastState = f.state;

    m.root.position.set(b.x, 0, b.z);
    m.root.rotation.y = b.facing;
    poseKnight(m, {
      state: f.state,
      attackKind: f.attack?.kind ?? null,
      attackHeight: f.attack?.height ?? 0,
      progress: f.stateDur > 0 ? Math.min(1, f.stateTime / f.stateDur) : 0,
      blocking: f.blocking,
      height: f.height,
      walkPhase: v.walkPhase,
      walk: Math.min(1, speed / Math.max(0.1, tuning.walkSpeed)),
      exhausted: f.exhausted,
      lost: f.lost,
      time: this.time + f.id * 1.7,
    }, dt);

    const ring = m.ring.material as THREE.MeshBasicMaterial;
    const connected = v.c.slot === AI_SLOT || (!!v.c.device && this.lastControls.has(v.c.device));
    ring.visible = f.state !== 'dead';
    ring.opacity = f.state === 'down' ? 0.2 : connected ? 0.55 : 0.15 + 0.2 * (Math.sin(this.time * 6) * 0.5 + 0.5);

    const active = f.state === 'strike' || (f.state === 'windup' && f.stateDur > 0 && f.stateTime / f.stateDur > 0.85);
    m.root.updateMatrixWorld(true);
    m.parts.swordTip.getWorldPosition(this.v1);
    m.parts.sword.localToWorld(this.v2.set(0, 0, 0.45));
    v.trail.update(active && !f.lost.swordArm, this.v1, this.v2, dt);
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
    const fs = this.match.fighters;
    const k = 1 - Math.exp(-tuning.camFollow * dt);
    if (fs.length === 0) {
      // Ingen spillere endnu: kameraet kredser langsomt om arenaen.
      const a = 0.9 + this.time * 0.06 + performance.now() / 16000;
      this.camBase.lerp(this.v1.set(Math.sin(a) * 13, 5.5, Math.cos(a) * 13), 1 - Math.exp(-1.5 * dt));
      this.camLook.lerp(this.v2.set(0, 1.2, 0), k);
    } else {
      const alive = fs.filter((f) => f.state !== 'dead');
      const t = frameTargets((alive.length ? alive : fs).map((x) => x.body), tuning.camHeight, tuning.camDistance, this.camera.aspect);
      this.camBase.lerp(this.v1.set(t.pos.x, t.pos.y, t.pos.z), k);
      this.camLook.lerp(this.v2.set(t.look.x, t.look.y, t.look.z), k);
    }
    this.shake *= Math.pow(0.004, dt);
    const s = this.shake * 0.25;
    this.camera.position.set(this.camBase.x + (Math.random() - 0.5) * s, this.camBase.y + (Math.random() - 0.5) * s, this.camBase.z + (Math.random() - 0.5) * s);
    this.camera.lookAt(this.camLook);
  }

  snapshotConnected(c: Combatant): boolean {
    return c.slot === AI_SLOT || (!!c.device && this.lastControls.has(c.device));
  }

  /** Lille, stabil snapshot til tests og fejlsøgning. */
  snapshot() {
    const m = this.match;
    const fighter = (c: Combatant) => {
      const f = c.fighter;
      return {
        id: f.id,
        name: c.def.name,
        slot: c.slot,
        ai: c.slot === AI_SLOT,
        device: c.device,
        deviceLabel: c.device ? deviceLabel(c.device) : 'Computer',
        x: f.body.x,
        z: f.body.z,
        facing: f.body.facing,
        hp: f.hp,
        maxHp: f.maxHp,
        stamina: f.stamina,
        state: f.state,
        blocking: f.blocking,
        height: f.height,
        lost: Object.entries(f.lost).filter(([, v]) => v).map(([k]) => k),
        connected: c.slot === AI_SLOT || (!!c.device && this.lastControls.has(c.device)),
      };
    };
    return {
      frames: this.frames,
      phase: m.phase,
      round: m.round,
      wins: [...m.wins],
      winner: m.winner?.def.name ?? null,
      limbs: this.gore.limbCount,
      fighters: m.combatants.map(fighter),
      players: m.combatants.filter((c) => c.slot !== AI_SLOT).map(fighter),
      waiting: this.roster.slots.flatMap((d, slot) => (d && !m.inRound(slot) ? [slot] : [])),
    };
  }

  dispose(): void {
    this.stop();
    this.sound.dispose();
    this.renderer.dispose();
  }
}
