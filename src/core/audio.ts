// Al lyd syntetiseres med Web Audio. Ingen lydfiler.
// Browsere tillader først lyd efter et klik eller tastetryk, så unlock() kaldes ved første input.

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private wind: AudioBufferSourceNode | null = null;
  muted = false;

  unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.7;
        this.master.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.startWind();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  /** Lav, hul vind, der altid ligger under alt andet. */
  private startWind(): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 380;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 160;
    lfo.connect(lg).connect(f.frequency);
    src.connect(f).connect(g).connect(master);
    src.start();
    lfo.start();
    this.wind = src;
  }

  /** Et tungt skridt: dumpt bump i jorden og et lille klirr fra rustningen. */
  step(weight = 1, pan = 0): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(master);

    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.6 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260 + Math.random() * 80;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * weight, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(lp).connect(g).connect(out);
    src.start(t, Math.random() * 0.5, 0.2);

    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(90, t);
    thump.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.25 * weight, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    thump.connect(tg).connect(out);
    thump.start(t);
    thump.stop(t + 0.13);

    // Ringbrynje og plader, der rasler.
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 2400 + Math.random() * 1800;
      const og = ctx.createGain();
      const s = t + 0.02 + i * 0.03 + Math.random() * 0.02;
      og.gain.setValueAtTime(0.0001, t);
      og.gain.setValueAtTime(0.025 * weight, s);
      og.gain.exponentialRampToValueAtTime(0.0001, s + 0.07);
      o.connect(og).connect(out);
      o.start(t);
      o.stop(s + 0.08);
    }
  }

  /** Skjold løftes: kort metallisk skrab. */
  shield(pan = 0): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(master);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.12);
    bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(bp).connect(g).connect(p);
    src.start(t, Math.random() * 0.5, 0.16);
  }

  /** En dyb gongagtig tone, når en ridder træder ind i arenaen. */
  join(): void {
    const { ctx, master } = this;
    if (!ctx || !master || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    for (const [f, a] of [[73, 0.3], [110, 0.15], [146.8, 0.08], [196, 0.05]] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 2.3);
    }
  }

  private out(pan: number): { ctx: AudioContext; out: AudioNode; t: number } | null {
    const { ctx, master } = this;
    if (!ctx || !master || !this.noise || ctx.state !== 'running') return null;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(master);
    return { ctx, out: p, t: ctx.currentTime };
  }

  private burst(o: { ctx: AudioContext; out: AudioNode; t: number }, type: BiquadFilterType, f0: number, f1: number, q: number, gain: number, len: number, delay = 0): void {
    const { ctx, out } = o;
    const t = o.t + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, len * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.4, len + 0.05);
  }

  private tone(o: { ctx: AudioContext; out: AudioNode; t: number }, type: OscillatorType, f0: number, f1: number, gain: number, len: number, delay = 0): void {
    const { ctx, out } = o;
    const t = o.t + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }

  /** Sværdet skærer luften. */
  whoosh(heavy: boolean, pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.burst(o, 'bandpass', heavy ? 500 : 900, heavy ? 1800 : 2600, 1.4, heavy ? 0.32 : 0.22, heavy ? 0.22 : 0.15);
  }

  /** Stål mod skjold. */
  clang(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.burst(o, 'highpass', 2500, 1500, 0.8, 0.35, 0.08);
    for (const [f, a] of [[620, 0.14], [1480, 0.09], [2330, 0.06], [3710, 0.04]] as const) this.tone(o, 'triangle', f * (0.97 + Math.random() * 0.06), f * 0.98, a, 0.5 + Math.random() * 0.3);
    this.tone(o, 'sine', 110, 70, 0.25, 0.12);
  }

  /** Den rene, høje klang af en parade. */
  parry(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.burst(o, 'highpass', 4000, 3000, 0.8, 0.3, 0.06);
    for (const [f, a] of [[1320, 0.16], [1980, 0.12], [2640, 0.08], [3960, 0.05]] as const) this.tone(o, 'sine', f, f * 1.01, a, 1.1);
  }

  /** Klinge i kød: dumpt bump og et vådt knas. */
  flesh(big: boolean, pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.tone(o, 'sine', big ? 130 : 160, 40, big ? 0.6 : 0.45, 0.18);
    this.burst(o, 'lowpass', 1800, 300, 1, big ? 0.5 : 0.35, 0.16);
    this.burst(o, 'bandpass', 900, 500, 4, 0.25, 0.09, 0.02);
  }

  /** Knogle, der knækker, og et lem, der ryger. */
  sever(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    for (let i = 0; i < 4; i++) this.burst(o, 'bandpass', 2400 - i * 300, 900, 6, 0.3, 0.035, i * 0.025);
    this.burst(o, 'lowpass', 900, 150, 1, 0.45, 0.35, 0.05);
    this.tone(o, 'sine', 90, 35, 0.5, 0.3);
  }

  /** Et sidste, rallende støn. */
  death(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    const { ctx, out, t } = o;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(60, t + 1.1);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 550;
    f.Q.value = 3;
    const trem = ctx.createOscillator();
    trem.frequency.value = 23;
    const tg = ctx.createGain();
    tg.gain.value = 0.06;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    trem.connect(tg).connect(g.gain);
    osc.connect(f).connect(g).connect(out);
    osc.start(t); trem.start(t);
    osc.stop(t + 1.25); trem.stop(t + 1.25);
    this.fall(pan, 0.5);
  }

  /** En ridder i rustning, der rammer jorden. */
  fall(pan = 0, delay = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.tone(o, 'sine', 80, 35, 0.6, 0.3, delay);
    this.burst(o, 'lowpass', 600, 120, 1, 0.5, 0.3, delay);
    for (let i = 0; i < 5; i++) this.tone(o, 'triangle', 1800 + Math.random() * 2000, 1500, 0.04, 0.12, delay + 0.02 + i * 0.03);
  }

  /** Sejr: dyb gong og en mørk akkord. */
  victory(): void {
    this.join();
    const o = this.out(0);
    if (!o) return;
    for (const [f, a] of [[55, 0.25], [82.4, 0.12], [65.4, 0.1]] as const) this.tone(o, 'triangle', f, f * 0.99, a, 3);
  }

  /** Et tomt klik: handlingen kunne ikke udføres. */
  deny(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    this.tone(o, 'square', 140, 120, 0.05, 0.06);
  }

  /** Tung vejrtrækning, når udholdenheden slipper op. */
  pant(pan = 0): void {
    const o = this.out(pan);
    if (!o) return;
    for (let i = 0; i < 2; i++) this.burst(o, 'bandpass', 900, 600, 1.5, 0.12, 0.35, i * 0.45);
  }

  dispose(): void {
    this.wind?.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
