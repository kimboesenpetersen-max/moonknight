// Eventyret: ridderne går frit rundt i Askeriget, én ad gangen. Hver tur har en rejsemåler,
// der tømmes, mens man går; tungt terræn (skov, sump, vand, bjerge) gør, at man kommer kortere.
// Steder går man ind i ved at gå hen til dem. Ude i landet kan man blive overfaldet.
// Ren logik uden grafik; kampene afvikles af kampsystemet og meldes tilbage med fightResult().
import { KNIGHTS, type KnightMods } from '../data/knights';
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
}

/** En modstander: en anden ridder eller et monster. */
export type Foe = { kind: 'hero'; slot: number } | { kind: 'monster'; name: string; mods: KnightMods; danger: number; reward: number; cave: boolean };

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
}

export type TurnPhase = 'walk' | 'fight';

export const MOON_NAMES = ['Nymåne', 'Tiltagende måne', 'Fuldmåne', 'Blodmåne'] as const;

const MONSTER_NAMES = ['Gravridderen', 'Askeridderen', 'Den Hule Ridder', 'Mosens Ridder', 'Den Faldne', 'Ligbrudens Ridder', 'Den Tavse'];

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

  constructor(slots: number[], baseHp: number, private rnd: () => number, seed = Math.floor(rnd() * 1e9), budget = 13) {
    this.map = generateMap(seed);
    this.budget = budget;
    this.left = budget;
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

  private startTurn(): void {
    this.phase = 'walk';
    this.left = this.budget;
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

    // Guld på jorden samles op.
    for (const p of this.piles) {
      if (p.gold > 0 && Math.hypot(p.x - h.x, p.y - h.y) < MEET_RADIUS) {
        h.gold += p.gold;
        this.say(`${h.name} samler ${p.gold} guld op fra jorden.`);
        p.gold = 0;
      }
    }
    this.piles = this.piles.filter((p) => p.gold > 0);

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
      if (this.rnd() < dist * this.ambushRate * region.danger) {
        this.say(`Et overfald i ${region.name}!`);
        return this.startFight(this.monster(region.danger, false), null);
      }
    }

    if (this.left <= 1e-6) {
      this.say(`${h.name} er udmattet efter dagens rejse og slår lejr.`);
      this.endTurn();
    }
  }

  /** Hvor hurtigt faren for overfald vokser pr. gået enhed (pr. farlighedsgrad). */
  ambushRate = 0.012;

  /** Slå lejr: tur slut. Har man næsten ikke rørt sig, hviler man og får lidt liv. */
  camp(): void {
    if (this.phase !== 'walk') return;
    const h = this.current;
    if (this.left > this.budget * 0.7) {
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
        this.say(`${h.name} går ned i ${p.name}. Noget rører sig i mørket.`);
        return this.startFight(this.monster(region.danger, true), p.id);
      }
      case 'town': {
        const cost = 10;
        if (h.hp >= h.maxHp) this.say(`${h.name} drikker sig fuld på kroen i ${p.name}. Butikkerne åbner snart (milepæl 4).`);
        else if (h.gold >= cost) {
          h.gold -= cost;
          h.hp = h.maxHp;
          this.say(`${h.name} betaler ${cost} guld for en seng i ${p.name} og er helet.`);
        } else {
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.25);
          this.say(`${h.name} har ingen penge. Munkene i ${p.name} syr de værste sår sammen.`);
        }
        break;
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
        this.say(this.bloodMoon
          ? 'Alteret gløder rødt under Blodmånen. Den Blege Vogter rører på sig (milepæl 5).'
          : 'Alteret er koldt. Det åbner kun under Blodmånen.');
        return;
      }
    }
    this.endTurn();
  }

  private monster(danger: number, cave: boolean): Foe {
    const k = [0.75, 1, 1.25][danger - 1];
    const name = MONSTER_NAMES[Math.floor(this.rnd() * MONSTER_NAMES.length)];
    const reward = cave ? 20 + danger * 22 + Math.floor(this.rnd() * 25) : 6 + danger * 8 + Math.floor(this.rnd() * 10);
    return { kind: 'monster', name, mods: { damage: 0.8 + 0.15 * danger, stamina: k, hp: k, speed: 0.95 + 0.04 * danger }, danger, reward, cave };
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
  fightResult(winner: number | null, hpLeft: number): void {
    const f = this.fight;
    if (!f || this.phase !== 'fight') return;
    const attacker = this.hero(f.hero);
    if (f.foe.kind === 'hero') {
      const defender = this.hero(f.foe.slot);
      const won = winner === attacker.slot ? attacker : winner === defender.slot ? defender : null;
      const lost = won === attacker ? defender : won === defender ? attacker : null;
      if (won && lost) {
        won.hp = Math.max(1, Math.min(won.maxHp, hpLeft));
        won.kills++;
        const loot = lost.gold;
        won.gold += loot;
        lost.gold = 0;
        this.kill(lost, f.x, f.y);
        this.say(`${won.name} dræbte ${lost.name}${loot ? ` og tog ${loot} guld` : ''}.`);
      } else {
        this.kill(attacker, f.x, f.y);
        this.kill(defender, f.x, f.y);
        this.say('Begge riddere faldt. Guldet ligger tilbage i mudderet.');
      }
    } else if (winner === attacker.slot) {
      attacker.hp = Math.max(1, Math.min(attacker.maxHp, hpLeft));
      attacker.gold += f.foe.reward;
      attacker.kills++;
      if (f.place !== null) this.place(f.place).looted = true;
      this.say(`${attacker.name} fældede ${f.foe.name} og fandt ${f.foe.reward} guld.`);
    } else {
      this.say(`${f.foe.name} dræbte ${attacker.name}.`);
      this.kill(attacker, f.x, f.y);
    }
    this.fight = null;
    this.endTurn();
  }

  /** Død: guldet bliver liggende, og ridderen vågner hjemme i borgen (hårdt, men man er med igen). */
  private kill(h: Hero, x: number, y: number): void {
    if (h.gold > 0) this.piles.push({ x, y, gold: h.gold });
    h.gold = 0;
    h.deaths++;
    h.hp = h.maxHp;
    Object.assign(h, this.homeSpot(h.slot));
    this.say(`${h.name} vågner i sin borg med en ny, rystet ridder.`);
  }

  endTurn(): void {
    this.turn++;
    if (this.turn >= this.heroes.length) {
      this.turn = 0;
      this.round++;
      this.say(this.bloodMoon ? `Runde ${this.round}: BLODMÅNE. Måne-alteret åbner.` : `Runde ${this.round}: ${MOON_NAMES[this.moon]}.`);
    }
    this.startTurn();
  }
}
