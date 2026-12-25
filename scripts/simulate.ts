import fs from 'node:fs';
import path from 'node:path';
import { autoAdvanceBattle } from '../src/game/battleAi';
import { applyCampaignAction, createCampaign, finalizeSiege, runAiPhase, troopsTotal, ownedCities, forecastMonth } from '../src/game/strategy';
import { FACTIONS } from '../src/game/world';

const args = process.argv.slice(2);
function argNum(flag: string, def: number) { const i = args.indexOf(flag); return i >= 0 ? Number(args[i + 1]) : def; }
const seeds = argNum('--seeds', 8);
const maxMonths = argNum('--months', 60);
const playerMode = args.includes('--all-ai') ? 'all-ai' : 'passive-player';

interface Progress { start: number; end: number }
const results: any[] = [];
const t0 = Date.now();
for (let s = 0; s < seeds; s++) {
  const seed = 0x5eed1200 + s * 7919;
  const player = FACTIONS[s % FACTIONS.length].id;
  const state = createCampaign(seed, player, 'simulation');
  let battles = 0, humanBattles = 0, errors: string[] = [];
  let maxBattleLog = 0;
  let monthsPlayed = 0;
  try {
    while (state.outcome === 'playing' && monthsPlayed < maxMonths) {
      // Player (or observer) submits no orders and ends the month; all sides are AI for stress purposes.
      if (state.roundPhase === 'player' && !state.siege) {
        applyCampaignAction(state, { type: 'END_TURN' });
      }
      let guard = 0;
      while (state.siege && state.outcome === 'playing') {
        if (++guard > 50) throw new Error('siege loop >50');
        const b = state.siege.battle;
        const involvesPlayer = b.attackerFactionId === player || b.defenderFactionId === player;
        if (involvesPlayer) humanBattles++;
        autoAdvanceBattle(b, null);
        maxBattleLog = Math.max(maxBattleLog, b.log.length);
        finalizeSiege(state);
        battles++;
        if (state.outcome === 'playing' && state.roundPhase === 'ai') runAiPhase(state);
      }
      if (state.roundPhase !== 'player' && !state.siege && state.outcome === 'playing') runAiPhase(state);
      monthsPlayed += 1;
      // Validate invariants every month.
      for (const c of Object.values(state.cities)) {
        for (const [k, v] of Object.entries({ agri: c.agri, commerce: c.commerce, defense: c.defense, order: c.order, training: c.training })) {
          if (!Number.isFinite(v) || v < 0 || v > 100) throw new Error(`city ${c.id} ${k}=${v}`);
        }
        if (troopsTotal(c.troops) > 10000 || Object.values(c.troops).some((v) => !Number.isInteger(v) || v < 0)) throw new Error(`troops invalid ${c.id} ${JSON.stringify(c.troops)}`);
        if (c.population < 0 || c.population > 200000) throw new Error(`population ${c.id}=${c.population}`);
      }
      for (const f of Object.values(state.factions)) {
        if (!Number.isFinite(f.gold) || !Number.isFinite(f.food) || f.gold < 0 || f.food < 0) throw new Error(`resources invalid ${f.id} ${f.gold}/${f.food}`);
        if (Object.values(f.reserve).some((v) => !Number.isInteger(v) || v < 0)) throw new Error(`reserve invalid ${f.id}`);
      }
      for (const o of Object.values(state.officers)) {
        if (o.status === 'active' && (!o.cityId || !o.factionId)) throw new Error(`active officer without city ${o.id}`);
        if (o.status === 'prisoner' && !o.holderId) throw new Error(`prisoner without holder ${o.id}`);
      }
      if (monthsPlayed > maxMonths * 2) throw new Error('month loop overflow');
    }
  } catch (e) {
    errors.push(e instanceof Error ? e.stack || e.message : String(e));
  }
  const alive = FACTIONS.filter((f) => state.factions[f.id].alive).map((f) => `${f.name}:${ownedCities(state, f.id).length}城/${troopsTotal(Object.values(state.cities).filter((c) => c.ownerId === f.id).reduce((a, c) => ({ inf: a.inf + c.troops.inf, arc: a.arc + c.troops.arc, cav: a.cav + c.troops.cav }), { inf: 0, arc: 0, cav: 0 }))}兵/${state.factions[f.id].gold}金`);
  const row = {
    seed, player, rulesVersion: state.rulesVersion, finalYear: state.year, finalMonth: state.month, outcome: state.outcome, battles, humanBattles, maxBattleLog, errors,
    alive, logTail: state.logs.slice(-3).map((l) => l.text),
    cityOwners: Object.values(state.cities).map((c) => c.ownerId)
  };
  results.push(row);
  console.log(JSON.stringify(row));
}
const elapsed = Date.now() - t0;
const report = { generatedAt: new Date().toISOString(), seeds, maxMonths, mode: playerMode, elapsedMs: elapsed, totalBattles: results.reduce((n, r) => n + r.battles, 0), errors: results.reduce((n, r) => n + r.errors.length, 0), results };
fs.mkdirSync(path.resolve('state'), { recursive: true });
fs.writeFileSync(path.resolve('state', 'simulation-report.json'), JSON.stringify(report, null, 2));
console.log('SUMMARY', JSON.stringify({ elapsedMs: elapsed, totalBattles: report.totalBattles, errors: report.errors }));
