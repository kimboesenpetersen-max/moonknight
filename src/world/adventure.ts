// Eventyret: ridderne går frit rundt i Askeriget, én ad gangen. Hver tur har en rejsemåler,
// der tømmes, mens man går; tungt terræn (skov, sump, vand, bjerge) gør, at man kommer kortere.
// Steder går man ind i ved at gå hen til dem. Ude i landet kan man blive overfaldet.
// Ren logik uden grafik; kampene afvikles af kampsystemet og meldes tilbage med fightResult().
import { KNIGHTS } from '../data/knights';
import { ARMORS, MAX_KNIVES, MAX_POTIONS, PRICES, RELICS, RELIC_IDS, RUMORS, STATS, STAT_KEYS, SWORDS, gearMods, trainCost, type Gear, type RelicId, type StatKey } from '../data/items';
import { MONSTERS, REGION_MONSTER, type MonsterKind } from '../data/monsters';
import { T, TERRAIN_COST, castleOf, generateMap, regionAt, terrainAt, type Place, type WorldMap } from './mapgen';

export interface Hero {
  slot: number;
  name: string;
  x: number;
  y: number;
  /** 1 = vender mod højre, -1 = mod venstre (til tegningen). */
  dir: 1 | -1;
  hp: number;
  maxHp: number;
  gold: number;
  kills: number;
  deaths: number;
  /** Erfaring, der kan bruges hos træneren. */
  xp: number;
  /** Livet uden træning og skatte (maxHp regnes ud fra det). */
  baseHp: number;
  gear: Gear;
  potions: number;
  knives: number;
  /** Gudernes nåde: næste gang man dør, beholder man guldet. */
  blessed: boolean;
  /** Bærer Månehjertet. */
  heart: boolean;
}

/** En modstander: en anden ridder eller en flok uhyrer. */
export type MonsterFoe = { kind: 'monster'; monster: MonsterKind; name: string; count: number; danger: number; reward: number; cave: boolean; boss?: boolean };
export type Foe = { kind: 'hero'; slot: number } | MonsterFoe;

/** Hvad der lå i skattekisten. */
export interface Loot {
  gold: number;
  potions: number;
  knives: number;
  relic: RelicId | null;
  xp: number;
}

/** Én ting, man kan gøre i en by. */
export interface TownOption {
  id: string;
  group: string;
  label: string;
  price: string;
  enabled: boolean;
}

export interface PendingFight {
  hero: number;
  foe: Foe;
  /** Stedet (hule), hvis kampen er der. */
  place: number | null;
  x: number;
  y: number;
}

export interface GoldPile {
  x: number;
  y: number;
  gold: number;
  /** Månehjertet ligger her. */
  heart?: boolean;
}

/** walk = går; fight = i kamp; town = i en by; loot = åbner en skattekiste; won = eventyret er slut. */
export type TurnPhase = 'walk' | 'fight' | 'town' | 'loot' | 'won';

export const MOON_NAMES = ['Nymåne', 'Tiltagende måne', 'Fuldmåne', 'Blodmåne'] as const;


/** Hvor tæt man skal på et sted eller en anden ridder. */
export const PLACE_RADIUS = 1.4;
export const MEET_RADIUS = 1.3;

export class Adventure {
  readonly map: WorldMap;
  heroes: Hero[];
  turn = 0;
  round = 1;
  phase: TurnPhase = 'walk';
  /** Rejsemåler pr. tur og hvad der er tilbage af den. */
  readonly budget: number;
  left: number;
  fight: PendingFight | null = null;
  piles: GoldPile[] = [];
  log: string[] = [];
  /** Det sted, ridderen står i (så man ikke går ind igen, før man har forladt det). */
  inside: number | null = null;
  /** Hvor langt ridderen er gået i denne tur. */
  walked = 0;
  /** Byen, ridderen står i (fase 'town'). */
  town: number | null = null;
  /** Skattekisten, der lige er åbnet (fase 'loot'). */
  loot: Loot | null = null;
  /** Den seneste besked fra byen (rygte, køb ...). */
  townNote = '';
  /** Skatte, der endnu ikke er fundet. */
  relicsLeft: RelicId[];
  /** Månehjertet er taget fra alteret. */
  heartTaken = false;
  /** Den, der vandt eventyret. */
  winner: number | null = null;

