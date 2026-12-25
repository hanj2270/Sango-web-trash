import { describe, expect, it } from 'vitest';
import { CARD_DEF_MAP, SIGNATURE_DEFS, CARD_DEFS } from '../src/game/cards';
import { CATALOG } from '../src/game/catalog';
import { buildBattleCards, functionalRecipe, troopCards, wuCardCount, zhiCardCount } from '../src/game/deck';
import {
  CITIES, CITIES_BY_ID, CITY_SEEDS, FACTIONS, INITIAL_CITY_OFFICERS, OFFICER_DEFS,
  OFFICER_IDS_BY_FACTION, OFFICER_ROWS, TERRAIN_RULES, WEATHER_RULES
} from './helpers';

describe('world data integrity', () => {
  it('has 8 unique factions, 24 symmetric connected cities and 64 uniquely assigned officers', () => {
    expect(FACTIONS).toHaveLength(8);
    expect(new Set(FACTIONS.map((f) => f.id)).size).toBe(8);
    expect(CITIES).toHaveLength(24);
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(24);
    expect(OFFICER_ROWS).toHaveLength(64);
    expect(Object.keys(OFFICER_DEFS)).toHaveLength(64);
    expect(new Set(OFFICER_ROWS.map((r) => r.officer.name)).size).toBe(64);
    for (const f of FACTIONS) {
      const owned = CITIES.filter((c) => c.factionId === f.id);
      expect(owned, f.id).toHaveLength(3);
      expect(OFFICER_IDS_BY_FACTION[f.id], f.id).toHaveLength(8);
      expect(OFFICER_DEFS[f.rulerId]).toBeTruthy();
      expect(CITIES_BY_ID[owned[0].id].factionId).toBe(f.id);
    }
    const allLinks = new Set<string>();
    for (const c of CITIES) {
      expect(CITY_SEEDS[c.id], `${c.id} seed`).toBeTruthy();
      expect(Object.values(CITY_SEEDS[c.id].troops).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(10000);
      expect(troopCards(CITY_SEEDS[c.id].troops).length).toBeLessThanOrEqual(20);
      expect(INITIAL_CITY_OFFICERS[c.id].length).toBeGreaterThanOrEqual(2);
      expect(INITIAL_CITY_OFFICERS[c.id].length).toBeLessThanOrEqual(3);
      expect(c.links.length).toBeGreaterThanOrEqual(2);
      for (const n of c.links) {
        expect(CITIES_BY_ID[n], `${c.id}->${n}`).toBeTruthy();
        expect(CITIES_BY_ID[n].links).toContain(c.id);
        allLinks.add(c.id);
      }
    }
    // Connectivity BFS
    const seen = new Set<string>(['tianshui']);
    const q = ['tianshui'];
    while (q.length) {
      for (const n of CITIES_BY_ID[q.shift()!].links) if (!seen.has(n)) { seen.add(n); q.push(n); }
    }
    expect(seen.size).toBe(24);
    for (const row of OFFICER_ROWS) {
      expect(INITIAL_CITY_OFFICERS[row.city]).toContain(row.officer.id);
      expect(CITY_SEEDS[row.city]).toBeTruthy();
      for (const v of Object.values(row.officer.stats)) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe('terrain and weather tables', () => {
  it('covers all arms and weathers with positive multipliers and explicit fire modifiers', () => {
    for (const t of Object.values(TERRAIN_RULES)) {
      for (const v of Object.values(t.arms)) expect(v).toBeGreaterThan(0);
      expect(t.fire).toBeGreaterThan(0);
    }
    for (const t of Object.values(WEATHER_RULES)) {
      for (const v of Object.values(t.arms)) expect(v).toBeGreaterThan(0);
      expect(t.fire).toBeGreaterThan(0);
    }
    expect(TERRAIN_RULES.plain.arms.cav).toBe(1.2);
    expect(TERRAIN_RULES.forest.fire).toBe(1.5);
    expect(TERRAIN_RULES.river.fire).toBe(0.5);
    expect(WEATHER_RULES.rain.fire).toBe(0.5);
    expect(WEATHER_RULES.wind.fire).toBe(1.5);
  });
});

describe('card catalog and signatures', () => {
  it('defines every signature exactly once and ties it to an officer', () => {
    expect(SIGNATURE_DEFS).toHaveLength(64);
    expect(new Set(SIGNATURE_DEFS.map((c) => c.id)).size).toBe(64);
    expect(new Set(SIGNATURE_DEFS.map((c) => c.name)).size).toBe(64);
    for (const row of OFFICER_ROWS) {
      const sig = CARD_DEF_MAP[row.officer.signatureId];
      expect(sig, row.officer.id).toBeTruthy();
      expect(sig.officerId).toBe(row.officer.id);
      expect(sig.name).toBeTruthy();
      expect(sig.desc.length).toBeGreaterThan(10);
      expect(sig.flavor).toBeTruthy();
      expect(sig.effects?.length).toBeGreaterThan(0);
    }
    expect(Object.keys(CATALOG).length).toBe(CARD_DEFS.length + 24);
    for (const f of FACTIONS) for (const arm of ['inf', 'arc', 'cav'] as const) {
      const d = CATALOG[`unit_${f.id}_${arm}`];
      expect(d.name).toBe(f.arms[arm]);
      expect(d.arm).toBe(arm);
    }
  });
});

describe('deck generation rules', () => {
  it('uses the frozen intelligence and martial tiers', () => {
    expect([100, 90, 89, 80, 79, 70, 69, 60, 59].map(zhiCardCount)).toEqual([10, 10, 7, 7, 6, 6, 5, 5, 3]);
    expect([100, 95, 94, 85, 84, 70, 69, 55, 54, 40, 39, 0].map(wuCardCount)).toEqual([10, 10, 8, 8, 6, 6, 4, 4, 2, 2, 1, 1]);
  });

  it('creates exact tier counts, two commander signatures and one per deputy', () => {
    const commander = OFFICER_DEFS.guan_yu;
    const r = functionalRecipe(commander, [OFFICER_DEFS.cao_cao, OFFICER_DEFS.zhou_yu]);
    expect(r.signatures.map((s) => [s.officerId, s.copies])).toEqual([['guan_yu', 2], ['cao_cao', 1], ['zhou_yu', 1]]);
    expect(r.signatures.reduce((n, s) => n + s.copies, 0)).toBe(4);
    expect(r.total).toBeLessThanOrEqual(20);
    expect(r.total).toBe(r.wu.length + r.zhi.length + 4);
  });

  it('never exceeds 20 functional cards for any general as commander', () => {
    for (const f of FACTIONS) {
      const ids = OFFICER_IDS_BY_FACTION[f.id];
      for (const id of ids) {
        const sub = ids.filter((x) => x !== id).slice(0, 2).map((x) => OFFICER_DEFS[x]);
        const r = functionalRecipe(OFFICER_DEFS[id], sub);
        expect(r.total, id).toBeLessThanOrEqual(20);
        expect(r.total, id).toBe(r.wu.length + r.zhi.length + r.signatures.reduce((n, s) => n + s.copies, 0));
        for (const cid of [...r.wu, ...r.zhi]) expect(CARD_DEF_MAP[cid], cid).toBeTruthy();
      }
    }
  });

  it('maps actual troops to standard 500 cards and understrength remainder cards exactly', () => {
    expect(troopCards({ inf: 0, arc: 0, cav: 0 })).toEqual([]);
    expect(troopCards({ inf: 500, arc: 0, cav: 0 })).toEqual([{ arm: 'inf', maxMen: 500 }]);
    expect(troopCards({ inf: 4300, arc: 0, cav: 0 })).toEqual([
      ...Array.from({ length: 8 }, () => ({ arm: 'inf', maxMen: 500 })), { arm: 'inf', maxMen: 300 }
    ]);
    const t = { inf: 4321, arc: 1379, cav: 2300 };
    const cs = troopCards(t);
    expect(cs.filter((c) => c.arm === 'inf').reduce((n, c) => n + c.maxMen, 0)).toBe(4321);
    expect(cs.filter((c) => c.arm === 'arc').reduce((n, c) => n + c.maxMen, 0)).toBe(1379);
    expect(cs.filter((c) => c.arm === 'cav').reduce((n, c) => n + c.maxMen, 0)).toBe(2300);
    expect(cs.length).toBeLessThanOrEqual(20);
  });

  it('builds a full legal 40-card-max deck with real troop totals and rejects over-20-card forces', () => {
    const troops = { inf: 3700, arc: 2300, cav: 3700 }; // 8+5+8=21 cards, total 9700 ≤10000 yet illegal
    expect(troopCards(troops)).toHaveLength(21);
    expect(() => buildBattleCards(0, 'a1', 'liu', 'guan_yu', ['zhang_fei', 'zhao_yun'], troops)).toThrow(/20/);
    const legal = { inf: 3500, arc: 2500, cav: 3500 }; // 7+5+7=19
    const cards = buildBattleCards(0, 'a1', 'liu', 'guan_yu', ['zhang_fei', 'zhao_yun'], legal);
    expect(cards.length).toBeLessThanOrEqual(40);
    expect(cards.filter((c) => c.arm).length).toBeLessThanOrEqual(20);
    expect(cards.filter((c) => !c.arm).length).toBeLessThanOrEqual(20);
    expect(cards.filter((c) => c.arm).reduce((n, c) => n + (c.maxMen ?? 0), 0)).toBe(9500);
    expect(new Set(cards.map((c) => c.iid)).size).toBe(cards.length);
    expect(cards.filter((c) => c.defId === 'sig_guan_yu')).toHaveLength(2);
    expect(cards.filter((c) => c.defId === 'sig_zhang_fei')).toHaveLength(1);
    expect(cards.filter((c) => c.defId === 'sig_zhao_yun')).toHaveLength(1);
  });
});
