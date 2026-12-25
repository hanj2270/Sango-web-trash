import { BASE_POWER, CARD_NAME } from './cards';
import { getCardDef } from './catalog';
import { buildBattleCards } from './deck';
import { nextUint32, pickRandom, randomInt, shuffle, type RngCarrier } from './rng';
import { ARMS, type Arm, type BattleAction, type BattleLogEntry, type BattleSide, type BattleState, type BattleUnit, type CardDef, type CardInstance, type EffectSpec, type Side, type Target, type Troops, type Weather } from './types';
import { ARMS as ARM_LIST } from './types';
import { TERRAIN_RULES, WEATHER_RULES, WEATHERS, FACTIONS_BY_ID, ARM_LABEL } from './world';

export class BattleRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BattleRuleError';
  }
}

export function emptyTroops(): Troops {
  return { inf: 0, arc: 0, cav: 0 };
}

export function cloneTroops(t: Troops): Troops {
  return { inf: t.inf, arc: t.arc, cav: t.cav };
}

export function roundTenth(n: number): number {
  return Math.round((n + 1e-10) * 10) / 10;
}

function sideName(battle: Pick<BattleState, 'sides'>, side: Side): string {
  const fid = battle.sides[side]?.factionId;
  return fid ? (FACTIONS_BY_ID[fid]?.name ?? fid) : side === 0 ? '攻方' : '守方';
}

function log(battle: BattleState, side: Side | undefined, kind: BattleLogEntry['kind'], text: string): void {
  battle.log.push({ seq: battle.nextLogSeq++, side, kind, text });
  if (battle.log.length > 220) battle.log.splice(0, battle.log.length - 220);
}

/** Effective power: base × men/max → terrain → weather → pct buffs & side modifiers → flat bonus. */
export function unitPower(battle: BattleState, unit: BattleUnit): number {
  const side = battle.sides[unit.owner];
  const raw = BASE_POWER[unit.arm] * (unit.men / unit.maxMen);
  const env = raw * TERRAIN_RULES[battle.terrain].arms[unit.arm] * WEATHER_RULES[battle.weather].arms[unit.arm];
  const trainingMult = 1 + side.training / 500;
  const defenseMult = unit.owner === 1 ? 1 + side.defense / 1000 : 1;
  const value = env * (1 + unit.pctBonus) * trainingMult * defenseMult + unit.flatBonus;
  return Math.max(0, roundTenth(value));
}

export function sidePower(battle: BattleState, side: Side): number {
  const sum = battle.units.filter((u) => u.owner === side).reduce((n, u) => n + unitPower(battle, u), 0);
  return roundTenth(sum);
}

export function survivorsOf(battle: BattleState, side: Side): Troops {
  const init = battle.initialTroops[side];
  const loss = battle.sides[side].loss;
  return {
    inf: Math.max(0, init.inf - loss.inf),
    arc: Math.max(0, init.arc - loss.arc),
    cav: Math.max(0, init.cav - loss.cav)
  };
}

export interface BattleSideSeed {
  factionId: string;
  commanderId: string;
  deputyIds: string[];
  troops: Troops;
  training: number;
  defense?: number;
}

export interface CreateBattleArgs {
  id: number;
  attacker: BattleSideSeed;
  defender: BattleSideSeed;
  originCityId: string;
  targetCityId: string;
  targetCityName: string;
  terrain: BattleState['terrain'];
  weather: Weather;
}

export function drawCardsRaw(battle: BattleState, side: Side, count: number): string[] {
  const bs = battle.sides[side];
  const drawn: string[] = [];
  for (let i = 0; i < count; i++) {
    const iid = bs.deck.pop();
    if (!iid) break;
    drawn.push(iid);
    if (bs.hand.length >= 8) bs.discard.push(iid);
    else bs.hand.push(iid);
  }
  return drawn;
}

function logDraw(battle: BattleState, side: Side, drawn: string[]): void {
  if (drawn.length === 0) log(battle, side, 'draw', `${sideName(battle, side)}牌库已空，无牌可抽。`);
  else log(battle, side, 'draw', `${sideName(battle, side)}抽取了${drawn.length}张牌。`);
}

