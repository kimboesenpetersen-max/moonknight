import { describe, expect, it } from 'vitest';
import { emptyControls, type Controls, type Height } from '../src/core/input';
import { DEFAULT_TUNING, type Tuning } from '../src/data/tuning';
import { Match } from '../src/combat/match';
import type { DeviceId } from '../src/core/input';
import { applyControls, classicMove, makeFighter, moveFighter, pickPart, resolveBodies, resolveStrikes, updateFighter, type CombatEvent, type Fighter } from '../src/combat/fighter';

const base = { damage: 1, stamina: 1, hp: 1, speed: 1 };
const T = (o: Partial<Tuning> = {}): Tuning => ({ ...DEFAULT_TUNING, severChance: 0, severWoundBonus: 0, ...o });

/** To riddere 1,6 m fra hinanden, vendt mod hinanden. */
function duel(t: Tuning) {
  const a = makeFighter(1, 'A', base, 0, 0, 1, t); // vender mod højre
  const b = makeFighter(2, 'B', base, 1.6, 0, -1, t); // vender mod venstre
  return { a, b };
}

function ctrl(p: Partial<{ attack: boolean; thrust: boolean; special: boolean; block: boolean; height: Height }> = {}): Controls {
  const c = emptyControls();
  c.height = p.height ?? 0;
  c.pressed.attack = !!p.attack;
  c.pressed.thrust = !!p.thrust;
  c.pressed.special = !!p.special;
  c.held.block = !!p.block;
  return c;
}

/** Kører kampen i små skridt. controls(i) giver hver riddes knapper. */
function run(fs: Fighter[], t: Tuning, secs: number, controls: (f: Fighter, step: number) => Controls | undefined, rnd = () => 0.5) {
  const ev: CombatEvent[] = [];
  const n = Math.round(secs * 120);
  for (let i = 0; i < n; i++) {
    for (const f of fs) applyControls(f, controls(f, i), t, ev);
    for (const f of fs) {
      updateFighter(f, 1 / 120, t, ev);
      moveFighter(f, nearest(f, fs), t, 1 / 120);
    }
    resolveBodies(fs, t.arenaHalfWidth, t.arenaHalfDepth);
    resolveStrikes(fs, t, rnd, ev);
  }
  return ev;
}
function nearest(f: Fighter, fs: Fighter[]) {
  return fs.filter((g) => g !== f).sort((p, q) => Math.abs(p.body.x - f.body.x) - Math.abs(q.body.x - f.body.x))[0] ?? null;
}
const types = (ev: CombatEvent[]) => ev.map((e) => e.type);

describe('angreb', () => {
  it('hug går gennem optræk, rammevindue og komme sig', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.02, (f, i) => (f === a && i === 0 ? ctrl({ attack: true, height: 1 }) : undefined));
    expect(a.state).toBe('windup');
    expect(a.stamina).toBeLessThan(a.maxStamina);
    run([a, b], t, t.hugWindup + 0.05, () => undefined);
    expect(['strike', 'recover']).toContain(a.state);
    run([a, b], t, 1, () => undefined);
    expect(a.state).toBe('ready');
    expect(types(ev)).not.toContain('whiff');
  });

  it('et uforsvaret hug rammer og gør skade', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true, height: 0 }) : undefined));
    expect(types(ev)).toContain('hit');
    expect(b.hp).toBeLessThan(b.maxHp);
  });

  it('et hug i luften er en bom', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = 8;
    const ev = run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true }) : undefined));
    expect(types(ev)).toContain('whiff');
    expect(b.hp).toBe(b.maxHp);
  });

  it('knaptryk huskes kort, mens man er optaget', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = 8;
    // Tryk igen lige før det første hug er færdigt.
    const total = t.hugWindup + t.hugActive + t.hugRecovery;
    const pressAt = Math.round((total - 0.08) * 120);
    let second = false;
    run([a, b], t, total + 0.2, (f, i) => (f === a && (i === 0 || i === pressAt) ? ctrl({ attack: true }) : undefined));
    second = a.state === 'windup' || a.state === 'strike' || a.state === 'recover';
    expect(second).toBe(true);
  });

  it('Slangen (hurtigere angreb) har kortere optræk', () => {
    const t = T();
    const s = makeFighter(1, 'S', { ...base, speed: 1.12 }, 0, 0, 1, t);
    const ev: CombatEvent[] = [];
    applyControls(s, ctrl({ attack: true, height: 1 }), t, ev);
    expect(s.stateDur).toBeCloseTo(t.hugWindup / 1.12);
  });
});

