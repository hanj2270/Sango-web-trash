import { describe, expect, it } from 'vitest';
import { nextRandom } from '../src/game/rng';
import {
  activeOfficers, applyCampaignAction, applyPlayerBattleAction, attackFoodCost, captureProbability, commandScore, createCampaign,
  developmentGain, evaluateOutcome, finalizeSiege, forecastMonth, ownedCities, maxEdictsFor, prisonersHeldBy,
  prisonerRecruitChance, runAiPhase, troopsTotal
} from '../src/game/strategy';
import { FACTIONS, FACTIONS_BY_ID, OFFICER_DEFS, FACTIONS as FACTION_DEFS } from '../src/game/world';
import type { CampaignAction, CampaignState, Troops } from '../src/game/types';
import { RECRUIT_COST, PRISONER_RECRUIT_COST, OFFICER_SALARY, START_FOOD, START_GOLD } from '../src/game/strategy';

function fresh(seed = 123456789, player = 'cao') {
  return createCampaign(seed, player, '2026-12-24T00:00:00.000Z');
}

function firstRoll(seed: number): number {
  return nextRandom({ rngState: seed >>> 0 });
}

function seedWhere(predicate: (roll: number) => boolean): number {
  for (let s = 1; s < 100000; s++) if (predicate(firstRoll(s))) return s;
  throw new Error('no seed found');
}

function attackXiaopeiFromPuyang(state: CampaignState, troops: Troops = { inf: 1000, arc: 500, cav: 500 }) {
  applyCampaignAction(state, {
    type: 'ATTACK', fromCityId: 'puyang', toCityId: 'xiaopei', mainOfficerId: 'xiahou_yuan', deputyIds: [], troops
  });
}

function forcedBattle(state: CampaignState): NonNullable<CampaignState['siege']> {
  expect(state.siege).toBeTruthy();
  return state.siege!;
}

describe('campaign initialization', () => {
  it('creates deterministic historical setup for every playable faction', () => {
    for (const f of FACTIONS) {
      const s = fresh(99, f.id);
      expect(s.rulesVersion).toBe('1.0.0');
      expect(s.year).toBe(190); expect(s.month).toBe(1); expect(s.weather).toBe('clear');
      expect(s.roundPhase).toBe('player'); expect(s.outcome).toBe('playing');
      expect(s.playerFactionId).toBe(f.id);
      expect(Object.keys(s.cities)).toHaveLength(24);
      expect(Object.keys(s.officers)).toHaveLength(64);
      expect(ownedCities(s, f.id)).toHaveLength(3);
      expect(activeOfficers(s, f.id)).toHaveLength(8);
      expect(s.factions[f.id]).toMatchObject({ alive: true, gold: START_GOLD, food: START_FOOD, edicts: 4, reserve: { inf: 0, arc: 0, cav: 0 } });
      expect(s.factions[f.id].edicts).toBe(maxEdictsFor(3));
      expect(s.siege).toBeNull(); expect(s.lastReport).toBeNull();
      expect(s.rngState).toBe(99);
    }
    expect(maxEdictsFor(1)).toBe(3); expect(maxEdictsFor(3)).toBe(4); expect(maxEdictsFor(6)).toBe(6); expect(maxEdictsFor(30)).toBe(8);
  });
});

