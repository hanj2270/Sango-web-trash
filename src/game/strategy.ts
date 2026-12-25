import {
  applyBattleAction, BattleRuleError, cloneTroops, createBattle, emptyTroops,
  sidePower, survivorsOf, type BattleSideSeed
} from './battle';
import { autoAdvanceBattle } from './battleAi';
import { totalTroops, troopCards } from './deck';
import { nextRandom, nextUint32, pickRandom } from './rng';
import {
  ARMS, type Arm, type BattleAction, type BattleReport, type BattleState, type CampaignAction,
  type CampaignState, type CityState, type DevelopStat, type FactionState, type OfficerState, type SiegeContext, type Side, type Troops, type Weather
} from './types';
import {
  CITIES, CITIES_BY_ID, CITY_SEEDS, FACTIONS, FACTIONS_BY_ID, INITIAL_CITY_OFFICERS,
  OFFICER_DEFS, OFFICER_ROWS, TERRAIN_RULES, WEATHERS, WEATHER_LABEL, ARM_LABEL
} from './world';

export const RULES_VERSION = '1.0.0';
export const CITY_TROOP_CAP = 10000;
export const START_GOLD = 800;
export const START_FOOD = 2200;
export const OFFICER_SALARY = 30;
export const RECRUIT_BATCH = 500;
export const RECRUIT_COST: Record<Arm, number> = { inf: 280, arc: 360, cav: 450 };
export const DEV_COST: Record<DevelopStat, { coin?: number; food?: number; label: string }> = {
  agri: { coin: 80, label: '劝农' },
  commerce: { coin: 90, label: '兴商' },
  defense: { coin: 100, label: '修城' },
  order: { coin: 60, label: '安民' },
  training: { food: 60, label: '练兵' }
};
export const PRISONER_RECRUIT_COST = 100;

export class CampaignRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CampaignRuleError';
  }
}

export function troopsTotal(t: Troops): number {
  return (t.inf ?? 0) + (t.arc ?? 0) + (t.cav ?? 0);
}

export function maxEdictsFor(cityCount: number): number {
  return Math.max(3, Math.min(8, 3 + Math.floor(cityCount / 2)));
}

export function ownedCities(state: CampaignState, factionId: string): CityState[] {
  return Object.values(state.cities).filter((c) => c.ownerId === factionId).sort((a, b) => a.id.localeCompare(b.id));
}

export function activeOfficers(state: CampaignState, factionId: string, cityId?: string): OfficerState[] {
  return Object.values(state.officers).filter((o) => o.status === 'active' && o.factionId === factionId && (cityId === undefined || o.cityId === cityId)).sort((a, b) => a.id.localeCompare(b.id));
}

export function prisonersHeldBy(state: CampaignState, factionId: string): OfficerState[] {
  return Object.values(state.officers).filter((o) => o.status === 'prisoner' && o.holderId === factionId).sort((a, b) => a.id.localeCompare(b.id));
}

function log(state: CampaignState, factionId: string | undefined, kind: CampaignState['logs'][number]['kind'], text: string): void {
  state.logs.push({ seq: state.nextLogSeq++, year: state.year, month: state.month, factionId, kind, text });
  if (state.logs.length > 220) state.logs.splice(0, state.logs.length - 220);
}

export function createCampaign(seedInput: number, playerFactionId: string, nowIso = new Date().toISOString()): CampaignState {
  if (!FACTIONS_BY_ID[playerFactionId]) throw new CampaignRuleError('未知的势力');
  const seed = (seedInput >>> 0) || 0x9e3779b9;
  const cities: Record<string, CityState> = {};
  for (const def of CITIES) {
    const s = CITY_SEEDS[def.id];
    cities[def.id] = {
      id: def.id,
      ownerId: def.factionId,
      agri: s.agri,
      commerce: s.commerce,
      defense: s.defense,
      order: s.order,
      population: s.population,
      training: s.training,
      troops: cloneTroops(s.troops)
    };
  }
  const factions: Record<string, FactionState> = {};
  for (const def of FACTIONS) {
    factions[def.id] = {
      id: def.id, alive: true, gold: START_GOLD, food: START_FOOD, reserve: emptyTroops(),
      edicts: maxEdictsFor(3), attackedThisMonth: false
    };
  }
  const officers: Record<string, OfficerState> = {};
  for (const row of OFFICER_ROWS) {
    officers[row.officer.id] = {
      id: row.officer.id, factionId: row.faction, cityId: row.city, status: 'active', loyalty: row.officer.stats.loyal
    };
  }
  const state: CampaignState = {
    schemaVersion: 1,
    rulesVersion: RULES_VERSION,
    seed,
    rngState: seed,
    createdAt: nowIso,
    updatedAt: nowIso,
    playerFactionId,
    year: 190,
    month: 1,
    weather: 'clear',
    roundPhase: 'player',
    aiCursor: 0,
    outcome: 'playing',
    nextBattleId: 1,
    nextLogSeq: 1,
    cities,
    factions,
    officers,
    siege: null,
    lastReport: null,
    logs: []
  };
  log(state, playerFactionId, 'system', `初平元年正月，${FACTIONS_BY_ID[playerFactionId].name}立志匡正天下。三军未动，先定政令。`);
  return state;
}

export function requireOwnedCity(state: CampaignState, actorId: string, cityId: string): CityState {
  const city = state.cities[cityId];
  if (!city) throw new CampaignRuleError('找不到该城池');
  if (city.ownerId !== actorId) throw new CampaignRuleError('只能治理或调动本国城池');
  return city;
}

function requireOfficerAt(state: CampaignState, actorId: string, cityId: string, officerId: string): OfficerState {
  const o = state.officers[officerId];
  if (!o || o.status !== 'active' || o.factionId !== actorId || o.cityId !== cityId) {
    throw new CampaignRuleError('执行政令的武将不在该城');
  }
  return o;
}

export function developmentGain(stat: DevelopStat, officerId: string): number {
  const s = OFFICER_DEFS[officerId]?.stats;
  if (!s) return 0;
  switch (stat) {
    case 'agri': return 4 + Math.floor(s.pol / 16);
    case 'commerce': return 4 + Math.floor(s.zhi / 16);
    case 'defense': return 4 + Math.floor(s.lead / 16);
    case 'order': return 4 + Math.floor(s.cha / 15);
    case 'training': return 4 + Math.floor(s.lead / 18);
  }
}