export function createBattle(carrier: RngCarrier, args: CreateBattleArgs): BattleState {
  const seed = nextUint32(carrier);
  const makeSide = (side: Side, data: BattleSideSeed, prefix: string): BattleSide => {
    const deputyIds = data.deputyIds.slice(0, 2);
    const cards = buildBattleCards(side, `${prefix}${args.id}`, data.factionId, data.commanderId, deputyIds, data.troops);
    for (const c of cards) cardMap[c.iid] = c;
    const deck = shuffle(battle as unknown as RngCarrier, cards.filter((c) => c.owner === side).map((c) => c.iid));
    return {
      factionId: data.factionId,
      commanderId: data.commanderId,
      officerIds: [data.commanderId, ...deputyIds],
      hand: [],
      deck,
      discard: [],
      passed: false,
      locks: [],
      loss: emptyTroops(),
      training: Math.max(0, Math.min(100, data.training)),
      defense: side === 1 ? Math.max(0, Math.min(100, data.defense ?? 0)) : 0
    };
  };
  const cardMap: Record<string, CardInstance> = {};
  const battle = {
    id: args.id,
    rngState: seed >>> 0,
    attackerFactionId: args.attacker.factionId,
    defenderFactionId: args.defender.factionId,
    originCityId: args.originCityId,
    targetCityId: args.targetCityId,
    targetCityName: args.targetCityName,
    terrain: args.terrain,
    weather: args.weather,
    initialTroops: [cloneTroops(args.attacker.troops), cloneTroops(args.defender.troops)] as [Troops, Troops],
    cards: cardMap,
    units: [] as BattleUnit[],
    sides: [] as unknown as [BattleSide, BattleSide],
    activeSide: 0 as Side,
    roundActions: 0,
    bonusDeploy: 0 as 0 | 1,
    response: null,
    pendingNormal: null,
    winner: null,
    settled: false,
    turnSerial: 0,
    nextLogSeq: 1,
    log: [] as BattleLogEntry[]
  } satisfies BattleState;
  battle.sides = [makeSide(0, args.attacker, 'a'), makeSide(1, args.defender, 'd')];
  const openingDraw = (side: Side) => {
    const bs = battle.sides[side];
    for (let i = 0; i < 6; i++) {
      const iid = bs.deck.pop();
      if (iid) bs.hand.push(iid);
    }
  };
  openingDraw(0);
  openingDraw(1);
  battle.activeSide = randomInt(battle, 2) as Side;
  log(battle, undefined, 'system', `【${args.targetCityName}之战】开始。地形「${TERRAIN_RULES[args.terrain].title}」，天气「${WEATHER_RULES[args.weather].title}」为双方共享。`);
  log(battle, battle.activeSide, 'system', `双方各起手6张；${sideName(battle, battle.activeSide)}获得先手。`);
  return battle;
}

type TargetMode = 'none' | 'ownUnit' | 'ownArm' | 'enemyUnit' | 'enemyArm' | 'enemyArmAny' | 'enemyHandArm' | 'weather';

function ownArmRestriction(kind: CardDef['target']): Arm | null {
  if (kind === 'ownInf') return 'inf';
  if (kind === 'ownArc') return 'arc';
  if (kind === 'ownCav') return 'cav';
  return null;
}

export function targetMode(def: CardDef): TargetMode {
  if (!def.target || def.target === 'none') return 'none';
  if (def.target === 'ownUnit' || def.target === 'ownInf' || def.target === 'ownArc' || def.target === 'ownCav') {
    return (def.effects ?? []).some((e) => e.type === 'rowBuff') ? 'ownArm' : 'ownUnit';
  }
  if (def.target === 'ownArm') return 'ownArm';
  if (def.target === 'enemyUnit') return 'enemyUnit';
  if (def.target === 'enemyArm') return 'enemyArm';
  if (def.target === 'enemyHandArm') return 'enemyHandArm';
  if (def.target === 'weather') return 'weather';
  return 'none';
}

function armRestrictionForMode(def: CardDef): Arm | null {
  return targetMode(def) === 'ownArm' || targetMode(def) === 'ownUnit' ? ownArmRestriction(def.target) : null;
}

export function hasRowLock(battle: BattleState, side: Side, arm: Arm): boolean {
  return battle.sides[side].locks.some((l) => l.arm === arm && l.life > 0);
}

function canDeployUnits(battle: BattleState, side: Side): boolean {
  return battle.sides[side].hand.some((iid) => {
    const inst = battle.cards[iid];
    return !!inst?.arm && !hasRowLock(battle, side, inst.arm);
  });
}