describe('domestic orders', () => {
  it('劝农 spends gold and one edict, uses the stationed officer politics, and raises agriculture', () => {
    const s = fresh();
    const before = { gold: s.factions.cao.gold, agri: s.cities.xuchang.agri };
    const gain = developmentGain('agri', 'cao_cao');
    expect(gain).toBe(4 + Math.floor(94 / 16));
    applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' });
    expect(s.cities.xuchang.agri).toBe(before.agri + gain);
    expect(s.factions.cao.gold).toBe(before.gold - 80);
    expect(s.factions.cao.edicts).toBe(3);
    expect(s.logs.at(-1)!.text).toContain('农业+9');
  });

  it('rejects wrong city, wrong officer, insufficient resources, no edicts and capped stat without mutation', () => {
    const s = fresh();
    const snap = JSON.stringify(s);
    const bad: CampaignAction[] = [
      { type: 'DEVELOP', cityId: 'xiapi', stat: 'agri', officerId: 'cao_cao' },
      { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'dian_wei' }, // dian_wei at xuchang actually: no error? remove below
    ];
    expect(() => applyCampaignAction(s, bad[0])).toThrow(/本国|驻城|执行/);
    expect(JSON.stringify(s)).toBe(snap);
    expect(() => applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'commerce', officerId: 'xiahou_yuan' })).toThrow(/不在该城/);
    expect(JSON.stringify(s)).toBe(snap);
    s.factions.cao.gold = 79;
    const snapGold = JSON.stringify(s);
    expect(() => applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' })).toThrow(/黄金不足/);
    expect(JSON.stringify(s)).toBe(snapGold);
    s.factions.cao.gold = 800; s.factions.cao.edicts = 0;
    const noEd = JSON.stringify(s);
    expect(() => applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' })).toThrow(/政令/);
    expect(JSON.stringify(s)).toBe(noEd);
    s.factions.cao.edicts = 4; s.cities.xuchang.training = 100;
    expect(() => applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'training', officerId: 'dian_wei' })).toThrow(/上限/);
  });

  it('applies correct primary attributes and costs for commerce, defense, order and training', () => {
    const s = fresh();
    const gainZ = developmentGain('commerce', 'guo_jia');
    expect(gainZ).toBe(4 + Math.floor(98 / 16));
    applyCampaignAction(s, { type: 'DEVELOP', cityId: 'chenliu', stat: 'commerce', officerId: 'guo_jia' });
    expect(s.cities.chenliu.commerce).toBe(62 + gainZ);
    expect(s.factions.cao.gold).toBe(800 - 90);
    const gainD = developmentGain('defense', 'xiahou_yuan'); expect(gainD).toBe(4 + Math.floor(89 / 16));
    applyCampaignAction(s, { type: 'DEVELOP', cityId: 'puyang', stat: 'defense', officerId: 'xiahou_yuan' });
    expect(s.cities.puyang.defense).toBe(45 + gainD);
    expect(s.factions.cao.gold).toBe(800 - 90 - 100);
    const gainO = developmentGain('order', 'xiahou_yuan');
    applyCampaignAction(s, { type: 'DEVELOP', cityId: 'puyang', stat: 'order', officerId: 'xiahou_yuan' });
    expect(s.cities.puyang.order).toBe(70 + gainO);
    expect(s.factions.cao.edicts).toBe(1);
    const foodBefore = s.factions.cao.food;
    applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'training', officerId: 'cao_cao' });
    expect(s.cities.xuchang.training).toBe(Math.min(100, 65 + developmentGain('training', 'cao_cao')));
    expect(s.factions.cao.food).toBe(foodBefore - 60);
  });

  it('征兵 adds exactly 500 real troops, charges by arm, deducts population, dilutes training, and respects caps', () => {
    const s = fresh();
    const c = s.cities.xuchang;
    const oldTotal = troopsTotal(c.troops);
    applyCampaignAction(s, { type: 'RECRUIT', cityId: 'xuchang', arm: 'inf' });
    expect(c.troops.inf).toBe(2700); expect(troopsTotal(c.troops)).toBe(oldTotal + 500);
    expect(c.population).toBe(65000 - 500);
    expect(c.training).toBe(Math.round((oldTotal * 65 + 500 * 40) / (oldTotal + 500)));
    expect(s.factions.cao.gold).toBe(800 - RECRUIT_COST.inf);
    expect(s.factions.cao.edicts).toBe(3);
    const errorBefore = JSON.stringify(s);
    c.troops = { inf: 9500, arc: 0, cav: 0 }; // +500 reaches cap, still legal; instead exceed:
    c.troops = { inf: 9800, arc: 0, cav: 0 };
    const snap1 = JSON.stringify(s);
    expect(() => applyCampaignAction(s, { type: 'RECRUIT', cityId: 'xuchang', arm: 'inf' })).toThrow(/上限|20/);
    expect(JSON.stringify(s)).toBe(snap1);
    c.troops = { inf: 0, arc: 0, cav: 0 }; c.population = 499;
    expect(() => applyCampaignAction(s, { type: 'RECRUIT', cityId: 'xuchang', arm: 'arc' })).toThrow(/人口/);
    c.population = 5000; s.factions.cao.gold = 0;
    expect(() => applyCampaignAction(s, { type: 'RECRUIT', cityId: 'xuchang', arm: 'arc' })).toThrow(/黄金/);
    expect(errorBefore).not.toBe(JSON.stringify(s));
  });

  it('rejects recruitment/restructuring that would exceed the 20-card remainder cap', () => {
    const s = fresh();
    const c = s.cities.xuchang;
    // Already 20 cards and total 9450: adding 500 to a different arm may generate a 21st card.
    c.troops = { inf: 4350, arc: 3100, cav: 2000 }; // ceil: 9+7+4=20, total9450
    const before = JSON.stringify(s);
    expect(troopCardsCount(c.troops)).toBe(20);
    expect(() => applyCampaignAction(s, { type: 'RECRUIT', cityId: 'xuchang', arm: 'inf' })).toThrow(/20张|上限/);
    expect(JSON.stringify(s)).toBe(before);
    expect(() => applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 0, arc: 0, cav: 1 } })).toThrow(/预备/);
  });

  it('整编 moves only available integer reserve troops within capacity and card limit', () => {
    const s = fresh();
    s.factions.cao.reserve = { inf: 300, arc: 200, cav: 100 };
    applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 300, arc: 200, cav: 100 } });
    expect(s.cities.xuchang.troops).toEqual({ inf: 2500, arc: 1600, cav: 1100 });
    expect(s.factions.cao.reserve).toEqual({ inf: 0, arc: 0, cav: 0 });
    expect(s.factions.cao.edicts).toBe(3);
    const snap = JSON.stringify(s);
    expect(() => applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 1, arc: 0, cav: 0 } })).toThrow(/预备/);
    s.factions.cao.reserve = { inf: 1, arc: 0, cav: 0 };
    expect(() => applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 1.5, arc: 0, cav: 0 } })).toThrow(/整数/);
    expect(() => applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 0, arc: 0, cav: 0 } })).toThrow(/至少/);
    expect(s.factions.cao.edicts).toBe(3);
    s.cities.xuchang.troops = { inf: 9800, arc: 0, cav: 0 }; s.factions.cao.reserve = { inf: 500, arc: 0, cav: 0 };
    expect(() => applyCampaignAction(s, { type: 'INTEGRATE', cityId: 'xuchang', amounts: { inf: 500, arc: 0, cav: 0 } })).toThrow(/容量|10000/);
    expect(snap).not.toBe(JSON.stringify(s));
  });
});

