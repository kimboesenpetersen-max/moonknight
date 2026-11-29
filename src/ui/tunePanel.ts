// Tune-panelet: skjult panel (F2), hvor alle tal kan justeres med skydere, mens man spiller.
import { TUNE_DEFS, tuning, saveTuning, resetTuning, DEFAULT_TUNING, type TuneKey } from '../data/tuning';

export class TunePanel {
  readonly root: HTMLElement;
  private inputs = new Map<TuneKey, { range: HTMLInputElement; out: HTMLOutputElement }>();
  private msg: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('aside');
    this.root.id = 'tune';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Tune-panel');
    const h = document.createElement('h2');
    h.textContent = 'Tune-panel';
    const sub = document.createElement('p');
    sub.className = 'tune-sub';
    sub.textContent = 'Ændringer virker med det samme. Klik på en overskrift for at folde den ud. F2 lukker.';
    this.root.append(h, sub);

    let group = '';
    let box: HTMLElement = this.root;
    const openGroups = new Set(['Hug', 'Stik', 'Blok og parade']);
    for (const d of TUNE_DEFS) {
      if (d.group !== group) {
        group = d.group;
        const det = document.createElement('details');
        det.open = openGroups.has(group);
        const sum = document.createElement('summary');
        sum.textContent = group;
        det.append(sum);
        this.root.append(det);
        box = det;
      }
      const row = document.createElement('label');
      row.className = 'tune-row';
      const name = document.createElement('span');
      name.textContent = d.label;
      const out = document.createElement('output');
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(d.min);
      range.max = String(d.max);
      range.step = String(d.step);
      range.dataset.key = d.key;
      range.addEventListener('input', () => {
        tuning[d.key as TuneKey] = Number(range.value);
        this.sync();
      });
      row.append(name, out, range);
      box.append(row);
      this.inputs.set(d.key as TuneKey, { range, out });
    }

    const actions = document.createElement('div');
    actions.className = 'tune-actions';
    const btn = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      actions.append(b);
      return b;
    };
    btn('Gem', () => this.say(saveTuning() ? 'Gemt i denne browser.' : 'Kunne ikke gemme her.'));
    btn('Nulstil', () => {
      resetTuning();
      this.sync();
      this.say('Standardværdier sat (ikke gemt endnu).');
    });
    btn('Kopiér tal', () => {
      const changed = Object.fromEntries(Object.entries(tuning).filter(([k, v]) => DEFAULT_TUNING[k as TuneKey] !== v));
      const text = JSON.stringify(Object.keys(changed).length ? changed : tuning, null, 2);
      navigator.clipboard?.writeText(text).then(
        () => this.say('Kopieret. Send dem til Claude, så bliver de nye standardværdier.'),
        () => this.say(text),
      ) ?? this.say(text);
    });
    this.msg = document.createElement('p');
    this.msg.className = 'tune-msg';
    this.msg.setAttribute('role', 'status');
    this.root.append(actions, this.msg);
    parent.append(this.root);
    this.sync();

    addEventListener('keydown', (e) => {
      if (e.code === 'F2') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle(force?: boolean): void {
    this.root.hidden = force === undefined ? !this.root.hidden : !force;
    if (!this.root.hidden) this.sync();
    // Fjern fokus fra skydere, så piletasterne igen styrer ridderen.
    if (this.root.hidden && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  sync(): void {
    for (const [k, { range, out }] of this.inputs) {
      range.value = String(tuning[k]);
      out.textContent = String(Math.round(tuning[k] * 100) / 100);
    }
  }

  private say(text: string): void {
    this.msg.textContent = text;
  }
}
