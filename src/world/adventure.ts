// Eventyret på kortet: ture, terning, felter, guld, død og månefaser.
// Ren logik uden grafik; kampene afvikles af kampsystemet og meldes tilbage med fightResult().
import { KNIGHTS, type KnightMods } from '../data/knights';
import { castleOf, generateMap, reachable, type MapNode, type WorldMap } from './mapgen';

export interface Hero {
  slot: number;
  name: string;
  node: number;
  hp: number;
  maxHp: number;
  gold: number;
  kills: number;
  deaths: number;
}

/** En modstander på kortet: en anden ridder eller et monster. */
export type Foe = { kind: 'hero'; slot: number } | { kind: 'monster'; name: string; mods: KnightMods; danger: number; reward: number; cave: boolean };

export interface PendingFight {
  hero: number;
  foe: Foe;
  node: number;
}

export type TurnPhase = 'choose' | 'moving' | 'fight';

export const MOON_NAMES = ['Nymåne', 'Tiltagende måne', 'Fuldmåne', 'Blodmåne'] as const;

const MONSTER_NAMES = ['Gravridderen', 'Askeridderen', 'Den Hule Ridder', 'Mosens Ridder', 'Den Faldne', 'Ligbrudens Ridder', 'Den Tavse'];

export class Adventure {
  readonly map: WorldMap;
  heroes: Hero[];
  turn = 0;
  round = 1;
  phase: TurnPhase = 'choose';
  /** Bevægelsespoint pr. tur (ingen terning: fast rækkevidde, terrænet koster). */
  points: number;
  options = new Map<number, number[]>();
  selected = -1;
  path: number[] = [];
  fight: PendingFight | null = null;
  log: string[] = [];

  constructor(slots: number[], baseHp: number, private rnd: () => number, seed = Math.floor(rnd() * 1e9), points = 6) {
    this.points = points;
    this.map = generateMap(seed);
    this.heroes = [...slots].sort((a, b) => a - b).map((slot) => ({
      slot,
      name: KNIGHTS[slot].name,
      node: castleOf(this.map, slot).id,
      hp: baseHp * KNIGHTS[slot].mods.hp,
      maxHp: baseHp * KNIGHTS[slot].mods.hp,
      gold: 10,
      kills: 0,
      deaths: 0,
    }));
    this.say(`Eventyret begynder. ${this.current.name} drager først.`);
    this.startTurn();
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

  node(id: number): MapNode {
    return this.map.nodes[id];
  }

  heroAt(node: number, except?: number): Hero | undefined {
    return this.heroes.find((h) => h.node === node && h.slot !== except);
  }

  say(text: string): void {
    this.log.push(text);
    if (this.log.length > 40) this.log.shift();
  }

  /** Ny tur: find de felter, ridderen kan nå. Man kan også blive stående og hvile. */
  startTurn(): void {
    this.phase = 'choose';
    this.options = reachable(this.map, this.current.node, this.points);
    this.options.set(this.current.node, [this.current.node]);
    // Start markeringen på stedet, han står (hvil); retningen flytter den.
    this.selected = this.current.node;
    this.path = [];
  }

  /**
   * Flyt markeringen til det mulige felt, der ligger mest i retningen (dx, dy) fra det markerede.
   * dy positiv = op på skærmen.
   */
  steer(dx: number, dy: number): void {
    if (this.phase !== 'choose' || !this.options.size) return;
    const from = this.node(this.selected >= 0 ? this.selected : this.current.node);
    const l = Math.hypot(dx, dy);
    if (l < 0.3) return;
    const ux = dx / l, uy = -dy / l; // kortets y vokser nedad
    let best = -1, bestScore = -Infinity;
    for (const id of this.options.keys()) {
      if (id === this.selected) continue;
      const n = this.node(id);
      const vx = n.x - from.x, vy = n.y - from.y, d = Math.hypot(vx, vy) || 1;
      const cos = (vx * ux + vy * uy) / d;
      if (cos < 0.35) continue;
      const score = cos * 2 - d / 40;
      if (score > bestScore) { bestScore = score; best = id; }
    }
    if (best >= 0) this.selected = best;
  }

  /** Bekræft det markerede felt; ridderen går derhen ad den korteste vej. */
  confirm(): number[] {
    if (this.phase !== 'choose' || !this.options.has(this.selected)) return [];
    this.path = this.options.get(this.selected)!;
    this.phase = 'moving';
    return this.path;
  }

  /** Bliv stående og hvil: lidt liv tilbage. */
  rest(): void {
    const h = this.current;
    h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.15);
    this.say(`${h.name} slår lejr og hviler.`);
    this.endTurn();
  }

