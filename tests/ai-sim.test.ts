import { describe, expect, it } from 'vitest';
import { autoAdvanceBattle } from '../src/game/battleAi';
import { applyCampaignAction, createCampaign, finalizeSiege, runAiPhase, troopsTotal, ownedCities } from '../src/game/strategy';
import { troopCards } from '../src/game/deck';
import { FACTIONS } from '../src/game/world';
import type { CampaignState } from '../src/game/types';

function assertHealthy(state: CampaignState): void {
  for (const c of Object.values(state.cities)) {
    expect(Number.isInteger(c.population)).toBe(true);
    expect(c.population).toBeGreaterThanOrEqual(0);
    expect(c.population).toBeLessThanOrEqual(200000);
    for (const k of ['agri', 'commerce', 'defense', 'order', 'training'] as const) {
      expect(Number.isFinite(c[k]), `${c.id}.${k}`).toBe(true);
      expect(c[k]).toBeGreaterThanOrEqual(0);
      expect(c[k]).toBeLessThanOrEqual(100);
    }
    for (const v of Object.values(c.troops)) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); }
    expect(troopsTotal(c.troops)).toBeLessThanOrEqual(10000);
  }
  for (const f of Object.values(state.factions)) {
    expect(Number.isFinite(f.gold) && f.gold >= 0, `${f.id}.gold`).toBe(true);
    expect(Number.isFinite(f.food) && f.food >= 0, `${f.id}.food`).toBe(true);
    for (const v of Object.values(f.reserve)) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); }
    if (!f.alive) expect(ownedCities(state, f.id)).toHaveLength(0);
  }
  for (const o of Object.values(state.officers)) {
    if (o.status === 'active') { expect(o.factionId).toBeTruthy(); expect(o.cityId).toBeTruthy(); expect(state.cities[o.cityId!]).toBeTruthy(); }
    if (o.status === 'prisoner') { expect(o.holderId).toBeTruthy(); expect(o.cityId).toBeNull(); expect(o.factionId).toBeNull(); }
    if (o.status === 'gone') { expect(o.cityId).toBeNull(); expect(o.factionId).toBeNull(); }
  }
  expect(state.siege).toBeNull();
  expect(JSON.stringify(state).length).toBeGreaterThan(1000);
}

describe('closed-loop AI strategic + tactical simulation', () => {
  it('AI integrates captured reserves only within both caps and never burns its month on an impossible deterministic order', () => {
    const state = createCampaign(0x1a2b3c4d, 'cao', '2026-12-24T00:00:00.000Z');
    // Reproduce the reviewer's saturation case: every Yuan city is balanced at 15 cards / 6500 men.
    for (const id of ['yecheng', 'nanpi', 'jinyang']) state.cities[id].troops = { inf: 2200, arc: 2200, cav: 2100 };
    state.factions.yuan.reserve = { inf: 4000, arc: 0, cav: 0 };
    const logBefore = state.logs.length;
    state.roundPhase = 'ai';
    state.aiCursor = FACTIONS.findIndex((f) => f.id === 'yuan');
    runAiPhase(state);
    const yuanLogs = state.logs.slice(logBefore).filter((l) => l.factionId === 'yuan');
    expect(yuanLogs.length).toBeGreaterThan(0);
    expect(yuanLogs.some((l) => l.kind === 'domestic' || l.kind === 'war')).toBe(true);
    expect(yuanLogs.some((l) => l.text.includes('未能执行'))).toBe(false);
    expect(state.factions.yuan.reserve.inf).toBeLessThan(4000);
    for (const id of ['yecheng', 'nanpi', 'jinyang']) {
      const c = state.cities[id];
      expect(troopsTotal(c.troops)).toBeLessThanOrEqual(10000);
      expect(troopCards(c.troops).length).toBeLessThanOrEqual(20);
    }
  });

  it('runs three deterministic seeds for 18 months each without deadlock, exceptions, or rule-state corruption', () => {
    for (let i = 0; i < 3; i++) {
      const player = FACTIONS[(i * 2) % FACTIONS.length].id;
      const state = createCampaign(0x51a7c0de + i * 31337, player, '2026-12-24T00:00:00.000Z');
      let months = 0;
      let headlessBattles = 0;
      while (state.outcome === 'playing' && months < 18) {
        applyCampaignAction(state, { type: 'END_TURN' });
        let guard = 0;
        while (state.siege && state.outcome === 'playing') {
          expect(guard++).toBeLessThan(20);
          const b = state.siege.battle;
          autoAdvanceBattle(b, null);
          expect(b.settled).toBe(true);
          const report = finalizeSiege(state);
          expect(report.attackerPower).toBeGreaterThanOrEqual(0);
          expect(report.defenderPower).toBeGreaterThanOrEqual(0);
          for (const arm of ['inf', 'arc', 'cav'] as const) {
            expect(report.attackerSurvivors[arm]).toBeGreaterThanOrEqual(0);
            expect(report.attackerSurvivors[arm]).toBeLessThanOrEqual(report.attackerInitial[arm]);
            expect(report.defenderSurvivors[arm]).toBeGreaterThanOrEqual(0);
            expect(report.defenderSurvivors[arm]).toBeLessThanOrEqual(report.defenderInitial[arm]);
          }
          headlessBattles++;
          if (state.outcome === 'playing' && state.roundPhase === 'ai') runAiPhase(state);
        }
        months++;
        assertHealthy(state);
      }
      expect(months).toBeGreaterThan(0);
      expect(state.outcome === 'playing' || state.outcome === 'victory' || state.outcome === 'defeat').toBe(true);
      expect(headlessBattles).toBeGreaterThanOrEqual(0);
    }
  }, 30_000);
});