describe('blok', () => {
  const blockRun = (atkH: Height, blockH: Height, early = 0.4) => {
    const t = T();
    const { a, b } = duel(t);
    // B løfter skjoldet i god tid (ikke parade), A hugger.
    const startAt = Math.round(early * 120);
    const ev = run([a, b], t, early + 1, (f, i) => {
      if (f === b) return ctrl({ block: true, height: blockH });
      return i === startAt ? ctrl({ attack: true, height: atkH }) : undefined;
    });
    return { a, b, ev, t };
  };

  it('blokken tager et mellemhug', () => {
    const { b, ev } = blockRun(0, 1);
    expect(types(ev)).toContain('block');
    expect(b.hp).toBe(b.maxHp);
    expect(b.stamina).toBeLessThan(b.maxStamina);
  });
  it('blokken tager et lavt hug', () => {
    const { b, ev } = blockRun(-1, -1);
    expect(types(ev)).toContain('block');
    expect(b.hp).toBe(b.maxHp);
  });
  it('slag oppefra kan ikke blokeres: man er åben og tager ekstra skade', () => {
    const { b, ev } = blockRun(1, 1);
    const hit = ev.find((e) => e.type === 'hit');
    expect(hit && hit.type === 'hit' && hit.open).toBe(true);
    expect(b.hp).toBeLessThan(b.maxHp);
  });
  it('man kan ikke blokere et hug bagfra', () => {
    const t = T();
    const { a, b } = duel(t);
    // B er låst på C foran sig; A kommer bagfra.
    const c = makeFighter(3, 'C', base, 2.6, 0, -1, t);
    b.body.dir = 1;
    const ev = run([a, b, c], t, 1, (f, i) => (f === b ? ctrl({ block: true, height: 1 }) : f === a && i === 0 ? ctrl({ attack: true, height: 1 }) : undefined));
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ f: 1, target: 2 });
  });
  it('uden venstre arm kan man stadig blokere med sværdet', () => {
    const t = T();
    const { a, b } = duel(t);
    b.lost.offArm = true;
    const ev = run([a, b], t, 1.4, (f, i) => (f === b ? ctrl({ block: true }) : i === 48 ? ctrl({ attack: true, height: 0 }) : undefined));
    expect(types(ev)).toContain('block');
  });
  it('blokken brydes, når udholdenheden ikke rækker', () => {
    const t = T();
    const { a, b } = duel(t);
    b.stamina = 1;
    const ev = run([a, b], t, 0.4 + 1, (f, i) => (f === b ? ctrl({ block: true }) : i === 48 ? ctrl({ attack: true, height: 0 }) : undefined));
    expect(types(ev)).toContain('guardbreak');
    expect(b.exhausted).toBe(true);
  });
});

describe('parade og modstød', () => {
  it('blok i sidste øjeblik parerer, angriberen vakler og modstødet gør stor skade', () => {
    const t = T();
    const { a, b } = duel(t);
    const windupSteps = Math.round(t.hugWindup * t.hugMidWindupFactor * 120);
    const raise = windupSteps - Math.round(t.parryWindow * 0.5 * 120);
    const ev = run([a, b], t, t.hugWindup * t.hugMidWindupFactor + 0.05, (f, i) => {
      if (f === a) return i === 0 ? ctrl({ attack: true, height: 0 }) : undefined;
      return i >= raise ? ctrl({ block: true }) : undefined;
    });
    expect(types(ev)).toContain('parry');
    expect(a.state).toBe('stagger');
    expect(b.riposteTimer).toBeGreaterThan(0);

    const hp = a.hp;
    const ev2 = run([a, b], t, 0.5, (f, i) => (f === b && i === 0 ? ctrl({ attack: true }) : undefined));
    const hit = ev2.find((e) => e.type === 'hit');
    expect(hit && hit.type === 'hit' && hit.kind).toBe('riposte');
    expect(hp - a.hp).toBeGreaterThan(t.hugMidDamage);
  });

});