function doDevelop(state: CampaignState, actorId: string, action: Extract<CampaignAction, { type: 'DEVELOP' }>): void {
  const fac = state.factions[actorId];
  if (fac.edicts < 1) throw new CampaignRuleError('本月政令已用尽');
  const city = requireOwnedCity(state, actorId, action.cityId);
  requireOfficerAt(state, actorId, action.cityId, action.officerId);
  if (!['agri', 'commerce', 'defense', 'order', 'training'].includes(action.stat)) throw new CampaignRuleError('未知的内政方向');
  const cfg = DEV_COST[action.stat];
  if (cfg.coin && fac.gold < cfg.coin) throw new CampaignRuleError('黄金不足');
  if (cfg.food && fac.food < cfg.food) throw new CampaignRuleError('粮草不足');
  if (city[action.stat] >= 100) throw new CampaignRuleError(`本城${action.stat === 'agri' ? '农业' : action.stat === 'commerce' ? '商业' : action.stat === 'defense' ? '城防' : action.stat === 'order' ? '民心' : '训练度'}已达上限`);
  const gain = developmentGain(action.stat, action.officerId);
  if (cfg.coin) fac.gold -= cfg.coin;
  if (cfg.food) fac.food -= cfg.food;
  city[action.stat] = Math.min(100, city[action.stat] + gain);
  fac.edicts -= 1;
  const officer = OFFICER_DEFS[action.officerId];
  log(state, actorId, 'domestic', `${FACTIONS_BY_ID[actorId].name}命${officer.name}于${city.id ? CITIES_BY_ID[city.id].name : ''}${cfg.label}，${action.stat === 'agri' ? '农业' : action.stat === 'commerce' ? '商业' : action.stat === 'defense' ? '城防' : action.stat === 'order' ? '民心' : '训练度'}+${gain}。`);
}

function doRecruit(state: CampaignState, actorId: string, action: Extract<CampaignAction, { type: 'RECRUIT' }>): void {
  const fac = state.factions[actorId];
  if (fac.edicts < 1) throw new CampaignRuleError('本月政令已用尽');
  const city = requireOwnedCity(state, actorId, action.cityId);
  if (!ARMS.includes(action.arm)) throw new CampaignRuleError('未知兵种');
  const existing = troopsTotal(city.troops);
  if (existing + RECRUIT_BATCH > CITY_TROOP_CAP) throw new CampaignRuleError('城池驻军已达10000上限');
  const proposed = cloneTroops(city.troops);
  proposed[action.arm] += RECRUIT_BATCH;
  if (troopCards(proposed).length > 20) throw new CampaignRuleError('余数编制已达20张兵力牌上限，请先整编或调整兵种结构');
  if (city.population < RECRUIT_BATCH) throw new CampaignRuleError('人口不足以征兵');
  const cost = RECRUIT_COST[action.arm];
  if (fac.gold < cost) throw new CampaignRuleError('黄金不足');
  fac.gold -= cost;
  city.population -= RECRUIT_BATCH;
  city.training = Math.round((existing * city.training + RECRUIT_BATCH * 40) / (existing + RECRUIT_BATCH));
  city.troops[action.arm] += RECRUIT_BATCH;
  fac.edicts -= 1;
  log(state, actorId, 'domestic', `${FACTIONS_BY_ID[actorId].name}在${CITIES_BY_ID[action.cityId].name}征募${ARM_LABEL[action.arm]}${RECRUIT_BATCH}人，耗费${cost}金。`);
}

function doIntegrate(state: CampaignState, actorId: string, action: Extract<CampaignAction, { type: 'INTEGRATE' }>): void {
  const fac = state.factions[actorId];
  if (fac.edicts < 1) throw new CampaignRuleError('本月政令已用尽');
  const city = requireOwnedCity(state, actorId, action.cityId);
  let addTotal = 0;
  for (const arm of ARMS) {
    const n = action.amounts[arm];
    if (!Number.isInteger(n) || n < 0) throw new CampaignRuleError('调拨人数须为非负整数');
    if (n > fac.reserve[arm]) throw new CampaignRuleError('预备兵池余量不足');
    addTotal += n;
  }
  if (addTotal <= 0) throw new CampaignRuleError('请至少调拨一名预备兵');
  if (troopsTotal(city.troops) + addTotal > CITY_TROOP_CAP) throw new CampaignRuleError('超过城池10000驻军容量');
  const proposed = cloneTroops(city.troops);
  for (const arm of ARMS) proposed[arm] += action.amounts[arm];
  if (troopCards(proposed).length > 20) throw new CampaignRuleError('加入这些余数兵员会超过20张兵力牌上限，请调整各兵种调拨量');
  for (const arm of ARMS) {
    fac.reserve[arm] -= action.amounts[arm];
    city.troops[arm] += action.amounts[arm];
  }
  fac.edicts -= 1;
  log(state, actorId, 'domestic', `${FACTIONS_BY_ID[actorId].name}将${addTotal}名预备兵整编入${CITIES_BY_ID[action.cityId].name}。`);
}

export function prisonerRecruitChance(state: CampaignState, factionId: string, prisonerId: string): number {
  const p = state.officers[prisonerId];
  if (!p || p.status !== 'prisoner' || p.holderId !== factionId) return 0;
  const fac = state.factions[factionId];
  if (!fac?.alive) return 0;
  const rulerId = FACTIONS_BY_ID[factionId].rulerId;
  const rulerState = state.officers[rulerId];
  let charm = OFFICER_DEFS[rulerId].stats.cha;
  if (!rulerState || rulerState.status !== 'active' || rulerState.factionId !== factionId) {
    const active = activeOfficers(state, factionId);
    charm = active.length ? Math.max(...active.map((o) => OFFICER_DEFS[o.id].stats.cha)) : 0;
  }
  const baseLoyal = OFFICER_DEFS[prisonerId].stats.loyal;
  return Math.max(0.05, Math.min(0.9, 0.05 + charm / 300 + (100 - baseLoyal) / 180));
}

function doRecruitPrisoner(state: CampaignState, actorId: string, action: Extract<CampaignAction, { type: 'RECRUIT_PRISONER' }>): void {
  const fac = state.factions[actorId];
  if (fac.edicts < 1) throw new CampaignRuleError('本月政令已用尽');
  if (fac.gold < PRISONER_RECRUIT_COST) throw new CampaignRuleError('黄金不足');
  const p = state.officers[action.prisonerId];
  if (!p || p.status !== 'prisoner' || p.holderId !== actorId) throw new CampaignRuleError('此将并非我国俘虏');
  const cities = ownedCities(state, actorId);
  if (cities.length === 0) throw new CampaignRuleError('无城可驻');
  fac.gold -= PRISONER_RECRUIT_COST;
  fac.edicts -= 1;
  const chance = prisonerRecruitChance(state, actorId, action.prisonerId);
  const roll = nextRandom(state);
  const officer = OFFICER_DEFS[action.prisonerId];
  if (roll < chance) {
    const dest = [...cities].sort((a, b) => activeOfficers(state, actorId, a.id).length - activeOfficers(state, actorId, b.id).length || a.id.localeCompare(b.id))[0];
    p.status = 'active';
    p.factionId = actorId;
    p.cityId = dest.id;
    p.holderId = undefined;
    p.capturedFrom = undefined;
    p.loyalty = 60;
    log(state, actorId, 'domestic', `${FACTIONS_BY_ID[actorId].name}说服${officer.name}归降，拜为${dest.id ? CITIES_BY_ID[dest.id].name : ''}驻将。`);
  } else {
    log(state, actorId, 'domestic', `${FACTIONS_BY_ID[actorId].name}遣使招降${officer.name}未果（成功率${Math.round(chance * 100)}%），其仍被羁押。`);
  }
}

