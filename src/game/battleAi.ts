import { applyBattleAction, eligibleResponses, enumerateNormalPlays, sidePower, targetMode, type NormalPlay } from './battle';
import { BASE_POWER } from './cards';
import { getCardDef } from './catalog';
import { nextUint32 } from './rng';
import { ARMS, type BattleAction, type BattleState, type CardDef, type Side, type Target } from './types';
import { TERRAIN_RULES, WEATHER_RULES } from './world';

/**
 * AI tactical policy. It reads only public information for stopping decisions and legal actions.
 * Candidate evaluation simulates own legal plays; hidden opponent hand identities are never inspected.
 */

function cloneBattle(battle: BattleState): BattleState {
  return structuredClone(battle);
}

function previewUnitPower(battle: BattleState, side: Side, arm: 'inf' | 'arc' | 'cav', maxMen: number, flat = 0, pct = 0, ward = 0): number {
  const s = battle.sides[side];
  const raw = BASE_POWER[arm] * (maxMen / maxMen);
  const env = raw * TERRAIN_RULES[battle.terrain].arms[arm] * WEATHER_RULES[battle.weather].arms[arm];
  const mult = (1 + pct) * (1 + s.training / 500) * (side === 1 ? 1 + s.defense / 1000 : 1);
  void ward;
  return Math.max(0, Math.round((env * mult + flat + 1e-10) * 10) / 10);
}

function wardTotal(battle: BattleState, side: Side): number {
  return battle.units.filter((u) => u.owner === side).reduce((n, u) => n + u.ward, 0);
}

function effectValue(def: CardDef, battle: BattleState, side: Side, handBefore: number): { draw: number; lock: number; extra: number } {
  let drawValue = 0;
  let lockValue = 0;
  let extraValue = 0;
  const handAfterPlay = Math.max(0, handBefore - 1);
  const capacity = Math.max(0, 8 - handAfterPlay);
  let drawn = 0;
  for (const eff of def.effects ?? []) {
    if (eff.type === 'draw') {
      const possible = Math.min(eff.value, capacity - drawn, battle.sides[side].deck.length);
      if (possible > 0) {
        drawValue += possible * 1.9;
        drawn += possible;
      }
    }
    if (eff.type === 'lockRow') lockValue += 1.45;
    if (eff.type === 'extraDeploy') extraValue += 1;
  }
  return { draw: drawValue, lock: lockValue, extra: extraValue };
}

function simulatePlay(battle: BattleState, side: Side, play: NormalPlay): BattleState {
  const copy = cloneBattle(battle);
  applyBattleAction(copy, side, { type: 'PLAY_CARD', cardIid: play.cardIid, target: play.target });
  // For heuristic value only: resolve an opened response window as if nobody countered.
  let guard = 0;
  while (copy.response && guard++ < 3) {
    const p = copy.response.priority;
    applyBattleAction(copy, p, { type: 'RESPOND', cardIid: null });
  }
  return copy;
}

export function scorePlay(battle: BattleState, side: Side, play: NormalPlay): number {
  const other = (1 - side) as Side;
  const inst = battle.cards[play.cardIid];
  if (!inst) return -999;
  const def = getCardDef(inst.defId);
  const beforeOwn = sidePower(battle, side);
  const beforeOpp = sidePower(battle, other);
  const beforeWard = wardTotal(battle, side);
  const effects = def.effects ?? [];

  // Forcing the opponent's unit out for free is usually a losing tempo unless it breaks a combo.
  // AI stays conservative with these utility tactics instead of exploiting hidden hand contents.
  if (effects.some((e) => e.type === 'forceDeployRandom')) return -1.1;
  if (effects.some((e) => e.type === 'forceDeployArm')) return -0.9;

  let sim: BattleState;
  try {
    sim = simulatePlay(battle, side, play);
  } catch {
    return -999;
  }
  const afterOwn = sidePower(sim, side);
  const afterOpp = sidePower(sim, other);
  let score = (afterOwn - beforeOwn) + (beforeOpp - afterOpp);
  const ev = effectValue(def, battle, side, battle.sides[side].hand.length);
  score += ev.draw + ev.lock;
  const wardGain = Math.max(0, wardTotal(sim, side) - beforeWard);
  score += (wardGain / 100) * 0.62;

  if (effects.some((e) => e.type === 'extraDeploy')) {
    // Value the best immediately deployable troop that the extra action unlocks.
    let best = 0;
    for (const iid of sim.sides[side].hand) {
      const ci = sim.cards[iid];
      if (!ci?.arm) continue;
      if (sim.sides[side].locks.some((l) => l.arm === ci.arm && l.life > 0)) continue;
      best = Math.max(best, previewUnitPower(sim, side, ci.arm, ci.maxMen ?? 500));
    }
    score = best + 0.55;
  }
  // Targeted buffs on a nearly dead unit or healing a fresh unit naturally sim to small/zero.
  if (def.counterable && score > 0) score *= 0.93;
  return score;
}