describe('bevægelse på kamppladsen', () => {
  it('ridderen vender altid mod modstanderen, også når han går væk', () => {
    const t = T();
    const { a, b } = duel(t);
    const c = emptyControls();
    c.moveX = -1; // væk fra B
    run([a, b], t, 1, (f) => (f === a ? c : undefined));
    expect(a.body.dir).toBe(1);
    expect(a.body.x).toBeLessThan(-0.5);
    // Baglæns er langsommere end forlæns.
    expect(Math.abs(a.body.vx)).toBeCloseTo(t.walkSpeed * t.backpedalFactor, 1);
  });
  it('op og ned på stikket flytter i dybden', () => {
    const t = T();
    const { a, b } = duel(t);
    const c = emptyControls();
    c.moveY = 1; // op = ind i billedet
    run([a, b], t, 0.6, (f) => (f === a ? c : undefined));
    expect(a.body.z).toBeLessThan(-0.3);
    expect(a.body.dir).toBe(1);
  });
  it('vender rundt, når man går forbi modstanderen', () => {
    const t = T();
    const { a, b } = duel(t);
    a.body.x = 3;
    run([a, b], t, 0.1, () => undefined);
    expect(a.body.dir).toBe(-1);
  });
  it('står man forskudt i dybden, rammer hugget ikke', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.z = 1.2;
    const ev = run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true }) : undefined));
    expect(types(ev)).toContain('whiff');
  });
  it('kan ikke gå ud af banen', () => {
    const t = T();
    const { a, b } = duel(t);
    const c = emptyControls();
    c.moveX = -1;
    c.moveY = -1;
    run([a, b], t, 12, (f) => (f === a ? c : undefined));
    expect(a.body.x).toBeGreaterThanOrEqual(-t.arenaHalfWidth);
    expect(a.body.z).toBeLessThanOrEqual(t.arenaHalfDepth);
  });
});

/** Klassisk styring som originalen: én fire-knap + retning (x højre, y op = ind i billedet). */
function kb(fire: boolean, x = 0, y = 0): Controls {
  const c = emptyControls();
  c.classic = true;
  c.moveX = x;
  c.moveY = y;
  c.held.attack = fire;
  return c;
}