function validateOfficerTroops(troops: Troops): void {
  for (const arm of ARMS) {
    if (!Number.isInteger(troops[arm]) || troops[arm] < 0) throw new CampaignRuleError('出征兵数须为非负整数');
  }
}

export function attackFoodCost(total: number): number {
  return Math.max(1, Math.ceil(total / 100));
}

/** Single source of truth for choosing a defending commander (and the top three defenders). */
export function commandScore(officerId: string): number {
  const s = OFFICER_DEFS[officerId]?.stats;
  return s ? s.lead + s.wu / 2 + s.zhi / 2 : -Infinity;
}

function startAttack(
  state: CampaignState, actorId: string,
  params: { fromCityId: string; toCityId: string; mainOfficerId: string; deputyIds: string[]; troops: Troops }
): void {
  const fac = state.factions[actorId];
  if (fac.edicts < 1) throw new CampaignRuleError('本月政令已用尽');
  const origin = requireOwnedCity(state, actorId, params.fromCityId);
  const target = state.cities[params.toCityId];
  if (!target) throw new CampaignRuleError('目标城不存在');
  if (target.ownerId === actorId) throw new CampaignRuleError('不能出征己方城池');
  if (!CITIES_BY_ID[origin.id].links.includes(target.id)) throw new CampaignRuleError('只能出征舆图上相邻的敌城');
  if (!target || !state.factions[target.ownerId]?.alive) throw new CampaignRuleError('目标势力已不存在');
  if (!params.mainOfficerId) throw new CampaignRuleError('必须任命主将');
  if (!Array.isArray(params.deputyIds) || params.deputyIds.length > 2) throw new CampaignRuleError('副将最多两名');
  const selected = [params.mainOfficerId, ...params.deputyIds];
  if (new Set(selected).size !== selected.length) throw new CampaignRuleError('主将与副将不能重复');
  for (const id of selected) requireOfficerAt(state, actorId, origin.id, id);
  if (activeOfficers(state, actorId, origin.id).length - selected.length < 1) throw new CampaignRuleError('出征后本城须至少留一名武将');
  validateOfficerTroops(params.troops);
  const total = troopsTotal(params.troops);
  if (total < 1 || total > 10000) throw new CampaignRuleError('出征总兵须为1至10000人');
  if (troopCards(params.troops).length > 20) throw new CampaignRuleError('该兵种结构会生成超过20张兵力牌，请微调各兵种出征数');
  for (const arm of ARMS) if (params.troops[arm] > origin.troops[arm]) throw new CampaignRuleError(`${ARM_LABEL[arm]}出征数超过本城驻军`);
  const foodCost = attackFoodCost(total);
  if (fac.food < foodCost) throw new CampaignRuleError(`粮草不足，出征需${foodCost}粮`);
  const defendersAll = activeOfficers(state, target.ownerId, target.id);
  if (!defendersAll.length) throw new CampaignRuleError('目标城无守将，无法组成守军');
  const rankedDefenders = [...defendersAll].sort((a, b) => {
    return commandScore(b.id) - commandScore(a.id) || a.id.localeCompare(b.id);
  });
  const defCommander = rankedDefenders[0];
  const defDeputies = rankedDefenders.slice(1, 3).map((o) => o.id);
  const defenderInitial = cloneTroops(target.troops);
  const attackerInitial = cloneTroops(params.troops);
  // Pay and dispatch atomically after all validation.
  fac.edicts -= 1;
  fac.food -= foodCost;
  for (const arm of ARMS) origin.troops[arm] -= params.troops[arm];
  for (const id of selected) { state.officers[id].cityId = null; }
  const battleId = state.nextBattleId++;
  const attackerSeed: BattleSideSeed = { factionId: actorId, commanderId: params.mainOfficerId, deputyIds: params.deputyIds, troops: attackerInitial, training: origin.training };
  const defenderSeed: BattleSideSeed = { factionId: target.ownerId, commanderId: defCommander.id, deputyIds: defDeputies, troops: defenderInitial, training: target.training, defense: target.defense };
  const battle = createBattle(state, {
    id: battleId, attacker: attackerSeed, defender: defenderSeed,
    originCityId: origin.id, targetCityId: target.id, targetCityName: CITIES_BY_ID[target.id].name,
    terrain: CITIES_BY_ID[target.id].terrain, weather: state.weather
  });
  state.siege = {
    battle, attackerOriginId: origin.id, targetCityId: target.id,
    attackerOfficerIds: selected, defenderOfficerIds: [defCommander.id, ...defDeputies],
    initialAttacker: attackerInitial, initialDefender: defenderInitial
  };
  log(state, actorId, 'war', `${FACTIONS_BY_ID[actorId].name}以${OFFICER_DEFS[params.mainOfficerId].name}为将，率${total}人出征${target.id ? CITIES_BY_ID[target.id].name : ''}（守将${OFFICER_DEFS[defCommander.id].name}）。`);
}

function addTroopsToCity(city: CityState, incoming: Troops): Troops {
  const overflow = emptyTroops();
  for (const arm of ARMS) {
    const want = Math.max(0, incoming[arm]);
    let lo = 0; let hi = want;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const trial = cloneTroops(city.troops); trial[arm] += mid;
      if (troopsTotal(trial) <= CITY_TROOP_CAP && troopCards(trial).length <= 20) lo = mid;
      else hi = mid - 1;
    }
    city.troops[arm] += lo;
    overflow[arm] = want - lo;
  }
  return overflow;
}