function noTargetIsPlayable(battle: BattleState, side: Side, def: CardDef): boolean {
  let useful = false;
  const own = battle.units.filter((u) => u.owner === side);
  const enemy = battle.units.filter((u) => u.owner === side ? false : u.owner === (1 - side));
  for (const eff of def.effects ?? []) {
    switch (eff.type) {
      case 'draw':
        if (battle.sides[side].deck.length > 0 && eff.value > 0) useful = true;
        break;
      case 'extraDeploy':
        if (canDeployUnits(battle, side)) useful = true;
        break;
      case 'forceDeployRandom':
        if (battle.sides[(1 - side) as Side].hand.some((iid) => !!battle.cards[iid]?.arm)) useful = true;
        break;
      case 'globalBuff': {
        const targets = eff.side === 'own' ? own : enemy;
        if (targets.length > 0) useful = true;
        break;
      }
      default:
        useful = true;
    }
  }
  return useful;
}

/** All target choices for a normal card definition. Empty means the card is not legally playable right now. */
export function targetOptions(battle: BattleState, side: Side, def: CardDef): Target[] {
  const other = (1 - side) as Side;
  const mode = targetMode(def);
  const restriction = armRestrictionForMode(def);
  const own = battle.units.filter((u) => u.owner === side && (!restriction || u.arm === restriction));
  const enemy = battle.units.filter((u) => u.owner === other);
  switch (mode) {
    case 'none':
      return noTargetIsPlayable(battle, side, def) ? [{ type: 'none' }] : [];
    case 'ownUnit':
      return own.map((u) => ({ type: 'unit', iid: u.iid }));
    case 'ownArm': {
      const arms = new Set(own.map((u) => u.arm));
      return [...arms].map((arm) => ({ type: 'arm', arm }));
    }
    case 'enemyUnit':
      return enemy.map((u) => ({ type: 'unit', iid: u.iid }));
    case 'enemyArm': {
      const isLock = (def.effects ?? []).some((e) => e.type === 'lockRow');
      if (isLock) {
        if (battle.sides[other].passed) return [];
        return ARM_LIST.map((arm) => ({ type: 'arm', arm }));
      }
      const arms = new Set(enemy.map((u) => u.arm));
      return [...arms].map((arm) => ({ type: 'arm', arm }));
    }
    case 'enemyArmAny':
      return ARM_LIST.map((arm) => ({ type: 'arm', arm }));
    case 'enemyHandArm': {
      const hasHandUnit = battle.sides[other].hand.some((iid) => !!battle.cards[iid]?.arm);
      return hasHandUnit ? ARM_LIST.map((arm) => ({ type: 'arm', arm })) : [];
    }
    case 'weather':
      return WEATHERS.filter((w) => w !== battle.weather).map((weather) => ({ type: 'weather', weather }));
    default:
      return [];
  }
}

export function normalizeTarget(target: Target | undefined): Target {
  if (!target) return { type: 'none' };
  if (target.type === 'unit') return { type: 'unit', iid: target.iid };
  if (target.type === 'arm') return { type: 'arm', arm: target.arm };
  if (target.type === 'weather') return { type: 'weather', weather: target.weather };
  return { type: 'none' };
}

export function sameTarget(a: Target, b: Target): boolean {
  return JSON.stringify(normalizeTarget(a)) === JSON.stringify(normalizeTarget(b));
}

export interface NormalPlay {
  cardIid: string;
  target: Target;
}

export function enumerateNormalPlays(battle: BattleState, side: Side): NormalPlay[] {
  if (battle.settled || battle.response || battle.winner !== null) return [];
  if (battle.activeSide !== side || battle.sides[side].passed) return [];
  const plays: NormalPlay[] = [];
  const hand = battle.sides[side].hand;
  if (battle.bonusDeploy > 0) {
    for (const iid of hand) {
      const inst = battle.cards[iid];
      if (inst?.arm && !hasRowLock(battle, side, inst.arm)) plays.push({ cardIid: iid, target: { type: 'none' } });
    }
    return plays;
  }
  for (const iid of hand) {
    const inst = battle.cards[iid];
    if (!inst) continue;
    const def = getCardDef(inst.defId);
    if (inst.arm) {
      if (!hasRowLock(battle, side, inst.arm)) plays.push({ cardIid: iid, target: { type: 'none' } });
      continue;
    }
    if (def.responseOnly) continue;
    for (const target of targetOptions(battle, side, def)) plays.push({ cardIid: iid, target });
  }
  return plays;
}