function troopCardsCount(t: Troops): number {
  return Object.values(t).reduce((n, x) => n + (x > 0 ? Math.ceil(x / 500) : 0), 0);
}

describe('prisoner recruitment', () => {
  it('uses ruler charm plus static loyalty, spends resources even on failure, and returns prisoner on success', () => {
    const s = fresh();
    const target = s.officers.zhang_he;
    target.status = 'prisoner'; target.holderId = 'cao'; target.factionId = null; target.cityId = null; target.capturedFrom = 'yuan';
    // Remove him from Yuan's active roster for a coherent setup.
    const chance = prisonerRecruitChance(s, 'cao', 'zhang_he');
    const expected = Math.max(0.05, Math.min(0.9, 0.05 + OFFICER_DEFS.cao_cao.stats.cha / 300 + (100 - OFFICER_DEFS.zhang_he.stats.loyal) / 180));
    expect(chance).toBeCloseTo(expected, 10);
    expect(chance).toBeGreaterThan(0.3);
    const capturedChance = chance;
    s.rngState = seedWhere((r) => r < capturedChance * 0.9);
    applyCampaignAction(s, { type: 'RECRUIT_PRISONER', prisonerId: 'zhang_he' });
    expect(target.status).toBe('active'); expect(target.factionId).toBe('cao'); expect(target.cityId).toBe('puyang');
    expect(target.loyalty).toBe(60); expect(target.holderId).toBeUndefined();
    expect(s.factions.cao.gold).toBe(800 - PRISONER_RECRUIT_COST); expect(s.factions.cao.edicts).toBe(3);
    expect(activeOfficers(s, 'cao', 'puyang').map((o) => o.id)).toContain('zhang_he');
    // Failure branch on another prisoner
    const p2 = s.officers.xu_shu; p2.status = 'prisoner'; p2.holderId = 'cao'; p2.factionId = null; p2.cityId = null;
    const failChance = prisonerRecruitChance(s, 'cao', 'xu_shu');
    s.rngState = seedWhere((r) => r > Math.min(0.99, failChance + 0.02));
    const goldBefore = s.factions.cao.gold; const edBefore = s.factions.cao.edicts;
    applyCampaignAction(s, { type: 'RECRUIT_PRISONER', prisonerId: 'xu_shu' });
    expect(p2.status).toBe('prisoner'); expect(p2.holderId).toBe('cao');
    expect(s.factions.cao.gold).toBe(goldBefore - 100); expect(s.factions.cao.edicts).toBe(edBefore - 1);
    expect(prisonersHeldBy(s, 'cao').map((o) => o.id)).toContain('xu_shu');
  });

  it('rejects recruiting an officer who is not your prisoner', () => {
    const s = fresh();
    expect(() => applyCampaignAction(s, { type: 'RECRUIT_PRISONER', prisonerId: 'guo_jia' })).toThrow(/俘虏/);
  });
});