function retreatRoute(state: CampaignState, loserId: string, battleCityId: string): { cityId: string; distance: number; hostile: number } | null {
  const own = new Set(ownedCities(state, loserId).filter((c) => c.id !== battleCityId).map((c) => c.id));
  if (own.size === 0) return null;
  // Dijkstra with lexicographic cost (hops, hostile intermediate nodes).
  const best = new Map<string, { d: number; h: number }>();
  best.set(battleCityId, { d: 0, h: 0 });
  const queue: Array<{ id: string; d: number; h: number }> = [{ id: battleCityId, d: 0, h: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.d - b.d || a.h - b.h || a.id.localeCompare(b.id));
    const cur = queue.shift()!;
    const known = best.get(cur.id);
    if (known && (cur.d > known.d || cur.h > known.h)) continue;
    for (const nb of CITIES_BY_ID[cur.id].links) {
      const nd = cur.d + 1;
      const nh = cur.h + (own.has(nb) ? 0 : 1);
      const prev = best.get(nb);
      if (!prev || nd < prev.d || (nd === prev.d && nh < prev.h)) {
        best.set(nb, { d: nd, h: nh });
        queue.push({ id: nb, d: nd, h: nh });
      }
    }
  }
  const candidates = [...own].map((id) => ({ id, ...(best.get(id) ?? { d: Infinity, h: Infinity }) })).filter((x) => Number.isFinite(x.d));
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.d - b.d || a.h - b.h || a.id.localeCompare(b.id));
  const c = candidates[0];
  return { cityId: c.id, distance: c.d, hostile: c.h };
}

export function captureProbability(wu: number, remaining: number, ratio: number, distance: number, hostile: number): number {
  const z = 0.15 - 0.035 * (wu - 50) + 0.00045 * (2500 - remaining) + 0.9 * (0.5 - ratio) + 0.28 * (distance - 1) + 0.35 * hostile;
  return Math.max(0.05, Math.min(0.95, 1 / (1 + Math.exp(-z))));
}

export interface DefeatResult {
  outcome: 'captured' | 'retreated' | 'gone';
  officerIds: string[];
  remaining: number;
  chance?: number;
  roll?: number;
  retreatCityId?: string;
  distance?: number;
  hostile?: number;
}

function resolveDefeat(
  state: CampaignState, loserId: string, victorId: string, battleCityId: string,
  officerIds: string[], survivor: Troops, initial: Troops
): DefeatResult {
  const group = officerIds.filter((id) => state.officers[id]?.status === 'active');
  const remT = troopsTotal(survivor);
  const initT = troopsTotal(initial);
  const route = retreatRoute(state, loserId, battleCityId);
  if (!route) {
    for (const id of group) {
      const o = state.officers[id]; o.status = 'gone'; o.factionId = null; o.cityId = null; o.holderId = undefined;
    }
    log(state, loserId, 'result', `${FACTIONS_BY_ID[loserId].name}无路可退，${group.map((id) => OFFICER_DEFS[id].name).join('、') || '败将'}下野离场，余兵星散。`);
    return { outcome: 'gone', officerIds: group, remaining: remT };
  }
  const wu = group.length ? Math.max(...group.map((id) => OFFICER_DEFS[id].stats.wu)) : 0;
  const ratio = initT > 0 ? remT / initT : 0;
  const chance = captureProbability(wu, remT, ratio, route.distance, route.hostile);
  const roll = nextRandom(state);
  const captured = roll < chance;
  if (captured) {
    const facV = state.factions[victorId];
    for (const arm of ARMS) facV.reserve[arm] += survivor[arm];
    for (const id of group) {
      const o = state.officers[id]; o.status = 'prisoner'; o.holderId = victorId; o.factionId = null; o.cityId = null; o.capturedFrom = loserId;
    }
    log(state, victorId, 'result', `${group.map((id) => OFFICER_DEFS[id].name).join('、') || '败将'}突围失败被俘；余兵${remT}人编入${FACTIONS_BY_ID[victorId].name}预备兵池。`);
    return { outcome: 'captured', officerIds: group, remaining: remT, chance, roll, distance: route.distance, hostile: route.hostile };
  }
  const dest = state.cities[route.cityId];
  for (const id of group) {
    const o = state.officers[id]; o.status = 'active'; o.factionId = loserId; o.cityId = route.cityId; o.holderId = undefined;
  }
  const overflow = addTroopsToCity(dest, survivor);
  const facL = state.factions[loserId];
  for (const arm of ARMS) facL.reserve[arm] += overflow[arm];
  log(state, loserId, 'result', `${group.map((id) => OFFICER_DEFS[id].name).join('、') || '败将'}率余兵${remT}人撤回${CITIES_BY_ID[route.cityId].name}。`);
  return { outcome: 'retreated', officerIds: group, remaining: remT, chance, roll, retreatCityId: route.cityId, distance: route.distance, hostile: route.hostile };
}

export function publicBattleSide(battle: BattleState, factionId: string): Side | null {
  if (battle.attackerFactionId === factionId) return 0;
  if (battle.defenderFactionId === factionId) return 1;
  return null;
}