describe('én knap + retning (som originalen)', () => {
  it('de otte retninger giver de otte kampbevægelser (vendt mod højre)', () => {
    expect(classicMove(-1, 1)).toBe('knife');
    expect(classicMove(0, 1)).toBe('chop');
    expect(classicMove(1, 1)).toBe('thrustUp');
    expect(classicMove(-1, 0)).toBe('backstab');
    expect(classicMove(1, 0)).toBe('swing');
    expect(classicMove(-1, -1)).toBe('block');
    expect(classicMove(0, -1)).toBe('dodge');
    expect(classicMove(1, -1)).toBe('lunge');
    expect(classicMove(0, 0)).toBe('guard'); // knappen alene: sving (se nedenfor)
  });

  const firstSwing = (x: number, y: number) => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.8, (f, i) => (f === a && i < 10 ? kb(true, x, y) : undefined));
    return ev.find((e) => e.type === 'swing');
  };
  it('knap + op er hug oppefra, knap + frem er sving', () => {
    expect(firstSwing(0, 1)).toMatchObject({ kind: 'hug', height: 1 });
    expect(firstSwing(1, 0)).toMatchObject({ kind: 'hug', height: 0 });
  });
  it('knap + skråt op frem er opadgående stik, skråt ned frem er udfald', () => {
    expect(firstSwing(1, 1)).toMatchObject({ kind: 'stik', height: 1 });
    expect(firstSwing(1, -1)).toMatchObject({ kind: 'lunge' });
  });
  it('retningen regnes fra ridderen: vendt mod venstre er frem = venstre', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.8, (f, i) => (f === b && i < 10 ? kb(true, -1, 0) : undefined));
    expect(ev.find((e) => e.type === 'swing')).toMatchObject({ f: 2, kind: 'hug', height: 0 });
  });
  it('udfaldet rækker længere end et sving', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = t.hugReach + 0.6;
    const ev = run([a, b], t, 1.2, (f, i) => (f === a && i < 10 ? kb(true, 1, -1) : undefined));
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ kind: 'lunge' });
  });
  it('bagudstikket rammer den, der står bag ved', () => {
    const t = T();
    const a = makeFighter(1, 'A', base, 0, 0, 1, t);
    const front = makeFighter(2, 'F', base, 1.15, 0, -1, t);
    const behind = makeFighter(3, 'B', base, -1.3, 0, 1, t);
    const ev = run([a, front, behind], t, 0.8, (f, i) => (f === a && i < 10 ? kb(true, -1, 0) : undefined));
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ target: 3, kind: 'backstab' });
  });
  it('en skrå retning tastet som to taster bliver ikke til den første tasts bevægelse', () => {
    const t = T();
    const { a, b } = duel(t);
    // Shift + A (←) i to frames, derefter + S (↙ = blok).
    const ev = run([a, b], t, 0.5, (f, i) => (f === a ? (i < 4 ? kb(true, -1, 0) : kb(true, -1, -1)) : undefined));
    expect(ev.find((e) => e.type === 'swing')).toBeUndefined();
    expect(a.blocking).toBe(true);
  });
  it('man går ikke, mens man holder knappen', () => {
    const t = T();
    const { a, b } = duel(t);
    run([a, b], t, 0.1, (f) => (f === a ? kb(true, -1, -1) : undefined));
    expect(a.body.x).toBeCloseTo(0, 2);
  });
  it('et kort tryk på knappen alene er et sving', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.8, (f, i) => (f === a ? kb(i < 5) : undefined));
    expect(ev.find((e) => e.type === 'swing')).toMatchObject({ f: 1, kind: 'hug', height: 0 });
  });
  it('knappen holdt alene svinger efter et øjeblik og bliver ved', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = 9;
    const ev = run([a, b], t, 3, (f) => (f === a ? kb(true) : undefined));
    expect(types(ev).filter((x) => x === 'swing').length).toBeGreaterThanOrEqual(2);
  });
  it('knap holdt, så retning: retningen vinder (hug oppefra), og slip giver ikke et ekstra sving', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = 9;
    const ev = run([a, b], t, 2, (f, i) => (f === a ? (i < 6 ? kb(true) : i < 30 ? kb(true, 0, 1) : kb(false)) : undefined));
    const swings = ev.filter((e) => e.type === 'swing');
    expect(swings).toHaveLength(1);
    expect(swings[0]).toMatchObject({ height: 1 });
  });
  it('knap + skråt ned tilbage er blok, og den tager et sving', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 1.4, (f, i) => (f === b ? kb(true, 1, -1) : i === 48 ? ctrl({ attack: true, height: 0 }) : undefined));
    expect(b.blocking).toBe(true);
    expect(types(ev)).toContain('block');
  });
  it('knap + ned undviger et hug oppefra', () => {
    const t = T();
    const { a, b } = duel(t);
    const dodgeAt = Math.round((t.hugWindup - 0.1) * 120);
    const ev = run([a, b], t, 1, (f, i) => {
      if (f === a) return i === 0 ? ctrl({ attack: true, height: 1 }) : undefined;
      return i >= dodgeAt && i < dodgeAt + 10 ? kb(true, 0, -1) : undefined;
    });
    expect(types(ev)).toContain('dodge');
    expect(types(ev)).not.toContain('hit');
    expect(b.hp).toBe(b.maxHp);
    expect(b.body.z).toBeGreaterThan(0.5); // ud mod skærmen
  });
  it('holder man knap + ned, undviger man kun én gang', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 2, (f) => (f === a ? kb(true, 0, -1) : undefined));
    expect(types(ev).filter((x) => x === 'dodge')).toHaveLength(1);
  });
  it('holder man knap + frem, svinger han igen og igen', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.x = 9;
    const ev = run([a, b], t, 3, (f) => (f === a ? kb(true, 1, 0) : undefined));
    expect(types(ev).filter((x) => x === 'swing').length).toBeGreaterThanOrEqual(2);
  });
});