  constructor(slots: number[], baseHp: number, private rnd: () => number, seed = Math.floor(rnd() * 1e9), budget = 13) {
    this.map = generateMap(seed);
    this.budget = budget;
    this.left = budget;
    this.relicsLeft = [...RELIC_IDS];
    this.heroes = [...slots].sort((a, b) => a - b).map((slot) => {
      const home = this.homeSpot(slot);
      return {
        slot,
        name: KNIGHTS[slot].name,
        ...home,
        hp: baseHp * KNIGHTS[slot].mods.hp,
        maxHp: baseHp * KNIGHTS[slot].mods.hp,
        gold: 10,
        kills: 0,
        deaths: 0,
        xp: 0,
        baseHp,
        gear: { sword: 0, armor: 0, stats: { styrke: 0, udholdenhed: 0, liv: 0, smidighed: 0 }, relics: [] },
        potions: 1,
        knives: 2,
        blessed: false,
        heart: false,
      };
    });
    this.say(`Eventyret begynder. ${this.current.name} drager først.`);
    this.startTurn();
  }

  /** Lige uden for borgporten, vendt ind mod riget. */
  private homeSpot(slot: number): { x: number; y: number; dir: 1 | -1 } {
    const c = castleOf(this.map, slot);
    const left = c.x < this.map.width / 2, top = c.y < this.map.height / 2;
    return { x: c.x + (left ? 2.2 : -2.2), y: c.y + (top ? 2.2 : -2.2), dir: left ? 1 : -1 };
  }

  get current(): Hero {
    return this.heroes[this.turn];
  }

  /** 0 = nymåne ... 3 = Blodmåne. Skifter for hver runde; hver 4. runde er det Blodmåne. */
  get moon(): number {
    return (this.round - 1) % 4;
  }

  get bloodMoon(): boolean {
    return this.moon === 3;
  }

  hero(slot: number): Hero {
    return this.heroes.find((h) => h.slot === slot)!;
  }

  place(id: number): Place {
    return this.map.places[id];
  }

  say(text: string): void {
    this.log.push(text);
    if (this.log.length > 40) this.log.shift();
  }