export function chooseAiNormalAction(battle: BattleState, side: Side): BattleAction {
  const plays = enumerateNormalPlays(battle, side);
  if (plays.length === 0) return { type: 'PASS' };
  const other = (1 - side) as Side;
  const my = sidePower(battle, side);
  const opp = sidePower(battle, other);
  const oppHand = battle.sides[other].hand.length;
  const lead = Math.round((my - opp) * 10) / 10;

  // If the opponent already passed and we are ahead, lock the win immediately.
  if (battle.sides[other].passed && lead > 0) return { type: 'PASS' };

  let best: NormalPlay | null = null;
  let bestScore = -Infinity;
  for (const p of plays) {
    const s = scorePlay(battle, side, p);
    if (s > bestScore) {
      bestScore = s;
      best = p;
    }
  }
  if (!best || bestScore <= 0.05) return { type: 'PASS' };
  // Only pass with a playable hand when the lead is already likely unassailable from public hand count.
  if (!battle.sides[other].passed && lead > 0 && lead >= oppHand * 3.2 + 2.5) return { type: 'PASS' };
  return { type: 'PLAY_CARD', cardIid: best.cardIid, target: best.target };
}

/** Estimate how much a pending hostile scheme would swing the board against `side`. */
function pendingHarm(battle: BattleState, side: Side): number {
  const rw = battle.response;
  if (!rw) return 0;
  const other = (1 - side) as Side;
  const copy = cloneBattle(battle);
  try {
    // Let the scheme resolve without this side adding another counter.
    applyBattleAction(copy, side, { type: 'RESPOND', cardIid: null });
    let guard = 0;
    while (copy.response && guard++ < 5) {
      const p = copy.response.priority;
      applyBattleAction(copy, p, { type: 'RESPOND', cardIid: null });
    }
    // Harm = opponent's gain + this side's loss in effective power.
    return (sidePower(copy, other) - sidePower(battle, other)) + (sidePower(battle, side) - sidePower(copy, side));
  } catch {
    return 0;
  }
}

export function chooseAiResponse(battle: BattleState, side: Side): string | null {
  const eligible = eligibleResponses(battle, side);
  if (!eligible.length) return null;
  const other = (1 - side) as Side;
  const rw = battle.response;
  if (!rw) return null;
  // 反间 protects our own counter/scheme in a chain; use it when available.
  const fanjian = eligible.find((iid) => getCardDef(battle.cards[iid].defId).id === 'zhi_fanjian');
  if (fanjian) return fanjian;
  const shipo = eligible.find((iid) => getCardDef(battle.cards[iid].defId).id === 'zhi_shipo');
  if (!shipo) return null;
  const top = rw.stack[rw.stack.length - 1];
  if (!top) return null;
  const def = getCardDef(top.defId);
  // Do not waste 识破 on a forced deployment that gives us a free unit or a friendly buff.
  if ((def.effects ?? []).some((e) => e.type === 'forceDeployRandom' || e.type === 'forceDeployArm')) return null;
  const harm = pendingHarm(battle, side);
  void other;
  return harm >= 0.85 ? shipo : null;
}

/**
 * Advance a battle until a human side must act or the battle settles.
 * `humanFactionId === null` means AI controls both sides (headless simulation).
 */
export function autoAdvanceBattle(battle: BattleState, humanFactionId: string | null): void {
  const humanSide: Side | null = humanFactionId === null
    ? null
    : battle.attackerFactionId === humanFactionId ? 0
      : battle.defenderFactionId === humanFactionId ? 1 : null;
  let guard = 0;
  while (!battle.settled && guard++ < 1500) {
    if (battle.response) {
      const p = battle.response.priority;
      if (p === humanSide) {
        if (eligibleResponses(battle, p).length > 0) return;
        applyBattleAction(battle, p, { type: 'RESPOND', cardIid: null });
        continue;
      }
      const card = chooseAiResponse(battle, p);
      applyBattleAction(battle, p, { type: 'RESPOND', cardIid: card });
      continue;
    }
    const active = battle.activeSide;
    const legal = enumerateNormalPlays(battle, active);
    if (active === humanSide) {
      if (legal.length === 0) {
        applyBattleAction(battle, active, { type: 'PASS' });
        continue;
      }
      return;
    }
    if (legal.length === 0) {
      applyBattleAction(battle, active, { type: 'PASS' });
      continue;
    }
    applyBattleAction(battle, active, chooseAiNormalAction(battle, active));
  }
  if (!battle.settled) throw new Error('AI 对战超过安全步数仍未结束');
}

export function playHeadlessBattle(battle: BattleState): BattleState {
  autoAdvanceBattle(battle, null);
  return battle;
}

void ARMS;
void nextUint32;
void targetMode;