export function legalNormalCards(battle: BattleState, side: Side): string[] {
  return [...new Set(enumerateNormalPlays(battle, side).map((p) => p.cardIid))];
}

export function topStackEntry(battle: BattleState) {
  const rw = battle.response;
  return rw ? rw.stack[rw.stack.length - 1] : undefined;
}

export function eligibleResponses(battle: BattleState, side: Side): string[] {
  const rw = battle.response;
  if (!rw || battle.settled || battle.sides[side].passed || rw.priority !== side) return [];
  const top = topStackEntry(battle);
  if (!top || top.cancelled || top.owner === side) return [];
  return battle.sides[side].hand.filter((iid) => {
    const inst = battle.cards[iid];
    if (!inst) return false;
    const def = getCardDef(inst.defId);
    if (def.id === 'zhi_shipo') return !!top && getCardDef(top.defId).counterable === true && !getCardDef(top.defId).isCounter;
    if (def.id === 'zhi_fanjian') return !!top && getCardDef(top.defId).isCounter === true;
    return false;
  });
}

function removeFromHand(battle: BattleState, side: Side, iid: string): void {
  const hand = battle.sides[side].hand;
  const idx = hand.indexOf(iid);
  if (idx >= 0) hand.splice(idx, 1);
}

function spawnUnit(battle: BattleState, inst: CardInstance): BattleUnit {
  if (!inst.arm || !inst.maxMen) throw new BattleRuleError('该牌不是兵力牌');
  const def = getCardDef(inst.defId);
  const unit: BattleUnit = {
    iid: inst.iid,
    defId: inst.defId,
    owner: inst.owner,
    arm: inst.arm,
    name: def.name,
    men: inst.maxMen,
    maxMen: inst.maxMen,
    flatBonus: 0,
    pctBonus: 0,
    ward: 0
  };
  battle.units.push(unit);
  return unit;
}

function targetText(def: CardDef, target: Target | undefined): string {
  if (!target) return '';
  if (target.type === 'arm') return `（${ARM_LABEL[target.arm]}列）`;
  if (target.type === 'weather') return `（${WEATHER_RULES[target.weather].title}）`;
  return '';
}

function playNormal(battle: BattleState, side: Side, cardIid: string, requested?: Target): void {
  if (battle.settled || battle.winner !== null) throw new BattleRuleError('对局已结束');
  if (battle.response) throw new BattleRuleError('正在等待响应，只能打出反制牌或不响应');
  if (battle.activeSide !== side) throw new BattleRuleError('现在不是你的行动回合');
  if (battle.sides[side].passed) throw new BattleRuleError('鸣金后不能再出牌');
  const inst = battle.cards[cardIid];
  if (!inst || !battle.sides[side].hand.includes(cardIid)) throw new BattleRuleError('此牌不在你的手牌中');
  const def = getCardDef(inst.defId);
  if (battle.bonusDeploy > 0) {
    if (!inst.arm) throw new BattleRuleError('强行军的奖励行动只能额外部署一张兵力牌');
    if (hasRowLock(battle, side, inst.arm)) throw new BattleRuleError(`【${ARM_LABEL[inst.arm]}列】正被空营计封锁，不能部署`);
    removeFromHand(battle, side, cardIid);
    spawnUnit(battle, inst);
    log(battle, side, 'deploy', `${sideName(battle, side)}部署【${def.name}】${inst.maxMen}人至${ARM_LABEL[inst.arm]}列（强行军额外部署）。`);
    battle.bonusDeploy = 0;
    finishTurn(battle, side);
    return;
  }
  if (inst.arm) {
    if (hasRowLock(battle, side, inst.arm)) throw new BattleRuleError(`【${ARM_LABEL[inst.arm]}列】正被空营计封锁，不能部署`);
    removeFromHand(battle, side, cardIid);
    spawnUnit(battle, inst);
    log(battle, side, 'deploy', `${sideName(battle, side)}部署【${def.name}】${inst.maxMen}人至${ARM_LABEL[inst.arm]}列。`);
    completeNormalAction(battle, side, false);
    return;
  }
  // Tactic or signature.
  const options = targetOptions(battle, side, def);
  const chosen = options.find((o) => sameTarget(o, normalizeTarget(requested)));
  if (!chosen) throw new BattleRuleError(`【${def.name}】当前没有合法目标或时机未到`);
  removeFromHand(battle, side, cardIid);
  battle.sides[side].discard.push(cardIid);
  const kind: BattleLogEntry['kind'] = def.counterable ? 'zhi' : (def.kind === 'zhi' || def.kind === 'signature') ? 'zhi' : 'wu';
  log(battle, side, kind, `${sideName(battle, side)}打出【${def.name}】${targetText(def, chosen)}。`);
  if (def.counterable) {
    const entry = { cardIid, defId: def.id, owner: side, target: chosen, cancelled: false };
    battle.response = { stack: [entry], priority: (1 - side) as Side, consecutiveDeclines: 0, initiator: side };
    battle.pendingNormal = { side, cardIid };
    log(battle, side, 'system', `【${def.name}】等待响应。`);
    return;
  }
  const grantExtra = resolveEffects(battle, side, def, chosen);
  completeNormalAction(battle, side, grantExtra);
}