  /** Det sted, en position ligger i (inden for PLACE_RADIUS), hvis noget. */
  placeAt(x: number, y: number): Place | null {
    let best: Place | null = null, bd = PLACE_RADIUS;
    for (const p of this.map.places) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Rejsemåleren for en ridder (Vandrestøvlerne giver længere ture). */
  budgetOf(h: Hero): number {
    return this.budget * (h.gear.relics.includes('vandrestoevler') ? 1.25 : 1);
  }

  /** Ridderens kampegenskaber med træning og udstyr. */
  modsOf(h: Hero) {
    return gearMods(KNIGHTS[h.slot].mods, h.gear);
  }

  /** Regn maxHp om efter nyt udstyr; livet følger med i samme forhold. */
  private refit(h: Hero): void {
    const max = h.baseHp * this.modsOf(h).hp;
    h.hp = Math.min(max, h.hp + Math.max(0, max - h.maxHp));
    h.maxHp = max;
  }

  private startTurn(): void {
    if (this.phase === 'won') return;
    this.phase = 'walk';
    this.left = this.budgetOf(this.current);
    this.walked = 0;
    const h = this.current;
    this.inside = this.placeAt(h.x, h.y)?.id ?? null;
  }

  /**
   * Gå. (dx, dy) er retningen på skærmen (dy positiv = op/nordpå), længde op til 1.
   * speed er enheder pr. sekund på åbent land. Rejsemåleren tømmes i takt med tiden, man går,
   * men i tungt terræn kommer man kortere for den samme tid.
   */
  walk(dx: number, dy: number, dt: number, speed = 7): void {
    if (this.phase !== 'walk') return;
    const l = Math.hypot(dx, dy);
    if (l < 0.2 || this.left <= 0) return;
    const h = this.current;
    const k = Math.min(1, l);
    const cost = TERRAIN_COST[terrainAt(this.map, h.x, h.y)];
    const spend = Math.min(this.left, speed * dt * k);
    const dist = spend / cost;
    h.x = Math.max(0.5, Math.min(this.map.width - 0.5, h.x + (dx / l) * dist));
    h.y = Math.max(0.5, Math.min(this.map.height - 0.5, h.y - (dy / l) * dist));
    if (Math.abs(dx) > 0.2) h.dir = dx > 0 ? 1 : -1;
    this.left -= spend;
    this.walked += dist;

    // Guld (og måske Månehjertet) på jorden samles op.
    for (const p of this.piles) {
      if ((p.gold > 0 || p.heart) && Math.hypot(p.x - h.x, p.y - h.y) < MEET_RADIUS) {
        if (p.gold) this.say(`${h.name} samler ${p.gold} guld op fra jorden.`);
        h.gold += p.gold;
        p.gold = 0;
        if (p.heart) {
          p.heart = false;
          h.heart = true;
          this.say(`${h.name} løfter Månehjertet op af mudderet! Nu hjem til borgen.`);
        }
      }
    }
    this.piles = this.piles.filter((p) => p.gold > 0 || p.heart);

    // En anden ridder: kamp på liv og død.
    const other = this.heroes.find((o) => o !== h && Math.hypot(o.x - h.x, o.y - h.y) < MEET_RADIUS);
    if (other) {
      this.say(`${h.name} møder ${other.name}. Kun én går derfra.`);
      return this.startFight({ kind: 'hero', slot: other.slot }, null);
    }

    // Steder: gå ind, når man kommer inden for rækkevidde (og ikke allerede står i det).
    const here = this.placeAt(h.x, h.y);
    if (here && here.id !== this.inside) {
      this.inside = here.id;
      return this.enter(here);
    }
    if (!here) this.inside = null;

    // Overfald ude i landet (ikke på vejene). Farlige regioner er værre.
    if (!here && terrainAt(this.map, h.x, h.y) !== T.Road) {
      const region = regionAt(this.map, h.x, h.y);
      // Fare pr. gået enhed: ca. 17 % / 34 % / 50 % for en hel tur væk fra vejene.
      const cloak = h.gear.relics.includes('skyggekappe') ? 0.5 : 1;
      if (this.rnd() < dist * this.ambushRate * region.danger * cloak) {
        const foe = this.monster(region.id, region.danger, false);
        this.say(`Overfald i ${region.name}! ${MONSTERS[foe.monster].intro}`);
        return this.startFight(foe, null);
      }
    }

    if (this.left <= 1e-6) {
      this.say(`${h.name} er udmattet efter dagens rejse og slår lejr.`);
      this.endTurn();
    }
  }

  /** Hvor hurtigt faren for overfald vokser pr. gået enhed (pr. farlighedsgrad). */
  ambushRate = 0.012;

  /** Drik en helende eliksir (på kortet). */
  drinkPotion(): boolean {
    const h = this.current;
    if (this.phase !== 'walk' || h.potions <= 0 || h.hp >= h.maxHp) return false;
    h.potions--;
    h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.5);
    this.say(`${h.name} drikker en eliksir. Den smager af jern og jord, men sårene lukker sig.`);
    return true;
  }