describe('knive', () => {
  const throwRun = (setup: (a: Fighter, b: Fighter) => void, bCtrl?: Controls) => {
    const t = T();
    const m = new Match(t, () => 0.9);
    m.setEntrants([{ slot: 0, device: 'pad-0' }, { slot: 1, device: 'pad-1' }]);
    const [a, b] = m.fighters;
    b.body.x = 4;
    setup(a, b);
    const ev: CombatEvent[] = [];
    for (let i = 0; i < 90; i++) {
      const map = new Map<DeviceId, Controls>([['pad-0', i < 6 ? kb(true, -1, 1) : kb(false)]]);
      if (bCtrl) map.set('pad-1', bCtrl);
      m.step(1 / 60, map, ev);
    }
    return { a, b, ev, t };
  };
  it('knap + skråt op tilbage kaster en kniv, der rammer på afstand', () => {
    const { a, b, ev } = throwRun(() => {});
    expect(a.knives).toBe(DEFAULT_TUNING.knives - 1);
    expect(ev.find((e) => e.type === 'hit')).toMatchObject({ kind: 'knife', target: b.id });
    expect(b.hp).toBeLessThan(b.maxHp);
  });
  it('en kniv kan blokeres', () => {
    const { b, ev } = throwRun(() => {}, kb(true, 1, -1));
    expect(types(ev)).toContain('knifeBlocked');
    expect(b.hp).toBe(b.maxHp);
  });
  it('en kniv flyver forbi den, der står på en anden dybde', () => {
    const { b } = throwRun((_a, b) => { b.body.z = 1.5; });
    expect(b.hp).toBe(b.maxHp);
  });
  it('uden knive sker der intet', () => {
    const { a, ev } = throwRun((a) => { a.knives = 0; });
    expect(types(ev)).toContain('noKnife');
    expect(a.knives).toBe(0);
  });
});

describe('udholdenhed', () => {
  it('bliver udmattet og kommer sig igen', () => {
    const t = T();
    const { a, b } = duel(t);
    b.body.z = 9;
    const ev = run([a, b], t, 6, (f, i) => (f === a && i % 10 === 0 ? ctrl({ attack: true }) : undefined));
    expect(types(ev)).toContain('exhausted');
    run([a, b], t, 6, () => undefined);
    expect(a.exhausted).toBe(false);
    expect(a.stamina).toBeGreaterThan(t.exhaustedRecoverAt);
  });
  it('udmattet er langsommere', () => {
    const t = T();
    const { a } = duel(t);
    a.exhausted = true;
    a.stamina = 5;
    applyControls(a, ctrl({ attack: true, height: 1 }), t, []);
    expect(a.stateDur).toBeCloseTo(t.hugWindup * t.exhaustedSlow);
  });
});