function resolveEffects(battle: BattleState, side: Side, def: CardDef, target: Target): boolean {
  let grantExtra = false;
  for (const eff of def.effects ?? []) {
    grantExtra = applyEffect(battle, side, eff, target) || grantExtra;
  }
  return grantExtra;
}

function applyEffect(battle: BattleState, side: Side, eff: EffectSpec, target: Target): boolean {
  const other = (1 - side) as Side;
  switch (eff.type) {
    case 'buff': {
      if (target.type !== 'unit') break;
      const u = battle.units.find((x) => x.iid === target.iid);
      if (u) {
        u.flatBonus += eff.flat ?? 0;
        u.pctBonus += eff.pct ?? 0;
        log(battle, side, eff.flat !== undefined && eff.flat < 0 ? 'zhi' : 'wu', `【${u.name}】${eff.flat !== undefined && eff.flat < 0 ? '受到削弱' : '得到强化'}${eff.flat ? `（${eff.flat > 0 ? '+' : ''}${eff.flat}战力）` : ''}${eff.pct ? `（${eff.pct > 0 ? '+' : ''}${Math.round(eff.pct * 100)}%战力）` : ''}。`);
      }
      break;
    }
    case 'rally': {
      if (target.type !== 'unit') break;
      const u = battle.units.find((x) => x.iid === target.iid);
      if (u) {
        const allies = battle.units.filter((x) => x.owner === u.owner && x.arm === u.arm && x.iid !== u.iid).length;
        u.flatBonus += allies;
        log(battle, u.owner, 'wu', `【${u.name}】协同${allies}名同列友军，获得+${allies}战力。`);
      }
      break;
    }
    case 'ward': {
      if (target.type !== 'unit') break;
      const u = battle.units.find((x) => x.iid === target.iid);
      if (u) {
        u.ward += eff.value;
        log(battle, side, 'wu', `【${u.name}】获得${eff.value}护盾。`);
      }
      break;
    }
    case 'heal': {
      if (target.type !== 'unit') break;
      const u = battle.units.find((x) => x.iid === target.iid);
      if (u) healUnit(battle, u, eff.value);
      break;
    }
    case 'damage': {
      if (target.type !== 'unit') break;
      const u = battle.units.find((x) => x.iid === target.iid);
      if (u) damageUnit(battle, side, u, eff.value);
      break;
    }
    case 'draw': {
      const drawn = drawCardsRaw(battle, side, eff.value);
      logDraw(battle, side, drawn);
      break;
    }
    case 'extraDeploy':
      return true;
    case 'globalBuff': {
      const targetSide = eff.side === 'own' ? side : other;
      for (const u of battle.units.filter((x) => x.owner === targetSide)) {
        u.flatBonus += eff.flat ?? 0;
        u.pctBonus += eff.pct ?? 0;
        u.ward += eff.ward ?? 0;
      }
      if (battle.units.some((x) => x.owner === targetSide)) {
        log(battle, side, eff.side === 'own' ? 'wu' : 'zhi', `${sideName(battle, targetSide)}全体${eff.side === 'own' ? '得到增益' : '受到削弱'}${eff.flat ? `（${eff.flat > 0 ? '+' : ''}${eff.flat}战力）` : ''}${eff.ward ? `（+${eff.ward}护盾）` : ''}${eff.pct ? `（${Math.round(eff.pct * 100)}%战力）` : ''}。`);
      }
      break;
    }
    case 'rowBuff': {
      if (target.type !== 'arm') break;
      const targets = battle.units.filter((u) => u.owner === side && u.arm === target.arm);
      for (const u of targets) {
        u.flatBonus += eff.flat ?? 0;
        u.pctBonus += eff.pct ?? 0;
        u.ward += eff.ward ?? 0;
      }
      if (targets.length) log(battle, side, 'wu', `${sideName(battle, side)}${ARM_LABEL[target.arm]}列获得群体增益。`);
      break;
    }
    case 'rowDebuff': {
      if (target.type !== 'arm') break;
      const targets = battle.units.filter((u) => u.owner === other && u.arm === target.arm);
      for (const u of targets) {
        u.flatBonus += eff.flat ?? 0;
        u.pctBonus += eff.pct ?? 0;
      }
      if (targets.length) log(battle, side, 'zhi', `${sideName(battle, other)}${ARM_LABEL[target.arm]}列全员受到削弱。`);
      break;
    }
    case 'rowDamage':
    case 'fireRow': {
      if (target.type !== 'arm') break;
      let value = eff.value;
      if (eff.type === 'fireRow') {
        const factor = TERRAIN_RULES[battle.terrain].fire * WEATHER_RULES[battle.weather].fire;
        value = Math.round(eff.value * factor);
        log(battle, side, 'zhi', `火势修正×${factor}，本列火攻伤害为${value}。`);
      }
      const targets = battle.units.filter((u) => u.owner === other && u.arm === target.arm);
      for (const u of targets) damageUnit(battle, side, u, value);
      break;
    }
    case 'lockRow': {
      if (target.type !== 'arm') break;
      if (battle.sides[other].passed) break;
      const existing = battle.sides[other].locks.find((l) => l.arm === target.arm && l.life > 0);
      if (existing) existing.life += 1;
      else battle.sides[other].locks.push({ owner: other, arm: target.arm, life: 1 });
      log(battle, side, 'zhi', `【空营计】生效：${sideName(battle, other)}的${ARM_LABEL[target.arm]}列被封锁${existing ? `（叠加至${existing.life}层）` : '，直到其下一回合结束'}，不能部署新单位。`);
      break;
    }
    case 'setWeather': {
      if (target.type !== 'weather') break;
      battle.weather = target.weather;
      log(battle, side, 'zhi', `天时变为「${WEATHER_RULES[battle.weather].title}」，立即重算双方有效战力。`);
      break;
    }
    case 'forceDeployRandom': {
      const candidates = battle.sides[other].hand.filter((iid) => !!battle.cards[iid]?.arm);
      const picked = pickRandom(battle, candidates);
      if (!picked) {
        log(battle, side, 'zhi', '诱敌未果：对方手中没有兵力牌。');
        break;
      }
      attemptForcedDeployment(battle, other, picked, undefined);
      break;
    }
    case 'forceDeployArm': {
      if (target.type !== 'arm') break;
      const candidates = battle.sides[other].hand.filter((iid) => battle.cards[iid]?.arm === target.arm);
      const picked = pickRandom(battle, candidates);
      if (!picked) {
        log(battle, side, 'zhi', `调虎离山未果：对方手中没有${ARM_LABEL[target.arm]}牌。`);
        break;
      }
      attemptForcedDeployment(battle, other, picked, target.arm);
      break;
    }
  }
  return false;
}