/** Resolve a completed battle into strategic outcomes. Clears siege; does not run AI. */
export function finalizeSiege(state: CampaignState): BattleReport {
  const ctx = state.siege;
  if (!ctx) throw new CampaignRuleError('当前没有进行中的战斗');
  const battle = ctx.battle;
  if (!battle.settled || battle.winner === null) throw new CampaignRuleError('战斗尚未结束');
  const atkId = battle.attackerFactionId;
  const defId = battle.defenderFactionId;
  const atkFac = state.factions[atkId];
  const defFac = state.factions[defId];
  const target = state.cities[ctx.targetCityId];
  const p0 = sidePower(battle, 0);
  const p1 = sidePower(battle, 1);
  const s0 = survivorsOf(battle, 0);
  const s1 = survivorsOf(battle, 1);
  const winnerKind: BattleReport['winner'] = battle.winner === 'draw' ? 'draw' : battle.winner === 0 ? 'attacker' : 'defender';
  const details: string[] = [];
  let capturedIds: string[] = [];
  let retreatedIds: string[] = [];
  let goneIds: string[] = [];
  let retreatCityId: string | undefined;

  if (battle.winner === 'draw') {
    for (const id of ctx.attackerOfficerIds) { const o = state.officers[id]; o.cityId = ctx.attackerOriginId; o.factionId = atkId; o.status = 'active'; }
    addTroopsToCity(state.cities[ctx.attackerOriginId], s0);
    target.troops = cloneTroops(s1);
    details.push('势均力敌，双方鸣金。攻方余部退回出发城，守方保住城池；不触发战败处置。');
  } else if (battle.winner === 0) {
    // Defender loses the city and faces one group fate.
    const allDefenders = activeOfficers(state, defId, target.id).map((o) => o.id);
    const disp = resolveDefeat(state, defId, atkId, target.id, allDefenders, s1, ctx.initialDefender);
    capturedIds = disp.outcome === 'captured' ? disp.officerIds : [];
    retreatedIds = disp.outcome === 'retreated' ? disp.officerIds : [];
    goneIds = disp.outcome === 'gone' ? disp.officerIds : [];
    retreatCityId = disp.retreatCityId;
    details.push(`守军${disp.outcome === 'captured' ? '突围失败，守将被俘，余兵归入胜方预备兵池' : disp.outcome === 'retreated' ? `成功撤离至${CITIES_BY_ID[disp.retreatCityId!]?.name ?? disp.retreatCityId}` : '无路可退，武将下野、余兵散失'}。（被俘率${disp.chance !== undefined ? Math.round(disp.chance * 100) + '%' : '—'}）`);
    target.ownerId = atkId;
    target.defense = Math.max(0, target.defense - 15);
    target.order = Math.max(10, target.order - 20);
    target.troops = cloneTroops(s0);
    for (const id of ctx.attackerOfficerIds) { const o = state.officers[id]; o.status = 'active'; o.factionId = atkId; o.cityId = target.id; o.cityId = target.id; }
    details.push(`${FACTIONS_BY_ID[atkId].name}攻克${CITIES_BY_ID[target.id].name}，城防−15、民心−20；攻方余部入城。`);
    if (!ownedCities(state, defId).length && defFac.alive) {
      defFac.alive = false;
      details.push(`${FACTIONS_BY_ID[defId].name}失去全部城池，灭亡。`);
      for (const o of Object.values(state.officers)) if (o.status === 'prisoner' && o.holderId === defId) o.holderId = atkId;
      log(state, defId, 'result', `${FACTIONS_BY_ID[defId].name}社稷倾覆，所拘俘虏转归${FACTIONS_BY_ID[atkId].name}。`);
    }
  } else {
    target.troops = cloneTroops(s1);
    const disp = resolveDefeat(state, atkId, defId, target.id, ctx.attackerOfficerIds, s0, ctx.initialAttacker);
    capturedIds = disp.outcome === 'captured' ? disp.officerIds : [];
    retreatedIds = disp.outcome === 'retreated' ? disp.officerIds : [];
    goneIds = disp.outcome === 'gone' ? disp.officerIds : [];
    retreatCityId = disp.retreatCityId;
    details.push(`守军击退进攻，${CITIES_BY_ID[target.id].name}城仍属${FACTIONS_BY_ID[defId].name}。`);
    details.push(`攻方${disp.outcome === 'captured' ? '突围失败，武将被俘，余兵转入守方预备兵池' : disp.outcome === 'retreated' ? `成功撤回${CITIES_BY_ID[disp.retreatCityId!]?.name ?? disp.retreatCityId}` : '无路可退，武将下野、余兵散失'}。（被俘率${disp.chance !== undefined ? Math.round(disp.chance * 100) + '%' : '—'}）`);
  }

  const summary = battle.winner === 'draw'
    ? `${FACTIONS_BY_ID[atkId].name}与${FACTIONS_BY_ID[defId].name}战平，${CITIES_BY_ID[target.id].name}未易主`
    : battle.winner === 0
      ? `${FACTIONS_BY_ID[atkId].name}攻克${CITIES_BY_ID[target.id].name}，${FACTIONS_BY_ID[defId].name}战败`
      : `${FACTIONS_BY_ID[defId].name}守住${CITIES_BY_ID[target.id].name}，${FACTIONS_BY_ID[atkId].name}战败`;
  const report: BattleReport = {
    id: battle.id, attackerName: FACTIONS_BY_ID[atkId].name, defenderName: FACTIONS_BY_ID[defId].name,
    targetName: CITIES_BY_ID[target.id].name, attackerPower: p0, defenderPower: p1, winner: winnerKind,
    attackerSurvivors: s0, defenderSurvivors: s1, attackerInitial: cloneTroops(ctx.initialAttacker), defenderInitial: cloneTroops(ctx.initialDefender),
    capturedOfficerIds: capturedIds, retreatedOfficerIds: retreatedIds, goneOfficerIds: goneIds, retreatCityId,
    cityCaptured: battle.winner === 0, summary, details
  };
  state.lastReport = report;
  state.siege = null;
  log(state, undefined, 'result', `${CITIES_BY_ID[target.id].name}之战：${summary}。`);
  evaluateOutcome(state);
  return report;
}

export function evaluateOutcome(state: CampaignState): void {
  if (state.outcome !== 'playing') return;
  const player = state.playerFactionId;
  const playerCities = ownedCities(state, player).length;
  if (playerCities === 0 || !state.factions[player].alive) {
    state.outcome = 'defeat'; state.roundPhase = 'gameover';
    log(state, player, 'system', `${FACTIONS_BY_ID[player].name}已无立锥之地，逐鹿失败。`);
    return;
  }
  const rivals = FACTIONS.filter((f) => f.id !== player && state.factions[f.id].alive && ownedCities(state, f.id).length > 0);
  if (rivals.length === 0) {
    state.outcome = 'victory'; state.roundPhase = 'gameover';
    log(state, player, 'system', `${FACTIONS_BY_ID[player].name}扫平群雄，一统九州！`);
  }
}

export function forecastMonth(state: CampaignState, factionId: string): { goldIncome: number; foodIncome: number; salaries: number; foodUpkeep: number; netGold: number; netFood: number } {
  const fac = state.factions[factionId];
  let goldIncome = 0; let foodIncome = 0; let troops = troopsTotal(fac.reserve);
  for (const c of ownedCities(state, factionId)) {
    goldIncome += Math.round((c.population / 10000) * (c.commerce * 0.8 + c.order * 0.2) * 0.45);
    foodIncome += Math.round((c.population / 10000) * c.agri * 1.05 + c.order * 0.35);
    troops += troopsTotal(c.troops);
  }
  const salaries = activeOfficers(state, factionId).length * OFFICER_SALARY;
  const foodUpkeep = Math.ceil(troops / 15);
  return { goldIncome, foodIncome, salaries, foodUpkeep, netGold: goldIncome - salaries, netFood: foodIncome - foodUpkeep };
}

function endMonth(state: CampaignState): void {
  for (const def of FACTIONS) {
    const fid = def.id;
    const fac = state.factions[fid];
    if (!fac.alive) continue;
    const fc = forecastMonth(state, fid);
    // Population grows on month's last beat; income uses the month's opening population.
    for (const city of ownedCities(state, fid)) {
      city.population = Math.min(200000, city.population + Math.round(city.population * (0.002 + city.order / 100000)));
    }
    fac.gold += fc.goldIncome;
    fac.food += fc.foodIncome;
    if (fac.gold < fc.salaries) {
      fac.gold = 0;
      for (const city of ownedCities(state, fid)) city.order = Math.max(0, city.order - 3);
      log(state, fid, 'system', `${def.name}府库不足以发足俸禄，军心浮动，各城民心−3。`);
    } else {
      fac.gold -= fc.salaries;
    }
    if (fac.food < fc.foodUpkeep) {
      fac.food = 0;
      for (const city of ownedCities(state, fid)) {
        city.order = Math.max(0, city.order - 2);
        for (const arm of ARMS) city.troops[arm] -= Math.min(city.troops[arm], Math.ceil(city.troops[arm] * 0.08));
      }
      log(state, fid, 'system', `${def.name}粮草不继，士兵逃散（各兵种−8%），各城民心−2。`);
    } else {
      fac.food -= fc.foodUpkeep;
    }
    fac.edicts = maxEdictsFor(ownedCities(state, fid).length);
    fac.attackedThisMonth = false;
  }
  state.month += 1;
  if (state.month > 12) { state.month = 1; state.year += 1; }
  state.weather = pickRandom(state, WEATHERS) ?? 'clear';
  state.roundPhase = 'player';
  state.aiCursor = 0;
  log(state, undefined, 'system', `—— ${state.year}年${state.month}月 · 天气：${WEATHER_LABEL[state.weather]} ——`);
}

