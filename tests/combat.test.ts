import { describe, expect, it } from 'vitest';
import { emptyControls, type Controls, type Height } from '../src/core/input';
import { DEFAULT_TUNING, type Tuning } from '../src/data/tuning';
import { applyControls, makeFighter, moveFighter, pickPart, resolveBodies, resolveStrikes, updateFighter, type CombatEvent, type Fighter } from '../src/combat/fighter';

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
  it('skjold løftet i sidste øjeblik parerer, angriberen vakler og modstødet gør stor skade', () => {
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
    const ev2 = run([a, b], t, 0.5, (f, i) => (f === b && i === 0 ? ctrl({ special: true }) : undefined));
    const hit = ev2.find((e) => e.type === 'hit');
    expect(hit && hit.type === 'hit' && hit.kind).toBe('riposte');
    expect(hp - a.hp).toBeGreaterThan(t.hugMidDamage);
  });

  it('modstød uden parade virker ikke', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.2, (f, i) => (f === b && i === 0 ? ctrl({ special: true }) : undefined));
    expect(types(ev)).toContain('noRiposte');
    expect(b.state).toBe('ready');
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

/** Klassisk tastaturstyring: x/y er retning på skærmen (x højre, y op = ind i billedet). */
function kb(p: Partial<{ attack: boolean; attackHeld: boolean; defend: boolean; x: number; y: number }> = {}): Controls {
  const c = emptyControls();
  c.classic = true;
  c.moveX = p.x ?? 0;
  c.moveY = p.y ?? 0;
  c.pressed.attack = !!p.attack;
  c.held.attack = !!(p.attack || p.attackHeld);
  c.held.block = !!p.defend;
  return c;
}

describe('klassisk styring (tastatur, som originalen)', () => {
  const firstSwing = (c: Controls) => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 0.8, (f, i) => (f === a ? (i < 20 ? { ...c, pressed: { ...c.pressed, attack: i === 0 && c.pressed.attack } } : undefined) : undefined));
    return ev.find((e) => e.type === 'swing');
  };
  it('slå + op er højt hug, slå + ned er lavt hug', () => {
    expect(firstSwing(kb({ attack: true, y: 1 }))).toMatchObject({ kind: 'hug', height: 1 });
    expect(firstSwing(kb({ attack: true, y: -1 }))).toMatchObject({ kind: 'hug', height: -1 });
  });
  it('slå + frem mod modstanderen er stik, slå alene er mellemhug', () => {
    expect(firstSwing(kb({ attack: true, x: 1 }))).toMatchObject({ kind: 'stik' });
    expect(firstSwing(kb({ attack: true }))).toMatchObject({ kind: 'hug', height: 0 });
  });
  it('man står fast, mens man holder slå', () => {
    const t = T();
    const { a, b } = duel(t);
    run([a, b], t, 0.3, (f) => (f === a ? kb({ attackHeld: true, x: -1 }) : undefined));
    expect(a.body.x).toBeCloseTo(0, 1);
  });
  it('forsvar + tilbage eller ned er blok, og man står fast imens', () => {
    const t = T();
    const { a, b } = duel(t);
    run([a, b], t, 0.1, (f) => (f === a ? kb({ defend: true, x: -1 }) : undefined));
    expect(a.blocking).toBe(true);
    expect(a.body.x).toBeCloseTo(0, 2);
    run([a, b], t, 0.1, (f) => (f === a ? kb({ defend: true, y: -1 }) : undefined));
    expect(a.blocking).toBe(true);
  });
  it('lavt hug tages af forsvar + ned', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 1.2, (f, i) => (f === b ? kb({ defend: true, y: -1 }) : i === 48 ? ctrl({ attack: true, height: -1 }) : undefined));
    expect(types(ev)).toContain('block');
  });
  it('forsvar + op undviger et slag oppefra, og det rammer ikke', () => {
    const t = T();
    const { a, b } = duel(t);
    // A hugger oppefra; B undviger lige før hugget lander.
    const dodgeAt = Math.round((t.hugWindup - 0.1) * 120);
    const ev = run([a, b], t, 1, (f, i) => {
      if (f === a) return i === 0 ? ctrl({ attack: true, height: 1 }) : undefined;
      return i >= dodgeAt && i < dodgeAt + 10 ? kb({ defend: true, y: 1 }) : undefined;
    });
    expect(types(ev)).toContain('dodge');
    expect(types(ev)).toContain('evade');
    expect(types(ev)).not.toContain('hit');
    expect(b.hp).toBe(b.maxHp);
    expect(b.body.z).toBeLessThan(-0.5);
    expect(b.stamina).toBeLessThan(b.maxStamina);
  });
  it('holder man forsvar + op, undviger man kun én gang', () => {
    const t = T();
    const { a, b } = duel(t);
    const ev = run([a, b], t, 2, (f) => (f === a ? kb({ defend: true, y: 1 }) : undefined));
    expect(types(ev).filter((x) => x === 'dodge')).toHaveLength(1);
  });
  it('controllerens A undviger', () => {
    const t = T();
    const { a, b } = duel(t);
    const c = emptyControls();
    c.pressed.dodge = true;
    const ev = run([a, b], t, 0.05, (f, i) => (f === a && i === 0 ? c : undefined));
    expect(types(ev)).toContain('dodge');
    expect(a.state).toBe('dodge');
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