function healUnit(battle: BattleState, u: BattleUnit, amount: number): number {
  const actual = Math.max(0, Math.min(Math.floor(amount), u.maxMen - u.men));
  if (actual <= 0) return 0;
  u.men += actual;
  const side = battle.sides[u.owner];
  side.loss[u.arm] = Math.max(0, side.loss[u.arm] - actual);
  log(battle, u.owner, 'heal', `【${u.name}】回复${actual}人（${u.men}/${u.maxMen}）。`);
  return actual;
}

function damageUnit(battle: BattleState, source: Side, u: BattleUnit, raw: number): number {
  let dmg = Math.max(0, Math.round(raw));
  if (u.ward > 0) {
    const absorbed = Math.min(u.ward, dmg);
    u.ward -= absorbed;
    dmg -= absorbed;
  }
  const actual = Math.min(u.men, dmg);
  if (actual > 0) {
    u.men -= actual;
    battle.sides[u.owner].loss[u.arm] += actual;
  }
  log(battle, u.owner, 'damage', `${sideName(battle, source)}使【${u.name}】受到${actual}点伤害${u.men <= 0 ? '' : `（余${u.men}/${u.maxMen}）`}。`);
  if (u.men <= 0) {
    const idx = battle.units.findIndex((x) => x.iid === u.iid);
    if (idx >= 0) battle.units.splice(idx, 1);
    log(battle, u.owner, 'damage', `【${u.name}】全员伤亡，移出战场。`);
  }
  return actual;
}