describe('military dispatch and validation', () => {
  it('uses one authoritative command score for defending commander selection', () => {
    const s = fresh();
    applyCampaignAction(s, { type: 'ATTACK', fromCityId: 'chenliu', toCityId: 'luoyang', mainOfficerId: 'guo_jia', deputyIds: ['xiahou_dun'], troops: { inf: 2000, arc: 1200, cav: 1100 } });
    const ctx = forcedBattle(s);
    const expected = activeOfficers(s, 'dong', 'luoyang').sort((a, b) => commandScore(b.id) - commandScore(a.id) || a.id.localeCompare(b.id)).map((o) => o.id);
    expect(expected[0]).toBe('lv_bu');
    expect(ctx.defenderOfficerIds).toEqual(expected.slice(0, 3));
    // The old UI sorted only by lead and would have shown Jia Xu as Chang'an's commander; the shared score picks Dong Zhuo.
    const changan = activeOfficers(s, 'dong', 'changan').sort((a, b) => commandScore(b.id) - commandScore(a.id) || a.id.localeCompare(b.id));
    expect(changan[0].id).toBe('dong_zhuo');
    expect(commandScore('dong_zhuo')).toBe(84 + 86 / 2 + 66 / 2);
    expect(commandScore('lv_bu')).toBe(90 + 100 / 2 + 31 / 2);
  });

  it('deducts troops, food and one edict atomically; removes marching officers and sets a valid battle context', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    expect(s.factions.cao.edicts).toBe(3);
    expect(s.factions.cao.food).toBe(START_FOOD - attackFoodCost(2000));
    expect(s.cities.puyang.troops).toEqual({ inf: 900, arc: 700, cav: 300 });
    expect(s.officers.xiahou_yuan).toMatchObject({ status: 'active', cityId: null, factionId: 'cao' });
    expect(activeOfficers(s, 'cao', 'puyang').map((o) => o.id)).toEqual(['xun_yu']);
    const ctx = forcedBattle(s);
    expect(ctx.attackerOriginId).toBe('puyang'); expect(ctx.targetCityId).toBe('xiaopei');
    expect(ctx.attackerOfficerIds).toEqual(['xiahou_yuan']);
    expect(ctx.defenderOfficerIds).toHaveLength(3);
    expect(ctx.defenderOfficerIds[0]).toBe('zhang_fei');
    expect(ctx.initialAttacker).toEqual({ inf: 1000, arc: 500, cav: 500 });
    expect(ctx.initialDefender).toEqual({ inf: 1800, arc: 1100, cav: 700 });
    expect(ctx.battle).toMatchObject({ id: 1, terrain: 'plain', weather: 'clear', attackerFactionId: 'cao', defenderFactionId: 'liu', targetCityName: '小沛' });
    expect(ctx.battle.sides[0].training).toBe(60); expect(ctx.battle.sides[1].training).toBe(58);
    expect(ctx.battle.sides[1].defense).toBe(42); expect(ctx.battle.sides[0].defense).toBe(0);
    for (const side of [0, 1] as const) {
      const bs = ctx.battle.sides[side];
      expect(bs.hand.length).toBeGreaterThanOrEqual(5);
      expect(bs.hand.length).toBeLessThanOrEqual(8);
      // AI may already have taken its opening normal action (and possibly a 强行军 reward deployment).
      expect(ctx.battle.units.filter((u) => u.owner === side).length).toBeLessThanOrEqual(2);
      expect(bs.deck.length + bs.hand.length).toBeGreaterThanOrEqual(6);
      for (const iid of [...bs.hand, ...bs.deck, ...bs.discard]) expect(ctx.battle.cards[iid].owner).toBe(side);
    }
    // applyCampaignAction must auto-advance AI if it wins initiative: control either belongs to the human or awaits their response.
    expect(ctx.battle.settled || (ctx.battle.response ? ctx.battle.response.priority === 0 : ctx.battle.activeSide === 0)).toBe(true);
    // All originally dealt cards are still accounted for in exactly one zone (card conservation for opening AI action).
    for (const side of [0, 1] as const) {
      const bs = ctx.battle.sides[side];
      const ownedCards = Object.values(ctx.battle.cards).filter((c) => c.owner === side);
      expect(ownedCards.length).toBeGreaterThanOrEqual(6);
      for (const c of ownedCards) {
        const deployed = ctx.battle.units.some((u) => u.iid === c.iid);
        expect(deployed || bs.hand.includes(c.iid) || bs.deck.includes(c.iid) || bs.discard.includes(c.iid)).toBe(true);
      }
    }
  });

  it('rejects every illegal attack class without changing state', () => {
    const s = fresh();
    const good = { type: 'ATTACK' as const, fromCityId: 'puyang', toCityId: 'xiaopei', mainOfficerId: 'xiahou_yuan', deputyIds: [] as string[], troops: { inf: 1000, arc: 500, cav: 500 } };
    const cases: Array<[CampaignAction, RegExp]> = [
      [{ ...good, fromCityId: 'xiapi' }, /本国/],
      [{ ...good, toCityId: 'nanpi' }, /相邻/],
      [{ ...good, toCityId: 'xuchang' }, /己方|相邻/],
      [{ ...good, mainOfficerId: 'guo_jia' }, /不在该城|驻城/],
      [{ ...good, mainOfficerId: 'xun_yu', deputyIds: ['xiahou_yuan'] }, /至少留一名/],
      [{ ...good, mainOfficerId: 'xiahou_yuan', deputyIds: ['xiahou_yuan'] }, /不能重复/],
      [{ ...good, mainOfficerId: 'xiahou_yuan', deputyIds: ['xun_yu', 'xun_yu'] }, /不能重复|最多/],
      [{ ...good, troops: { inf: 0, arc: 0, cav: 0 } }, /1至10000/],
      [{ ...good, troops: { inf: 10000, arc: 0, cav: 0 } }, /超过本城/],
      [{ ...good, troops: { inf: 1901, arc: 0, cav: 0 } }, /超过本城/],
      [{ ...good, troops: { inf: 100, arc: -1, cav: 0 } }, /非负整数/],
      [{ ...good, troops: { inf: 100, arc: 0.5, cav: 0 } }, /非负整数/]
    ];
    const before = JSON.stringify(s);
    for (const [action, regex] of cases) expect(() => applyCampaignAction(s, action), JSON.stringify(action)).toThrow(regex);
    s.factions.cao.food = 0;
    expect(() => applyCampaignAction(s, good)).toThrow(/粮草/);
    s.factions.cao.food = 2200; s.factions.cao.edicts = 0;
    expect(() => applyCampaignAction(s, good)).toThrow(/政令/);
    s.factions.cao.edicts = 4;
    // Force exceeding the 20-card limit with ≤10000 men: 8+5+8 =21 cards.
    s.cities.puyang.troops = { inf: 3700, arc: 2300, cav: 3700 };
    expect(() => applyCampaignAction(s, { ...good, troops: { inf: 3700, arc: 2300, cav: 3700 } })).toThrow(/20张/);
    expect(before).not.toBe(JSON.stringify(s));
    expect(s.siege).toBeNull();
  });

  it('cannot mix campaign orders or a second battle while a siege is unresolved', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const snap = JSON.stringify(s);
    expect(() => applyCampaignAction(s, { type: 'END_TURN' })).toThrow(/战斗/);
    expect(() => applyCampaignAction(s, { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' })).toThrow(/战斗/);
    expect(JSON.stringify(s)).toBe(snap);
  });
});

describe('capture probability model', () => {
  it('matches the frozen logistic formula and clamps bounds', () => {
    const manual = 1 / (1 + Math.exp(-(0.15 - 0.035 * 30 + 0.00045 * 1000 + 0.9 * 0 + 0.28 + 0.35)));
    expect(captureProbability(80, 1500, 0.5, 2, 1)).toBeCloseTo(manual, 12);
    expect(captureProbability(100, 0, 0, 1, 0)).toBeGreaterThanOrEqual(0.05);
    expect(captureProbability(0, 5000, 1, 20, 10)).toBeLessThanOrEqual(0.95);
  });
  it('decreases with higher Wu, more remaining men, higher ratio, and increases with distance and hostile intermediates', () => {
    const base = captureProbability(70, 1500, 0.4, 2, 1);
    expect(captureProbability(90, 1500, 0.4, 2, 1)).toBeLessThan(base);
    expect(captureProbability(70, 2500, 0.4, 2, 1)).toBeLessThan(base);
    expect(captureProbability(70, 1500, 0.8, 2, 1)).toBeLessThan(base);
    expect(captureProbability(70, 1500, 0.4, 4, 1)).toBeGreaterThan(base);
    expect(captureProbability(70, 1500, 0.4, 2, 3)).toBeGreaterThan(base);
  });
});

describe('siege outcome resolution', () => {
  function winBattle(s: CampaignState, winner: 0 | 1) {
    const ctx = forcedBattle(s);
    ctx.battle.winner = winner; ctx.battle.settled = true;
    return ctx;
  }

  it('draw keeps city, returns all surviving attackers and triggers no capture disposition', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.winner = 'draw'; ctx.battle.settled = true;
    ctx.battle.sides[0].loss = { inf: 100, arc: 50, cav: 0 };
    ctx.battle.sides[1].loss = { inf: 200, arc: 0, cav: 50 };
    // Use a roll that would capture if any roll were consulted; it must not be consumed.
    s.rngState = 1;
    const rngBefore = s.rngState;
    const report = finalizeSiege(s);
    expect(report.winner).toBe('draw'); expect(report.cityCaptured).toBe(false);
    expect(s.cities.xiaopei.ownerId).toBe('liu');
    expect(s.cities.xiaopei.troops).toEqual({ inf: 1600, arc: 1100, cav: 650 });
    expect(s.cities.puyang.troops).toEqual({ inf: 900 + 900, arc: 700 + 450, cav: 300 + 500 });
    expect(s.officers.xiahou_yuan).toMatchObject({ status: 'active', cityId: 'puyang', factionId: 'cao' });
    expect(s.officers.zhang_fei.status).toBe('active');
    expect(s.rngState).toBe(rngBefore);
    expect(s.siege).toBeNull();
    expect(report.capturedOfficerIds).toEqual([]);
  });

  it('attacker victory: occupies city, moves survivors and generals in, transfers captured remnant to victor reserve', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.sides[0].loss = { inf: 300, arc: 0, cav: 0 };
    ctx.battle.sides[1].loss = { inf: 1000, arc: 500, cav: 700 };
    winBattle(s, 0);
    s.rngState = seedWhere((r) => r < 0.03);
    const report = finalizeSiege(s);
    expect(report.winner).toBe('attacker'); expect(report.cityCaptured).toBe(true);
    expect(report.attackerPower).toBe(0); // no physical units were spawned in this strategic-fixture shortcut
    expect(report.capturedOfficerIds.sort()).toEqual(['jian_yong', 'sun_qian', 'zhang_fei'].sort());
    expect(s.cities.xiaopei.ownerId).toBe('cao');
    expect(s.cities.xiaopei.troops).toEqual({ inf: 700, arc: 500, cav: 500 });
    expect(s.cities.xiaopei.defense).toBe(42 - 15);
    expect(s.cities.xiaopei.order).toBe(74 - 20);
    expect(s.cities.xiaopei.ownerId).toBe('cao');
    expect(activeOfficers(s, 'cao', 'xiaopei').map((o) => o.id)).toEqual(['xiahou_yuan']);
    expect(s.cities.puyang.troops).toEqual({ inf: 900, arc: 700, cav: 300 });
    expect(activeOfficers(s, 'cao', 'puyang').map((o) => o.id)).toEqual(['xun_yu']);
    expect(s.factions.cao.reserve).toEqual({ inf: 800, arc: 600, cav: 0 });
    for (const id of ['zhang_fei', 'jian_yong', 'sun_qian']) {
      expect(s.officers[id]).toMatchObject({ status: 'prisoner', holderId: 'cao', factionId: null, cityId: null, capturedFrom: 'liu' });
    }
    expect(s.factions.liu.alive).toBe(true); // still owns two cities
    expect(prisonersHeldBy(s, 'cao').map((o) => o.id).sort()).toEqual(['jian_yong', 'sun_qian', 'zhang_fei'].sort());
    expect(s.siege).toBeNull();
    expect(s.lastReport?.details.some((d) => d.includes('突围失败'))).toBe(true);
  });

  it('retreat on attacker victory: moves defeated defenders to nearest friendly city and preserves their arms', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.sides[0].loss = { inf: 300, arc: 0, cav: 0 };
    ctx.battle.sides[1].loss = { inf: 1000, arc: 500, cav: 700 }; // survivors 800/600/0
    winBattle(s, 0);
    s.rngState = seedWhere((r) => r > 0.97);
    const report = finalizeSiege(s);
    expect(report.winner).toBe('attacker');
    expect(report.retreatedOfficerIds.sort()).toEqual(['jian_yong', 'sun_qian', 'zhang_fei'].sort());
    expect(report.retreatCityId).toBe('xiapi'); // adjacent Liu-owned city
    for (const id of ['zhang_fei', 'jian_yong', 'sun_qian']) expect(s.officers[id]).toMatchObject({ status: 'active', factionId: 'liu', cityId: 'xiapi' });
    expect(s.cities.xiaopei.ownerId).toBe('cao');
    expect(s.cities.xiaopei.troops).toEqual({ inf: 700, arc: 500, cav: 500 });
    expect(s.cities.xiapi.troops).toEqual({ inf: 2200 + 800, arc: 1300 + 600, cav: 1000 + 0 });
    expect(s.factions.cao.reserve).toEqual({ inf: 0, arc: 0, cav: 0 });
    expect(s.factions.liu.reserve).toEqual({ inf: 0, arc: 0, cav: 0 });
  });

  it('retreat overflow above destination capacity or card limit is preserved in the loser reserve, never lost', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    // Make Xiapi nearly full: 9800 men arranged in exactly 20 valid cards.
    s.cities.xiapi.troops = { inf: 4800, arc: 3000, cav: 2000 };
    ctx.battle.sides[0].loss = { inf: 0, arc: 0, cav: 0 };
    ctx.battle.sides[1].loss = { inf: 500, arc: 500, cav: 500 }; // survivors 1300/600/200 total2100
    winBattle(s, 0);
    s.rngState = seedWhere((r) => r > 0.97);
    const report = finalizeSiege(s);
    const dest = s.cities.xiapi;
    const reserve = s.factions.liu.reserve;
    expect(troopsTotal(dest.troops)).toBeLessThanOrEqual(10000);
    expect(troopCardsCount(dest.troops)).toBeLessThanOrEqual(20);
    expect(report.retreatCityId).toBe('xiapi');
    // Exact conservation of retreating manpower between destination and reserve.
    for (const arm of ['inf', 'arc', 'cav'] as const) {
      const survivors = { inf: 1800, arc: 1100, cav: 700 }[arm] - { inf: 500, arc: 500, cav: 500 }[arm];
      const original = { inf: 4800, arc: 3000, cav: 2000 }[arm];
      expect((dest.troops[arm] - original) + reserve[arm]).toBe(survivors);
    }
    expect(troopsTotal(reserve)).toBeGreaterThan(0);
  });

  it('defender victory captured branch: routed attacker officers become prisoners of defender and remnant reinforces defender reserve', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.sides[0].loss = { inf: 500, arc: 200, cav: 100 }; // survivors 500/300/400 total1200
    ctx.battle.sides[1].loss = { inf: 200, arc: 0, cav: 0 };
    winBattle(s, 1);
    s.rngState = seedWhere((r) => r < 0.03);
    const report = finalizeSiege(s);
    expect(report.winner).toBe('defender'); expect(report.cityCaptured).toBe(false);
    expect(report.capturedOfficerIds).toEqual(['xiahou_yuan']);
    expect(s.cities.xiaopei.ownerId).toBe('liu');
    expect(s.cities.xiaopei.troops).toEqual({ inf: 1600, arc: 1100, cav: 700 });
    expect(s.officers.xiahou_yuan).toMatchObject({ status: 'prisoner', holderId: 'liu', factionId: null, cityId: null, capturedFrom: 'cao' });
    expect(s.factions.liu.reserve).toEqual({ inf: 500, arc: 300, cav: 400 });
    expect(activeOfficers(s, 'cao', 'puyang').map((o) => o.id)).toEqual(['xun_yu']);
    expect(s.cities.puyang.troops).toEqual({ inf: 900, arc: 700, cav: 300 });
    expect(s.cities.puyang.defense).toBe(45); // defender won: no city stat change
  });

  it('defender victory retreat branch: surviving attackers and colors return to nearest own city (origin)', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.sides[0].loss = { inf: 500, arc: 200, cav: 100 }; // survivors 500/300/400
    ctx.battle.sides[1].loss = { inf: 200, arc: 0, cav: 0 };
    winBattle(s, 1);
    s.rngState = seedWhere((r) => r > 0.97);
    const report = finalizeSiege(s);
    expect(report.winner).toBe('defender');
    expect(report.retreatedOfficerIds).toEqual(['xiahou_yuan']);
    expect(report.retreatCityId).toBe('puyang'); // shortest distance = 1
    expect(s.officers.xiahou_yuan).toMatchObject({ status: 'active', factionId: 'cao', cityId: 'puyang' });
    expect(s.cities.puyang.troops).toEqual({ inf: 900 + 500, arc: 700 + 300, cav: 300 + 400 });
    expect(s.factions.cao.reserve).toEqual({ inf: 0, arc: 0, cav: 0 });
    expect(s.cities.xiaopei.troops).toEqual({ inf: 1600, arc: 1100, cav: 700 });
    expect(s.factions.cao.edicts).toBe(3); // already spent, no refund
  });

  it('last-city defeat sends defenders 下野 (gone), dissolves remnant, and transfers their held prisoners to conqueror', () => {
    const s = fresh();
    // Artificially set Liu holdings to only Xiaopei so this is the final city. Zhao Yun is Liu's prisoner holder fixture.
    s.cities.xiapi.ownerId = 'cao'; s.cities.beihai.ownerId = 'cao';
    s.officers.zhao_yun.status = 'prisoner'; s.officers.zhao_yun.holderId = 'liu'; s.officers.zhao_yun.factionId = null; s.officers.zhao_yun.cityId = null;
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    ctx.battle.sides[0].loss = { inf: 300, arc: 0, cav: 0 };
    ctx.battle.sides[1].loss = { inf: 1000, arc: 500, cav: 700 };
    winBattle(s, 0);
    s.rngState = seedWhere((r) => r < 0.03); // any roll would lead to no route anyway
    const report = finalizeSiege(s);
    expect(report.winner).toBe('attacker');
    expect(report.goneOfficerIds.sort()).toEqual(['jian_yong', 'sun_qian', 'zhang_fei'].sort());
    for (const id of ['zhang_fei', 'jian_yong', 'sun_qian']) expect(s.officers[id]).toMatchObject({ status: 'gone', factionId: null, cityId: null });
    expect(s.factions.liu.alive).toBe(false);
    expect(s.factions.cao.reserve).toEqual({ inf: 0, arc: 0, cav: 0 }); // remnant dispersed, not captured
    expect(s.factions.cao.reserve).not.toEqual({ inf: 800, arc: 600, cav: 0 });
    expect(s.officers.xiahou_yuan.cityId).toBe('xiaopei');
    expect(s.officers.zhao_yun.holderId).toBe('cao');
    // Remaining rivals still stand, game continues.
    expect(s.outcome).toBe('playing');
  });

  it('human draw through the real action entrypoint autosaves siege back to map and returns to player phase', () => {
    const s = fresh();
    attackXiaopeiFromPuyang(s);
    const ctx = forcedBattle(s);
    // Clear hands so neither side can deploy; attacking human passes, AI must auto-pass, 0-0 draw.
    ctx.battle.units = [];
    ctx.battle.response = null;
    ctx.battle.pendingNormal = null;
    ctx.battle.bonusDeploy = 0;
    ctx.battle.roundActions = 0;
    ctx.battle.sides[0].passed = false; ctx.battle.sides[1].passed = false;
    ctx.battle.sides[0].hand = []; ctx.battle.sides[1].hand = []; ctx.battle.sides[0].deck = []; ctx.battle.sides[1].deck = [];
    ctx.battle.activeSide = 0; ctx.battle.roundActions = 0;
    applyPlayerBattleAction(s, { type: 'PASS' }, '2026-12-24T01:02:03.000Z');
    expect(s.siege).toBeNull();
    expect(s.lastReport?.winner).toBe('draw');
    expect(s.roundPhase).toBe('player');
    expect(s.updatedAt).toBe('2026-12-24T01:02:03.000Z');
    expect(s.cities.puyang.troops).toEqual({ inf: 1900, arc: 1200, cav: 800 });
  });
});