  /** Ridderen er nået frem. Afgør, hvad der sker på feltet. */
  arrive(): void {
    if (this.phase !== 'moving') return;
    const h = this.current;
    const dest = this.path[this.path.length - 1];
    if (this.path.length === 1 && dest === h.node) return this.rest();
    h.node = dest;
    const n = this.node(dest);
    const region = this.map.regions[n.region];

    // Guld på jorden samles op.
    if (n.gold > 0) {
      h.gold += n.gold;
      this.say(`${h.name} samler ${n.gold} guld op fra jorden.`);
      n.gold = 0;
    }

    // En anden ridder på feltet: kamp på liv og død.
    const other = this.heroAt(dest, h.slot);
    if (other) {
      this.say(`${h.name} møder ${other.name} ved ${n.name}. Kun én går derfra.`);
      return this.startFight({ kind: 'hero', slot: other.slot }, dest);
    }

    switch (n.kind) {
      case 'cave': {
        if (n.looted) {
          this.say(`${n.name} er tom. Kun knogler og stank.`);
          break;
        }
        this.say(`${h.name} går ned i ${n.name}. Noget rører sig i mørket.`);
        return this.startFight(this.monster(region.danger, true), dest);
      }
      case 'wild': {
        if (this.rnd() < 0.18 + region.danger * 0.1) {
          this.say(`Et baghold i ${region.name}!`);
          return this.startFight(this.monster(region.danger, false), dest);
        }
        this.say(`${h.name} drager gennem ${region.name}. Intet andet end vind og krager.`);
        break;
      }
      case 'town': {
        const cost = 10;
        if (h.hp >= h.maxHp) this.say(`${h.name} drikker sig fuld på kroen i ${n.name}. Butikkerne åbner snart (milepæl 4).`);
        else if (h.gold >= cost) {
          h.gold -= cost;
          h.hp = h.maxHp;
          this.say(`${h.name} betaler ${cost} guld for en seng i ${n.name} og er helet.`);
        } else {
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.25);
          this.say(`${h.name} har ingen penge. Munkene i ${n.name} syr de værste sår sammen.`);
        }
        break;
      }
      case 'shrine': {
        const r = this.rnd();
        if (r < 0.4) {
          const g = 15 + Math.floor(this.rnd() * 26);
          h.gold += g;
          this.say(`${n.name}: ${h.name} finder ${g} guld i offerskålen.`);
        } else if (r < 0.7) {
          h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.4);
          this.say(`${n.name}: en kold ro lægger sig over ${h.name}. Sårene lukker sig.`);
        } else {
          h.hp = Math.max(1, h.hp - h.maxHp * 0.2);
          this.say(`${n.name}: noget hvisker ${h.name}s navn. Blodet løber fra næsen.`);
        }
        break;
      }
      case 'castle': {
        if (n.owner === h.slot) {
          h.hp = h.maxHp;
          this.say(`${h.name} er hjemme i sin borg og hviler. Fuldt helet.`);
        } else {
          this.say(`${h.name} står ved ${KNIGHTS[n.owner!].name}s port. Ingen lukker op.`);
        }
        break;
      }
      case 'altar': {
        this.say(this.bloodMoon
          ? 'Alteret gløder rødt under Blodmånen. Den Blege Vogter rører på sig (milepæl 5).'
          : 'Alteret er koldt. Det åbner kun under Blodmånen.');
        break;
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

  private startFight(foe: Foe, node: number): void {
    this.fight = { hero: this.current.slot, foe, node };
    this.phase = 'fight';
  }

  hero(slot: number): Hero {
    return this.heroes.find((h) => h.slot === slot)!;
  }

  /**
   * Kampen er slut. winner: pladsen på den ridder, der vandt, eller null hvis monstret vandt
   * (eller begge døde). hpLeft: vinderens liv efter kampen.
   */
  fightResult(winner: number | null, hpLeft: number): void {
    const f = this.fight;
    if (!f || this.phase !== 'fight') return;
    const n = this.node(f.node);
    const attacker = this.hero(f.hero);
    if (f.foe.kind === 'hero') {
      const defender = this.hero(f.foe.slot);
      const won = winner === attacker.slot ? attacker : winner === defender.slot ? defender : null;
      const lost = won === attacker ? defender : won === defender ? attacker : null;
      if (won && lost) {
        won.hp = Math.max(1, Math.min(won.maxHp, hpLeft));
        won.kills++;
        const loot = lost.gold;
        this.kill(lost, n);
        won.gold += n.gold;
        n.gold = 0;
        this.say(`${won.name} dræbte ${lost.name}${loot ? ` og tog ${loot} guld` : ''}.`);
      } else {
        this.kill(attacker, n);
        this.kill(defender, n);
        this.say('Begge riddere faldt. Guldet ligger tilbage i mudderet.');
      }
    } else if (winner === attacker.slot) {
      attacker.hp = Math.max(1, Math.min(attacker.maxHp, hpLeft));
      attacker.gold += f.foe.reward;
      attacker.kills++;
      if (f.foe.cave) n.looted = true;
      this.say(`${attacker.name} fældede ${f.foe.name} og fandt ${f.foe.reward} guld.`);
    } else {
      this.say(`${f.foe.name} dræbte ${attacker.name}.`);
      this.kill(attacker, n);
    }
    this.fight = null;
    this.endTurn();
  }

  /** Død: guldet bliver liggende, og ridderen vågner hjemme i borgen (hårdt, men man er med igen). */
  private kill(h: Hero, at: MapNode): void {
    at.gold += h.gold;
    h.gold = 0;
    h.deaths++;
    h.hp = h.maxHp;
    h.node = castleOf(this.map, h.slot).id;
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