/** Apply one strategic order from the human player. Automatically runs AI phase after END_TURN. */
export function applyCampaignAction(state: CampaignState, action: CampaignAction, nowIso?: string): void {
  if (state.outcome !== 'playing') throw new CampaignRuleError('本局已结束，请另立新档或读取其他存档');
  if (state.roundPhase !== 'player') throw new CampaignRuleError(state.siege ? '请先完成当前战斗' : '当前是电脑势力行动时间');
  if (state.siege) throw new CampaignRuleError('请先完成当前战斗');
  const actor = state.playerFactionId;
  if (action.type === 'END_TURN') {
    log(state, actor, 'system', `${FACTIONS_BY_ID[actor].name}结束本月政令，静候天下风云。`);
    state.roundPhase = 'ai';
    state.aiCursor = 0;
    runAiPhase(state);
  } else if (action.type === 'DEVELOP') doDevelop(state, actor, action);
  else if (action.type === 'RECRUIT') doRecruit(state, actor, action);
  else if (action.type === 'INTEGRATE') doIntegrate(state, actor, action);
  else if (action.type === 'RECRUIT_PRISONER') doRecruitPrisoner(state, actor, action);
  else if (action.type === 'ATTACK') {
    startAttack(state, actor, action);
    // If AI wins the opening initiative it takes its first normal action before handing control to the human.
    const opened = (state as CampaignState).siege;
    if (opened) {
      const b = opened.battle;
      autoAdvanceBattle(b, actor);
      if (b.settled) finalizeSiege(state);
    }
  }
  else throw new CampaignRuleError('未知的战略指令');
  if (nowIso) state.updatedAt = nowIso;
}