describe('monthly settlement', () => {
  it('pays income, salaries and upkeep, grows population, resets edicts, advances month and rerolls weather from stored RNG', () => {
    const s = fresh();
    const forecast = forecastMonth(s, 'cao');
    expect(forecast.goldIncome).toBeGreaterThan(0);
    expect(forecast.foodIncome).toBeGreaterThan(forecast.foodUpkeep);
    const popBefore = s.cities.xuchang.population;
    const rngBefore = s.rngState;
    s.roundPhase = 'ai'; s.aiCursor = FACTIONS.length;
    runAiPhase(s);
    expect(s.month).toBe(2); expect(s.year).toBe(190); expect(s.roundPhase).toBe('player'); expect(s.aiCursor).toBe(0);
    expect(s.weather).not.toBe('clear'); // initial clear then drawn from four weathers; deterministic seed lands non-clear
    expect(s.rngState).not.toBe(rngBefore);
    expect(s.factions.cao.gold).toBe(START_GOLD + forecast.goldIncome - forecast.salaries);
    expect(s.factions.cao.food).toBe(START_FOOD + forecast.foodIncome - forecast.foodUpkeep);
    expect(s.factions.cao.edicts).toBe(4);
    expect(s.cities.xuchang.population).toBe(Math.min(200000, popBefore + Math.round(popBefore * (0.002 + s.cities.xuchang.order / 100000))));
    expect(s.logs.at(-1)!.text).toContain('190年2月');
  });

  it('enforces starvation desertion when grain upkeep exceeds stocks and income', () => {
    const s = fresh();
    s.factions.cao.food = 0;
    s.factions.cao.reserve = { inf: 80000, arc: 0, cav: 0 };
    const city = s.cities.xuchang; const before = { ...city.troops }; const order = city.order;
    s.roundPhase = 'ai'; s.aiCursor = FACTIONS.length;
    runAiPhase(s);
    expect(s.factions.cao.food).toBe(0);
    for (const arm of ['inf', 'arc', 'cav'] as const) expect(city.troops[arm]).toBe(before[arm] - Math.ceil(before[arm] * 0.08));
    expect(city.order).toBe(order - 2);
    expect(s.logs.some((l) => l.text.includes('粮草不继'))).toBe(true);
  });
});

void FACTION_DEFS; void FACTIONS_BY_ID; void OFFICER_SALARY;