function attemptForcedDeployment(battle: BattleState, victim: Side, iid: string, onlyArm?: Arm): void {
  const inst = battle.cards[iid];
  if (!inst?.arm) return;
  const arm = inst.arm;
  if (onlyArm && arm !== onlyArm) return;
  if (hasRowLock(battle, victim, arm)) {
    log(battle, undefined, 'system', `强制部署失败：【${ARM_LABEL[arm]}列】被空营计封锁，该牌留在${sideName(battle, victim)}手中。`);
    return;
  }
  removeFromHand(battle, victim, iid);
  spawnUnit(battle, inst);
  const def = getCardDef(inst.defId);
  log(battle, victim, 'deploy', `${sideName(battle, victim)}的【${def.name}】被诱出，强制部署到${ARM_LABEL[arm]}列（${inst.maxMen}人，仍归其所有）。`);
}

function completeNormalAction(battle: BattleState, side: Side, grantExtra: boolean): void {
  const other = (1 - side) as Side;
  if (!battle.sides[other].passed) {
    battle.roundActions += 1;
    if (battle.roundActions >= 2) {
      log(battle, undefined, 'system', '战斗轮结束，未鸣金者补牌至5张。');
      for (const s of [0, 1] as Side[]) {
        if (!battle.sides[s].passed && battle.sides[s].hand.length < 5) {
          const drawn = drawCardsRaw(battle, s, 5 - battle.sides[s].hand.length);
          logDraw(battle, s, drawn);
        }
      }
      battle.roundActions = 0;
    }
  }
  if (grantExtra && !battle.sides[side].passed && canDeployUnits(battle, side)) {
    battle.bonusDeploy = 1;
    log(battle, side, 'system', `${sideName(battle, side)}获得1次额外部署机会（不另计战斗轮行动）。`);
    return;
  }
  battle.bonusDeploy = 0;
  finishTurn(battle, side);
}

/** Expire locks at the end of this side's turn, then hand priority to the proper side. */
function finishTurn(battle: BattleState, side: Side): void {
  const own = battle.sides[side];
  own.locks = own.locks.map((l) => ({ ...l, life: l.life - 1 })).filter((l) => l.life > 0);
  const other = (1 - side) as Side;
  battle.activeSide = battle.sides[other].passed ? side : other;
  battle.turnSerial += 1;
}

function pass(battle: BattleState, side: Side): void {
  if (battle.settled || battle.winner !== null) throw new BattleRuleError('对局已结束');
  if (battle.response) throw new BattleRuleError('响应窗口不能鸣金');
  if (battle.activeSide !== side) throw new BattleRuleError('现在不是你的行动回合');
  if (battle.sides[side].passed) throw new BattleRuleError('已经鸣金，不可撤回');
  battle.sides[side].passed = true;
  battle.bonusDeploy = 0;
  battle.roundActions = 0;
  log(battle, side, 'pass', `${sideName(battle, side)}鸣金收兵（Pass），不再出牌、补牌或响应。`);
  finishTurn(battle, side);
  if (battle.sides[0].passed && battle.sides[1].passed) settleBattle(battle);
  else log(battle, battle.activeSide, 'system', `${sideName(battle, battle.activeSide)}进入连续行动阶段，不触发战斗轮补牌。`);
}

function settleBattle(battle: BattleState): void {
  if (battle.winner !== null) return;
  const p0 = sidePower(battle, 0);
  const p1 = sidePower(battle, 1);
  battle.winner = p0 > p1 ? 0 : p1 > p0 ? 1 : 'draw';
  battle.settled = true;
  battle.bonusDeploy = 0;
  log(battle, undefined, 'settle', `双方鸣金。攻方${p0}对守方${p1}：${battle.winner === 'draw' ? '平局，守方保住城池。' : `${sideName(battle, battle.winner)}获胜。`}`);
}

function declineResponse(battle: BattleState, side: Side): void {
  const rw = battle.response;
  if (!rw) throw new BattleRuleError('当前没有响应窗口');
  if (rw.priority !== side) throw new BattleRuleError('现在不是你决定是否响应的时点');
  rw.consecutiveDeclines += 1;
  if (rw.consecutiveDeclines >= 2) {
    resolveStack(battle);
  } else {
    rw.priority = (1 - rw.priority) as Side;
  }
}

