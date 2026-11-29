// Korte tekster, der svæver op over en ridder: "PARADE!", "BENET AF!" osv.
import * as THREE from 'three';

interface Floater {
  el: HTMLElement;
  pos: THREE.Vector3;
  age: number;
  life: number;
}

export class Floaters {
  private list: Floater[] = [];
  private v = new THREE.Vector3();

  constructor(private root: HTMLElement) {}

  add(text: string, pos: THREE.Vector3, kind: 'big' | 'red' | 'gold' | 'small' = 'big'): void {
    const el = document.createElement('div');
    el.className = `floater ${kind}`;
    el.textContent = text;
    this.root.append(el);
    this.list.push({ el, pos: pos.clone(), age: 0, life: kind === 'small' ? 0.9 : 1.4 });
    while (this.list.length > 12) this.list.shift()!.el.remove();
  }

  update(dt: number, cam: THREE.Camera, w: number, h: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.age += dt;
      if (f.age >= f.life) {
        f.el.remove();
        this.list.splice(i, 1);
        continue;
      }
      this.v.copy(f.pos);
      this.v.y += f.age * 0.7;
      this.v.project(cam);
      const k = f.age / f.life;
      const pop = f.age < 0.12 ? 0.6 + (f.age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (f.age - 0.12) * 0.8);
      f.el.style.transform = `translate(${((this.v.x + 1) / 2) * w}px, ${((1 - this.v.y) / 2) * h}px) translate(-50%, -50%) scale(${pop})`;
      f.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : 1);
    }
  }

  clear(): void {
    for (const f of this.list) f.el.remove();
    this.list = [];
  }
}