/** Apply human battle input and advance AI until next human decision point or settlement. */
export function applyPlayerBattleAction(state: CampaignState, action: BattleAction, nowIso?: string): void {
  const ctx = state.siege;
  if (!ctx || state.outcome !== 'playing') throw new CampaignRuleError('当前没有可由你操作的战斗');
  const battle = ctx.battle;
  const human = state.playerFactionId;
  const side = publicBattleSide(battle, human);
  if (side === null) throw new CampaignRuleError('这场战斗与你的势力无关');
  if (battle.settled) throw new CampaignRuleError('战斗已结束，等待战略结算');
  try {
    applyBattleAction(battle, side, action);
  } catch (e) {
    if (e instanceof BattleRuleError) throw new CampaignRuleError(e.message);
    throw e;
  }
  autoAdvanceBattle(battle, human);
  if (battle.settled) {
    finalizeSiege(state);
    if (nowIso) state.updatedAt = nowIso;
    if (state.outcome === 'playing' && state.roundPhase === 'ai') runAiPhase(state);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Computer grand strategy. These helpers act through the same validated rules.
// ─────────────────────────────────────────────────────────────────────────────

interface AiAttackPlan {
  type: 'ATTACK';
  fromCityId: string;
  toCityId: string;
  mainOfficerId: string;
  deputyIds: string[];
  troops: Troops;
}
type AiDecision = Exclude<CampaignAction, { type: 'END_TURN' | 'ATTACK' }> | AiAttackPlan | { type: 'AI_WAIT' };

function aiAvailableEdicts(state: CampaignState, fid: string): number {
  return state.factions[fid].edicts;
}

function bestDelegateAt(state: CampaignState, fid: string, cityId: string, stat: 'pol' | 'zhi' | 'lead' | 'cha'): OfficerState | null {
  const list = activeOfficers(state, fid, cityId);
  if (!list.length) return null;
  return [...list].sort((a, b) => OFFICER_DEFS[b.id].stats[stat] - OFFICER_DEFS[a.id].stats[stat] || a.id.localeCompare(b.id))[0];
}

function officerScoreForBattle(id: string): number {
  const s = OFFICER_DEFS[id].stats;
  return s.lead * 1.15 + s.wu * 0.65 + s.zhi * 0.8;
}

function chooseAiAttack(state: CampaignState, fid: string): AiAttackPlan | null {
  const fac = state.factions[fid];
  if (fac.attackedThisMonth || fac.edicts < 1) return null;
  let best: { plan: AiAttackPlan; score: number } | null = null;
  for (const origin of ownedCities(state, fid)) {
    const officers = activeOfficers(state, fid, origin.id).sort((a, b) => officerScoreForBattle(b.id) - officerScoreForBattle(a.id) || a.id.localeCompare(b.id));
    if (officers.length < 2) continue;
    const avail = origin.troops;
    const totalAvail = troopsTotal(avail);
    if (totalAvail < 1600) continue;
    const foodCostCheck = attackFoodCost(Math.min(10000, totalAvail));
    if (fac.food < foodCostCheck) continue;
    // Select up to three generals, always leaving at least one to hold the home city.
    const chosen = officers.slice(0, Math.min(3, officers.length - 1));
    for (const nb of CITIES_BY_ID[origin.id].links) {
      const target = state.cities[nb];
      if (!target || target.ownerId === fid || !state.factions[target.ownerId]?.alive) continue;
      // Keep a token garrison at home against opportunists; never empty the city of troops entirely.
      const keep = totalAvail >= 3500 ? 500 : 0;
      const sendable = Math.max(0, Math.min(10000, totalAvail - keep));
      if (sendable < 1200) continue;
      const planTroops = cloneTroops(avail);
      let over = troopsTotal(planTroops) - sendable;
      if (over > 0) {
        // Trim cavalry first (most expensive), then archers, then infantry.
        for (const arm of ['cav', 'arc', 'inf'] as Arm[]) {
          const take = Math.min(over, planTroops[arm]);
          planTroops[arm] -= take; over -= take;
          if (over <= 0) break;
        }
      }
      const totalPlan = troopsTotal(planTroops);
      if (totalPlan < 1200 || fac.food < attackFoodCost(totalPlan)) continue;
      if (troopCards(planTroops).length > 20) {
        // Trim whole batches/remainders from the expensive arms until the 20-card cap fits.
        for (const arm of ['cav', 'arc', 'inf'] as Arm[]) {
          while (troopCards(planTroops).length > 20 && planTroops[arm] > 0) {
            planTroops[arm] = Math.max(0, planTroops[arm] - Math.max(1, planTroops[arm] % 500 || 100));
          }
          if (troopCards(planTroops).length <= 20) break;
        }
      }
      if (troopCards(planTroops).length > 20 || troopsTotal(planTroops) < 1200) continue;
      const defOff = activeOfficers(state, target.ownerId, target.id)
        .sort((a, b) => officerScoreForBattle(b.id) - officerScoreForBattle(a.id));
      const defCombat = defOff.slice(0, 3);
      const defTroops = troopsTotal(target.troops);
      const terrain = TERRAIN_RULES[CITIES_BY_ID[target.id].terrain].arms;
      const atkPower = totalPlan * (0.55 * terrain.inf + 0.25 * terrain.arc + 0.2 * terrain.cav) * (1 + origin.training / 500);
      const defPower = defTroops * (0.55 * terrain.inf + 0.25 * terrain.arc + 0.2 * terrain.cav) * (1 + target.training / 500) * (1 + target.defense / 1000);
      const atkGen = chosen.reduce((n, o) => n + officerScoreForBattle(o.id), 0) / Math.max(1, chosen.length);
      const defGen = defCombat.reduce((n, o) => n + officerScoreForBattle(o.id), 0) / Math.max(1, defCombat.length);
      const generalEdge = (atkGen - defGen) / 220; // roughly -0.3..0.5
      if (defPower <= 0) { /* open city */ }
      const ratio = atkPower / Math.max(1, defPower) + generalEdge;
      // AI only risks an attack when it has a credible edge; a little seeded variation avoids identical play.
      // Deterministic tie-break (read-only hash of seed and border); does not consume campaign RNG.
      const edgeKey = `${origin.id}>${target.id}`;
      let hash = (state.rngState ^ 0x51ed270b) >>> 0;
      for (let k = 0; k < edgeKey.length; k++) hash = Math.imul(hash ^ edgeKey.charCodeAt(k), 0x01000193) >>> 0;
      const jitter = (hash % 1000) / 5000;
      const threshold = 1.03 + jitter;
      const score = ratio - threshold;
      if (ratio >= threshold && (!best || score > best.score)) {
        best = { plan: { type: 'ATTACK', fromCityId: origin.id, toCityId: target.id, mainOfficerId: chosen[0].id, deputyIds: chosen.slice(1).map((o) => o.id), troops: planTroops }, score };
      }
    }
  }
  return best?.plan ?? null;
}

function chooseAiDecision(state: CampaignState, fid: string): AiDecision {
  const fac = state.factions[fid];
  const fc = forecastMonth(state, fid);
  const cities = ownedCities(state, fid);
  const troops = ownedCities(state, fid).reduce((n, c) => n + troopsTotal(c.troops), 0) + troopsTotal(fac.reserve);
  // 1. A prisoner worth trying for, while still keeping reserves for salaries.
  const prisoners = prisonersHeldBy(state, fid);
  if (prisoners.length && fac.gold >= PRISONER_RECRUIT_COST + OFFICER_SALARY * 2) {
    const bestPrisoner = [...prisoners].sort((a, b) => prisonerRecruitChance(state, fid, b.id) - prisonerRecruitChance(state, fid, a.id) || a.id.localeCompare(b.id))[0];
    if (prisonerRecruitChance(state, fid, bestPrisoner.id) >= 0.22) return { type: 'RECRUIT_PRISONER', prisonerId: bestPrisoner.id };
  }
  // 2. Integrate captured reserves into threatened/under-strength cities.
  if (troopsTotal(fac.reserve) > 0) {
    const target = [...cities].sort((a, b) => troopsTotal(a.troops) - troopsTotal(b.troops) || a.id.localeCompare(b.id))[0];
    const amounts = emptyTroops();
    const trial = cloneTroops(target.troops);
    for (const arm of ARMS) {
      // Largest amount of this arm that still satisfies BOTH 10,000 men and 20-card remainder caps.
      let lo = 0; let hi = fac.reserve[arm];
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const candidate = cloneTroops(trial); candidate[arm] += mid;
        if (troopsTotal(candidate) <= CITY_TROOP_CAP && troopCards(candidate).length <= 20) lo = mid;
        else hi = mid - 1;
      }
      amounts[arm] = lo;
      trial[arm] += lo;
    }
    if (troopsTotal(amounts) > 0) return { type: 'INTEGRATE', cityId: target.id, amounts };
  }
  // 3. Try a credible offensive before spending all resources on domestic improvements.
  const attack = chooseAiAttack(state, fid);
  if (attack) return attack;
  // Maintain enough gold to pay the coming month's salaries before spending on expansion.
  const safeGold = fac.gold - Math.max(100, OFFICER_SALARY * activeOfficers(state, fid).length - fc.goldIncome);
  // 4. Recruit toward a holding-scaled army. Try each city/arm so the 20-card cap cannot dead-lock AI orders.
  const desiredTroops = cities.length * 5400;
  if (troops < desiredTroops) {
    const cityOrder = [...cities]
      .filter((c) => c.population >= RECRUIT_BATCH && troopsTotal(c.troops) <= CITY_TROOP_CAP - RECRUIT_BATCH)
      .sort((a, b) => troopsTotal(a.troops) - troopsTotal(b.troops) || a.id.localeCompare(b.id));
    for (const city of cityOrder) {
      const terrainWeights = TERRAIN_RULES[CITIES_BY_ID[city.id].terrain].arms;
      const options: Array<{ arm: Arm; cost: number; value: number }> = [
        { arm: 'cav', cost: RECRUIT_COST.cav, value: terrainWeights.cav * 1.2 },
        { arm: 'arc', cost: RECRUIT_COST.arc, value: terrainWeights.arc * 1.1 },
        { arm: 'inf', cost: RECRUIT_COST.inf, value: terrainWeights.inf * 1.0 }
      ];
      options.sort((a, b) => b.value / b.cost - a.value / a.cost);
      for (const pick of options) {
        if (fac.gold - pick.cost < OFFICER_SALARY * 4 || safeGold < pick.cost) continue;
        const trial = cloneTroops(city.troops); trial[pick.arm] += RECRUIT_BATCH;
        if (troopCards(trial).length > 20) continue;
        return { type: 'RECRUIT', cityId: city.id, arm: pick.arm };
      }
    }
  }
  // 5. Emergency training when low-training troops exist and food can cover both upkeep and drilling.
  if (fac.food > fc.foodUpkeep + 180) {
    const weakTraining = [...cities].filter((c) => c.training < 55 && troopsTotal(c.troops) >= 1500).sort((a, b) => a.training - b.training)[0];
    if (weakTraining) {
      const off = bestDelegateAt(state, fid, weakTraining.id, 'lead');
      if (off) return { type: 'DEVELOP', cityId: weakTraining.id, stat: 'training', officerId: off.id };
    }
  }
  // 6. Safe economic development: keep enough gold to pay at least the coming month's salaries.
  const priorities: Array<{ stat: 'order' | 'agri' | 'commerce' | 'defense'; cost: number; statKey: 'pol' | 'zhi' | 'lead' | 'cha'; targetBelow: (c: CityState) => boolean; weight: (c: CityState) => number }> = [
    { stat: 'order', cost: 60, statKey: 'cha', targetBelow: (c) => c.order < 62, weight: (c) => (100 - c.order) * 1.25 },
    { stat: 'agri', cost: 80, statKey: 'pol', targetBelow: (c) => c.agri < 78, weight: (c) => (100 - c.agri) * 1.15 },
    { stat: 'commerce', cost: 90, statKey: 'zhi', targetBelow: (c) => c.commerce < 78, weight: (c) => (100 - c.commerce) * 1.05 },
    { stat: 'defense', cost: 100, statKey: 'lead', targetBelow: (c) => c.defense < 68, weight: (c) => (100 - c.defense) * 0.8 }
  ];
  for (const p of priorities) {
    if (safeGold < p.cost) continue;
    const candidates = cities.filter((c) => p.targetBelow(c) && activeOfficers(state, fid, c.id).length > 0);
    if (!candidates.length) continue;
    // Favor whichever development gives the best marginal return per coin, with a little need weighting.
    candidates.sort((a, b) => p.weight(b) - p.weight(a) || a.id.localeCompare(b.id));
    const city = candidates[0];
    const off = bestDelegateAt(state, fid, city.id, p.statKey);
    if (off) return { type: 'DEVELOP', cityId: city.id, stat: p.stat, officerId: off.id };
  }
  // 7. Fallback: strengthen any sub-100 economic stat if affordable, else wait.
  for (const c of [...cities].sort((a, b) => (a.agri + a.commerce + a.defense + a.order) - (b.agri + b.commerce + b.defense + b.order))) {
    if (activeOfficers(state, fid, c.id).length === 0) continue;
    if (c.order < 96 && safeGold >= 60) { const off = bestDelegateAt(state, fid, c.id, 'cha'); if (off) return { type: 'DEVELOP', cityId: c.id, stat: 'order', officerId: off.id }; }
    if (c.agri < 96 && safeGold >= 80) { const off = bestDelegateAt(state, fid, c.id, 'pol'); if (off) return { type: 'DEVELOP', cityId: c.id, stat: 'agri', officerId: off.id }; }
    if (c.commerce < 96 && safeGold >= 90) { const off = bestDelegateAt(state, fid, c.id, 'zhi'); if (off) return { type: 'DEVELOP', cityId: c.id, stat: 'commerce', officerId: off.id }; }
    if (c.defense < 90 && safeGold >= 100) { const off = bestDelegateAt(state, fid, c.id, 'lead'); if (off) return { type: 'DEVELOP', cityId: c.id, stat: 'defense', officerId: off.id }; }
  }
  return { type: 'AI_WAIT' };
}

function executeAiDecision(state: CampaignState, fid: string, d: AiDecision): 'ok' | 'wait' | 'battle' {
  if (d.type === 'AI_WAIT') return 'wait';
  const fac = state.factions[fid];
  if (d.type === 'ATTACK') {
    try {
      startAttack(state, fid, d);
      fac.attackedThisMonth = true;
      return 'battle';
    } catch {
      return 'wait';
    }
  }
  try {
    if (d.type === 'DEVELOP') doDevelop(state, fid, d);
    else if (d.type === 'RECRUIT') doRecruit(state, fid, d);
    else if (d.type === 'INTEGRATE') doIntegrate(state, fid, d);
    else if (d.type === 'RECRUIT_PRISONER') doRecruitPrisoner(state, fid, d);
    return 'ok';
  } catch (e) {
    // If an order became invalid (resource/cap), forgo it rather than looping; leave an audit trail.
    log(state, fid, 'system', `${FACTIONS_BY_ID[fid].name}的${d.type === 'DEVELOP' ? '内政' : d.type === 'RECRUIT' ? '征兵' : d.type === 'INTEGRATE' ? '整编' : '招降'}指令未能执行：${e instanceof Error ? e.message : '条件不足'}。`);
    fac.edicts = Math.max(0, fac.edicts - 1);
    return 'ok';
  }
}

/** Advance all AI factions in order until the human is needed or the month closes. */
export function runAiPhase(state: CampaignState): void {
  let guard = 0;
  while (state.outcome === 'playing' && state.roundPhase === 'ai' && !state.siege) {
    if (guard++ > 1600) throw new Error('AI 战略阶段超过安全步数');
    while (state.aiCursor < FACTIONS.length) {
      const fid = FACTIONS[state.aiCursor].id;
      if (state.factions[fid].alive && state.factions[fid].edicts > 0) break;
      state.aiCursor += 1;
    }
    if (state.aiCursor >= FACTIONS.length) { endMonth(state); return; }
    const fid = FACTIONS[state.aiCursor].id;
    if (fid === state.playerFactionId) { state.aiCursor += 1; continue; }
    const fac = state.factions[fid];
    const decision = chooseAiDecision(state, fid);
    if (decision.type === 'AI_WAIT') {
      fac.edicts = 0;
      state.aiCursor += 1;
      continue;
    }
    const result = executeAiDecision(state, fid, decision);
    if (result === 'wait') {
      // An estimated attack failed final validation. Mark it spent on the real state so the next
      // iteration chooses a different order instead of deterministically retrying the same attack.
      fac.attackedThisMonth = true;
      continue;
    }
    const openedSiege = result === 'battle' ? (state as CampaignState).siege : null;
    if (openedSiege) {
      const battle = openedSiege.battle;
      const humanSide = publicBattleSide(battle, state.playerFactionId);
      if (humanSide !== null) {
        // If the AI attacker wins initiative, let it take its opening action(s) before showing the battle.
        autoAdvanceBattle(battle, state.playerFactionId);
        if (battle.settled) {
          finalizeSiege(state);
          if (state.outcome !== 'playing') return;
          continue;
        }
        log(state, fid, 'war', `${FACTIONS_BY_ID[fid].name}的攻势波及你的疆土，请亲自指挥${humanSide === 1 ? '守城' : '迎敌'}！`);
        return;
      }
      autoAdvanceBattle(battle, null);
      finalizeSiege(state);
      if (state.outcome !== 'playing') return;
      // Continue the same faction's remaining orders after the AI-vs-AI result.
      continue;
    }
    if (result === 'ok' && fac.edicts <= 0) state.aiCursor += 1;
  }
}