function respondCard(battle: BattleState, side: Side, cardIid: string): void {
  const rw = battle.response;
  if (!rw) throw new BattleRuleError('当前没有响应窗口');
  if (rw.priority !== side) throw new BattleRuleError('现在不是你决定是否响应的时点');
  const eligible = eligibleResponses(battle, side);
  if (!eligible.includes(cardIid)) throw new BattleRuleError('这张牌现在不能作为反制打出');
  const inst = battle.cards[cardIid];
  if (!inst) throw new BattleRuleError('找不到反制牌');
  const def = getCardDef(inst.defId);
  const top = topStackEntry(battle);
  if (!top) throw new BattleRuleError('没有可响应的牌');
  removeFromHand(battle, side, cardIid);
  battle.sides[side].discard.push(cardIid);
  rw.stack.push({ cardIid, defId: inst.defId, owner: side, cancelled: false, counterTarget: top.cardIid });
  rw.priority = (1 - side) as Side;
  rw.consecutiveDeclines = 0;
  log(battle, side, 'counter', `${sideName(battle, side)}打出反制【${def.name}】，目标：【${getCardDef(top.defId).name}】。`);
}

function resolveStack(battle: BattleState): void {
  const rw = battle.response;
  const pending = battle.pendingNormal;
  if (!rw) return;
  battle.response = null;
  let grantExtra = false;
  for (let i = rw.stack.length - 1; i >= 0; i--) {
    const entry = rw.stack[i];
    const def = getCardDef(entry.defId);
    if (entry.cancelled) {
      log(battle, entry.owner, 'counter', `【${def.name}】已被抵消，不产生效果。`);
      continue;
    }
    if (def.isCounter) {
      const targetEntry = rw.stack.find((e) => e.cardIid === entry.counterTarget);
      if (targetEntry && !targetEntry.cancelled) {
        targetEntry.cancelled = true;
        log(battle, entry.owner, 'counter', `【${def.name}】生效，抵消了【${getCardDef(targetEntry.defId).name}】。`);
      }
    } else {
      const extra = resolveEffects(battle, entry.owner, def, entry.target ?? { type: 'none' });
      grantExtra = grantExtra || extra;
    }
  }
  battle.pendingNormal = null;
  if (pending) completeNormalAction(battle, pending.side, grantExtra);
}

/** Apply one validated player/AI action. Throws BattleRuleError without changing state on invalid input. */
export function applyBattleAction(battle: BattleState, side: Side, action: BattleAction): void {
  if (battle.settled || battle.winner !== null) throw new BattleRuleError('对局已经结束，请先返回战略地图');
  if (action.type === 'RESPOND') {
    const rw = battle.response;
    if (!rw) throw new BattleRuleError('当前没有需要响应的计谋');
    if (rw.priority !== side) throw new BattleRuleError('现在不是你的响应时点');
    if (action.cardIid === null) {
      declineResponse(battle, side);
    } else {
      respondCard(battle, side, action.cardIid);
    }
    return;
  }
  if (battle.response) throw new BattleRuleError('正在等待响应，只能使用反制牌或不响应');
  if (action.type === 'PASS') {
    pass(battle, side);
    return;
  }
  if (action.type === 'PLAY_CARD') {
    const plays = enumerateNormalPlays(battle, side);
    const req = normalizeTarget(action.target);
    const ok = plays.some((p) => p.cardIid === action.cardIid && sameTarget(p.target, req));
    if (!ok) throw new BattleRuleError('打出的牌或所选目标不合法，或当前时机不能打出');
    playNormal(battle, side, action.cardIid, req);
    return;
  }
  throw new BattleRuleError('未知的战斗动作');
}

/** Convenience for tests and UI previews. */
export function describePowerBreakdown(battle: BattleState, unit: BattleUnit) {
  const side = battle.sides[unit.owner];
  return {
    power: unitPower(battle, unit),
    terrain: TERRAIN_RULES[battle.terrain].arms[unit.arm],
    weather: WEATHER_RULES[battle.weather].arms[unit.arm],
    training: 1 + side.training / 500,
    fort: unit.owner === 1 ? 1 + side.defense / 1000 : 1,
    flat: unit.flatBonus,
    pct: unit.pctBonus,
    ward: unit.ward
  };
}

void ARM_LIST;
void CARD_NAME;
void randomInt;