describe('krop og død', () => {
  it('et højt hug mod en frisk, blokerende ridder dræber sjældent i ét slag', () => {
    const t = { ...DEFAULT_TUNING };
    let dead = 0;
    const N = 2000;
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < N; n++) {
      const a = makeFighter(1, 'A', base, 0, 0, 1, t);
      const b = makeFighter(2, 'B', base, 1.6, 0, -1, t);
      run([a, b], t, 1, (f, i) => (f === b ? ctrl({ block: true }) : i === 0 ? ctrl({ attack: true, height: 1 }) : undefined), rnd);
      expect(b.hp).toBeLessThan(b.maxHp); // højt hug går igennem blokken
      if (b.state === 'dead') dead++;
    }
    // Kun halshugning kan dræbe i ét slag: ca. 1 ud af 15.
    expect(dead / N).toBeGreaterThan(0.03);
    expect(dead / N).toBeLessThan(0.1);
  });

  it('lavt hug rammer benene, højt rammer oftest hoved eller arme', () => {
    const lost = { head: false, torso: false, swordArm: false, offArm: false, legL: false, legR: false };
    expect(['legL', 'legR']).toContain(pickPart('hug', -1, () => 0.1, lost));
    expect(pickPart('hug', 1, () => 0.1, lost)).toBe('head');
    expect(pickPart('hug', 1, () => 0.1, { ...lost, head: true })).toBe('torso');
  });

  const severRun = (height: Height, rolls: number[]) => {
    const t = T({ severChance: 1, severMinDamage: 0 });
    const { a, b } = duel(t);
    let i = 0;
    const ev = run([a, b], t, 1, (f, s) => (f === a && s === 0 ? ctrl({ attack: true, height }) : undefined), () => rolls[Math.min(i++, rolls.length - 1)]);
    return { a, b, ev };
  };

  it('ben hugget af: ridderen styrter og er nedlagt', () => {
    const { b, ev } = severRun(-1, [0.1, 0.0]);
    expect(types(ev)).toContain('sever');
    expect(b.lost.legL).toBe(true);
    expect(b.state).toBe('down');
  });
  it('halshugning er død med det samme', () => {
    const { b, ev } = severRun(1, [0.1, 0.0]);
    expect(b.lost.head).toBe(true);
    expect(b.state).toBe('dead');
    expect(types(ev)).toContain('death');
  });
  it('skjoldarm af: kæmper videre uden blok', () => {
    const { b } = severRun(1, [0.6, 0.0]);
    expect(b.lost.offArm).toBe(true);
    expect(b.state).toBe('ready');
  });
  it('en nedlagt ridder forbløder', () => {
    const t = T();
    const { a, b } = duel(t);
    b.lost.legL = true;
    b.state = 'down';
    const ev = run([a, b], t, t.bleedOut + 0.1, () => undefined);
    expect(b.state).toBe('dead');
    expect(ev.find((e) => e.type === 'death')).toMatchObject({ reason: 'forblødte' });
  });
  it('nådesstød dræber en nedlagt ridder', () => {
    const t = T();
    const { a, b } = duel(t);
    b.state = 'down';
    const ev = run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true, height: -1 }) : undefined));
    expect(b.state).toBe('dead');
    expect(ev.find((e) => e.type === 'death')).toMatchObject({ reason: 'fik nådesstødet' });
  });
  it('liv på nul dræber', () => {
    const t = T({ hugHighDamage: 500 });
    const { a, b } = duel(t);
    run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true, height: 1 }) : undefined));
    expect(b.state).toBe('dead');
  });
  it('uden sværdarm kan man ikke angribe', () => {
    const t = T();
    const { a, b } = duel(t);
    a.lost.swordArm = true;
    run([a, b], t, 0.1, (f) => (f === a ? ctrl({ attack: true }) : undefined));
    expect(a.state).toBe('ready');
  });
  it('Ravnen gør mere skade end en almindelig ridder', () => {
    const t = T();
    const hitWith = (dmg: number) => {
      const a = makeFighter(1, 'A', { ...base, damage: dmg }, 0, 0, 1, t);
      const b = makeFighter(2, 'B', base, 1.6, 0, -1, t);
      run([a, b], t, 1, (f, i) => (f === a && i === 0 ? ctrl({ attack: true, height: 0 }) : undefined), () => 0.9);
      return b.maxHp - b.hp;
    };
    expect(hitWith(1.15)).toBeCloseTo(hitWith(1) * 1.15);
  });
});