  /** Slå lejr: tur slut. Har man næsten ikke rørt sig, hviler man og får lidt liv. */
  camp(): void {
    if (this.phase !== 'walk') return;
    const h = this.current;
    if (this.left > this.budgetOf(h) * 0.7) {
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.15);
      this.say(`${h.name} slår lejr og hviler.`);
    } else {
      this.say(`${h.name} slår lejr for natten.`);
    }
    this.endTurn();
  }

  /** Man er gået ind på et sted. De fleste steder koster resten af turen. */
  enter(p: Place): void {
    const h = this.current;
    const region = this.map.regions[p.region];
    switch (p.kind) {
      case 'cave': {
        if (p.looted) {
          this.say(`${p.name} er tom. Kun knogler og stank.`);
          return; // en tom hule koster ikke turen
        }
        const foe = this.monster(region.id, region.danger, true);
        this.say(`${h.name} går ned i ${p.name}. ${MONSTERS[foe.monster].intro}`);
        return this.startFight(foe, p.id);
      }
      case 'town': {
        this.say(`${h.name} rider ind i ${p.name}.`);
        this.town = p.id;
        this.townNote = `Velkommen til ${p.name}. Smeden hamrer, kroen larmer, og templet tier.`;
        this.phase = 'town';
        return;
      }
      case 'shrine': {
        const r = this.rnd();
        if (r < 0.4) {
          const g = 15 + Math.floor(this.rnd() * 26);
          h.gold += g;
          this.say(`${p.name}: ${h.name} finder ${g} guld i offerskålen.`);
        } else if (r < 0.7) {
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.4);
          this.say(`${p.name}: en kold ro lægger sig over ${h.name}. Sårene lukker sig.`);
        } else {
          h.hp = Math.max(1, h.hp - h.maxHp * 0.2);
          this.say(`${p.name}: noget hvisker ${h.name}s navn. Blodet løber fra næsen.`);
        }
        break;
      }
      case 'castle': {
        if (p.owner === h.slot && h.heart) {
          h.heart = false;
          this.winner = h.slot;
          this.phase = 'won';
          this.say(`${h.name} bærer Månehjertet ind i sin borg. Klokkerne ringer over hele riget. ${h.name} er konge!`);
          return;
        }
        if (p.owner === h.slot) {
          h.hp = h.maxHp;
          this.say(`${h.name} er hjemme i sin borg og hviler. Fuldt helet.`);
        } else {
          this.say(`${h.name} står ved ${KNIGHTS[p.owner!].name}s port. Ingen lukker op.`);
          return;
        }
        break;
      }
      case 'altar': {
        if (this.heartTaken) {
          this.say('Alteret er tomt. Månehjertet er allerede taget. Find den, der bærer det.');
          return;
        }
        if (!this.bloodMoon) {
          this.say(`Alteret er koldt. Det åbner kun under Blodmånen (om ${4 - this.moon - 1 || 'en'} runde${4 - this.moon - 1 > 1 ? 'r' : ''}).`);
          return;
        }
        this.say(`${h.name} træder op på alteret under Blodmånen. ${MONSTERS.vogter.intro}`);
        return this.startFight({ kind: 'monster', monster: 'vogter', name: MONSTERS.vogter.name, count: 1, danger: 3, reward: 150, cave: false, boss: true }, p.id);
      }
    }
    this.endTurn();
  }

  /** En flok af regionens uhyrer. Huler har lidt større flokke end overfald. */
  private monster(region: string, danger: number, cave: boolean): MonsterFoe {
    const kinds = REGION_MONSTER[region] ?? ['faldne'];
    const kind = kinds[Math.floor(this.rnd() * kinds.length)];
    const m = MONSTERS[kind];
    let count = m.pack[0] + Math.floor(this.rnd() * (m.pack[1] - m.pack[0] + 1));
    if (!cave && count > 1) count--;
    if (cave && danger === 3 && count < m.pack[1] + 1 && this.rnd() < 0.4) count++;
    const reward = cave ? 0 : 4 + danger * 6 + Math.floor(this.rnd() * 10);
    return { kind: 'monster', monster: kind, name: count > 1 ? `${count} ${m.plural}` : m.name, count, danger, reward, cave };
  }

  private startFight(foe: Foe, place: number | null): void {
    const h = this.current;
    this.fight = { hero: h.slot, foe, place, x: h.x, y: h.y };
    this.phase = 'fight';
  }

  /**
   * Kampen er slut. winner: pladsen på den ridder, der vandt, eller null hvis monstret vandt
   * (eller begge døde). hpLeft: vinderens liv efter kampen.
   */
  fightResult(winner: number | null, hpLeft: number, knivesLeft?: Record<number, number>): void {
    const f = this.fight;
    if (!f || this.phase !== 'fight') return;
    const attacker = this.hero(f.hero);
    if (knivesLeft) for (const h of this.heroes) if (knivesLeft[h.slot] !== undefined) h.knives = Math.max(0, knivesLeft[h.slot]);
    if (f.foe.kind === 'hero') {
      const defender = this.hero(f.foe.slot);
      const won = winner === attacker.slot ? attacker : winner === defender.slot ? defender : null;
      const lost = won === attacker ? defender : won === defender ? attacker : null;
      if (won && lost) {
        won.hp = Math.max(1, Math.min(won.maxHp, hpLeft));
        won.kills++;
        won.xp += 50;
        const loot = lost.gold;
        won.gold += loot;
        lost.gold = 0;
        if (lost.heart) {
          lost.heart = false;
          won.heart = true;
          this.say(`${won.name} river Månehjertet fra ${lost.name}s døde hånd!`);
        }
        lost.blessed = false; // nåden hjælper ikke mod en anden ridder: han tager guldet alligevel
        this.kill(lost, f.x, f.y);
        this.say(`${won.name} dræbte ${lost.name}${loot ? ` og tog ${loot} guld` : ''}. +50 erfaring.`);
        if (won.gear.relics.includes('blodring')) won.hp = Math.min(won.maxHp, won.hp + won.maxHp * 0.15);
      } else {
        this.kill(attacker, f.x, f.y);
        this.kill(defender, f.x, f.y);
        this.say('Begge riddere faldt. Guldet ligger tilbage i mudderet.');
      }
    } else if (winner === attacker.slot) {
      const foe = f.foe;
      attacker.hp = Math.max(1, Math.min(attacker.maxHp, hpLeft));
      if (attacker.gear.relics.includes('blodring')) attacker.hp = Math.min(attacker.maxHp, attacker.hp + attacker.maxHp * 0.15);
      const xp = Math.round(MONSTERS[foe.monster].xp * foe.count * (0.8 + 0.2 * foe.danger));
      attacker.xp += xp;
      attacker.kills += foe.count;
      if (foe.boss) {
        this.heartTaken = true;
        attacker.heart = true;
        attacker.gold += foe.reward;
        this.say(`${attacker.name} fælder Den Blege Vogter og tager Månehjertet! +${xp} erfaring. Bær det hjem til borgen!`);
      } else if (foe.cave && f.place !== null) {
        this.place(f.place).looted = true;
        this.openChest(attacker, foe.danger, xp);
        this.fight = null;
        return;
      } else {
        attacker.gold += foe.reward;
        this.say(`${attacker.name} fældede ${foe.name}. ${foe.reward} guld og ${xp} erfaring.`);
      }
    } else {
      this.say(`${f.foe.name} dræbte ${attacker.name}.`);
      this.kill(attacker, f.x, f.y);
    }
    this.fight = null;
    this.endTurn();
  }

  /** Skattekisten efter en tømt hule. Farlige huler gemmer mere. */
  private openChest(h: Hero, danger: number, xp: number): void {
    const loot: Loot = { gold: 20 + danger * 25 + Math.floor(this.rnd() * (15 + danger * 15)), potions: 0, knives: 0, relic: null, xp };
    if (this.rnd() < 0.5) loot.potions = 1;
    if (this.rnd() < 0.45) loot.knives = 1 + Math.floor(this.rnd() * 2);
    if (this.relicsLeft.length && this.rnd() < 0.2 + 0.12 * danger) {
      loot.relic = this.relicsLeft.splice(Math.floor(this.rnd() * this.relicsLeft.length), 1)[0];
    }
    h.gold += loot.gold;
    h.potions = Math.min(MAX_POTIONS, h.potions + loot.potions);
    h.knives = Math.min(MAX_KNIVES, h.knives + loot.knives);
    if (loot.relic) {
      h.gear.relics.push(loot.relic);
      this.refit(h);
    }
    this.loot = loot;
    this.phase = 'loot';
    const parts = [`${loot.gold} guld`];
    if (loot.potions) parts.push('en eliksir');
    if (loot.knives) parts.push(loot.knives > 1 ? `${loot.knives} knive` : 'en kniv');
    if (loot.relic) parts.push(RELICS[loot.relic].name);
    this.say(`${h.name} bryder kisten op: ${parts.join(', ')}. +${xp} erfaring.`);
  }

  /** Luk skattekisten og afslut turen. */
  closeLoot(): void {
    if (this.phase !== 'loot') return;
    this.loot = null;
    this.endTurn();
  }

  // ---------- Byen ----------

  townOptions(): TownOption[] {
    const h = this.current;
    const o: TownOption[] = [];
    const sw = SWORDS[h.gear.sword + 1], ar = ARMORS[h.gear.armor + 1];
    o.push({ id: 'bed', group: 'Kroen', label: 'Seng for natten (fuldt helet)', price: `${PRICES.bed} guld`, enabled: h.gold >= PRICES.bed && h.hp < h.maxHp });
    o.push({ id: 'ale', group: 'Kroen', label: 'Øl og rygter', price: `${PRICES.ale} guld`, enabled: h.gold >= PRICES.ale });
    o.push({ id: 'sword', group: 'Smeden', label: sw ? sw.name : 'Bedre sværd findes ikke', price: sw ? `${sw.price} guld` : '', enabled: !!sw && h.gold >= sw.price });
    o.push({ id: 'armor', group: 'Smeden', label: ar ? ar.name : 'Bedre rustning findes ikke', price: ar ? `${ar.price} guld` : '', enabled: !!ar && h.gold >= ar.price });
    o.push({ id: 'potion', group: 'Kræmmeren', label: `Helende eliksir (${h.potions}/${MAX_POTIONS})`, price: `${PRICES.potion} guld`, enabled: h.gold >= PRICES.potion && h.potions < MAX_POTIONS });
    o.push({ id: 'knife', group: 'Kræmmeren', label: `Kastekniv (${h.knives}/${MAX_KNIVES})`, price: `${PRICES.knife} guld`, enabled: h.gold >= PRICES.knife && h.knives < MAX_KNIVES });
    for (const k of STAT_KEYS) {
      const lvl = h.gear.stats[k];
      o.push({ id: `train:${k}`, group: 'Våbenmesteren', label: `${STATS[k].name} ${lvl} → ${lvl + 1} (${STATS[k].what})`, price: `${trainCost(lvl)} erf.`, enabled: h.xp >= trainCost(lvl) });
    }
    o.push({ id: 'bless', group: 'Templet', label: h.blessed ? 'Du bærer allerede gudernes nåde' : 'Gudernes nåde (behold guldet, hvis et uhyre dræber dig)', price: `${PRICES.blessing} guld`, enabled: !h.blessed && h.gold >= PRICES.blessing });
    o.push({ id: 'leave', group: '', label: 'Forlad byen (turen slutter)', price: '', enabled: true });
    return o;
  }

  /** Gør noget i byen. Returnerer false, hvis det ikke kunne lade sig gøre. */
  townAction(id: string): boolean {
    if (this.phase !== 'town') return false;
    const opt = this.townOptions().find((o) => o.id === id);
    if (!opt || !opt.enabled) return false;
    const h = this.current;
    const town = this.place(this.town!).name;
    switch (id) {
      case 'bed':
        h.gold -= PRICES.bed;
        h.hp = h.maxHp;
        this.townNote = 'Halmen stinker, men du sover som en sten. Sårene er lukket.';
        break;
      case 'ale':
        h.gold -= PRICES.ale;
        this.townNote = `En gammel mand læner sig ind: »${RUMORS[Math.floor(this.rnd() * RUMORS.length)]}«`;
        break;
      case 'sword': {
        const sw = SWORDS[h.gear.sword + 1];
        h.gold -= sw.price;
        h.gear.sword++;
        this.townNote = `Smeden lægger ${sw.name} i dine hænder. Den er tung og sulten.`;
        this.say(`${h.name} køber ${sw.name} i ${town}.`);
        break;
      }
      case 'armor': {
        const ar = ARMORS[h.gear.armor + 1];
        h.gold -= ar.price;
        h.gear.armor++;
        this.refit(h);
        this.townNote = `Smeden spænder ${ar.name} fast. Du føler dig som en dør.`;
        this.say(`${h.name} køber ${ar.name} i ${town}.`);
        break;
      }
      case 'potion':
        h.gold -= PRICES.potion;
        h.potions++;
        this.townNote = 'Kræmmeren rækker dig en grumset flaske. »Drik den, før du dør, ikke efter.«';
        break;
      case 'knife':
        h.gold -= PRICES.knife;
        h.knives++;
        this.townNote = 'En kastekniv, afbalanceret og grim. Gem den til det rigtige øjeblik.';
        break;
      case 'bless':
        h.gold -= PRICES.blessing;
        h.blessed = true;
        this.townNote = 'Præsten salver din pande med aske. Guderne har set dig. Måske.';
        break;
      case 'leave':
        this.say(`${h.name} forlader ${town}.`);
        this.town = null;
        this.townNote = '';
        this.endTurn();
        return true;
      default: {
        if (id.startsWith('train:')) {
          const k = id.slice(6) as StatKey;
          h.xp -= trainCost(h.gear.stats[k]);
          h.gear.stats[k]++;
          this.refit(h);
          this.townNote = `Våbenmesteren banker dig gul og blå i gården. ${STATS[k].name} er nu ${h.gear.stats[k]}.`;
          this.say(`${h.name} træner ${STATS[k].name.toLowerCase()} i ${town}.`);
        }
      }
    }
    return true;
  }

  /** Død: guldet bliver liggende, og ridderen vågner hjemme i borgen (hårdt, men man er med igen). */
  private kill(h: Hero, x: number, y: number): void {
    if (h.heart) {
      h.heart = false;
      this.piles.push({ x, y, gold: 0, heart: true });
      this.say(`Månehjertet ruller ud af ${h.name}s hånd og bliver liggende i mudderet.`);
    }
    if (h.blessed) {
      h.blessed = false;
      this.say(`Gudernes nåde: ${h.name} beholder sit guld.`);
    } else {
      if (h.gold > 0) this.piles.push({ x, y, gold: h.gold });
      h.gold = 0;
    }
    h.deaths++;
    h.hp = h.maxHp;
    Object.assign(h, this.homeSpot(h.slot));
    this.say(`${h.name} vågner i sin borg med en ny, rystet ridder.`);
  }

  endTurn(): void {
    if (this.phase === 'won') return;
    this.town = null;
    this.loot = null;
    this.turn++;
    if (this.turn >= this.heroes.length) {
      this.turn = 0;
      this.round++;
      this.say(this.bloodMoon ? `Runde ${this.round}: BLODMÅNE. Måne-alteret åbner.` : `Runde ${this.round}: ${MOON_NAMES[this.moon]}.`);
    }
    this.startTurn();
  }
}
