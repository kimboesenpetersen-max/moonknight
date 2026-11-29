// Korte tekster, der svæver op over en ridder: "PARADE!", "BENET AF!" osv.
export interface WorldPos { x: number; y: number; z: number }

interface Floater { el: HTMLElement; pos: WorldPos; age: number; life: number }

export class Floaters {
  private list: Floater[] = [];

  constructor(private root: HTMLElement) {}

  add(text: string, pos: WorldPos, kind: 'big' | 'red' | 'gold' | 'small' = 'big'): void {
    const el = document.createElement('div');
    el.className = `floater ${kind}`;
    el.textContent = text;
    this.root.append(el);
    this.list.push({ el, pos: { ...pos }, age: 0, life: kind === 'small' ? 1.1 : 1.4 });
    while (this.list.length > 12) this.list.shift()!.el.remove();
  }

  update(dt: number, project: (p: WorldPos) => { x: number; y: number }): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.age += dt;
      if (f.age >= f.life) {
        f.el.remove();
        this.list.splice(i, 1);
        continue;
      }
      const s = project({ x: f.pos.x, y: f.pos.y + f.age * 0.6, z: f.pos.z });
      const k = f.age / f.life;
      const pop = f.age < 0.12 ? 0.6 + (f.age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (f.age - 0.12) * 0.8);
      f.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) scale(${pop})`;
      f.el.style.opacity = String(k > 0.7 ? (1 - k) / 0.3 : 1);
    }
  }

  clear(): void {
    for (const f of this.list) f.el.remove();
    this.list = [];
  }
}
