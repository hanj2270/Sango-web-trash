import { applyBattleAction, createBattle } from '../src/game/battle';
import type { Arm, BattleState, Side, Target } from '../src/game/types';

let seq = 0;

export function isolatedBattle(opts: { attackerFaction?: string; defenderFaction?: string; seed?: number } = {}): BattleState {
  const carrier = { rngState: opts.seed ?? 123456 };
  const b = createBattle(carrier, {
    id: 1,
    attacker: { factionId: opts.attackerFaction ?? 'cao', commanderId: 'cao_cao', deputyIds: [], troops: { inf: 500, arc: 0, cav: 0 }, training: 0 },
    defender: { factionId: opts.defenderFaction ?? 'liu', commanderId: 'liu_bei', deputyIds: [], troops: { inf: 500, arc: 0, cav: 0 }, training: 0, defense: 0 },
    originCityId: 'xuchang', targetCityId: 'xiapi', targetCityName: '下邳', terrain: 'plain', weather: 'clear'
  });
  for (const s of b.sides) { s.hand = []; s.deck = []; s.discard = []; s.locks = []; s.loss = { inf: 0, arc: 0, cav: 0 }; s.passed = false; s.training = 0; s.defense = 0; }
  b.units = [];
  b.activeSide = 0;
  b.roundActions = 0;
  b.bonusDeploy = 0;
  b.response = null;
  b.pendingNormal = null;
  b.winner = null;
  b.settled = false;
  b.log = [];
  return b;
}

export function giveTactic(b: BattleState, side: Side, defId: string): string {
  const iid = `test_${side}_${++seq}`;
  b.cards[iid] = { iid, defId, owner: side };
  b.sides[side].hand.push(iid);
  return iid;
}

export function giveUnit(b: BattleState, side: Side, arm: Arm, maxMen = 500): string {
  const iid = `testu_${side}_${++seq}`;
  const fac = side === 0 ? b.attackerFactionId : b.defenderFactionId;
  b.cards[iid] = { iid, defId: `unit_${fac}_${arm}`, owner: side, arm, maxMen };
  b.sides[side].hand.push(iid);
  return iid;
}

/** Put a surviving unit directly on the field for testing a card effect in isolation. */
export function putUnit(b: BattleState, side: Side, arm: Arm, men = 500, maxMen = 500): string {
  const iid = giveUnit(b, side, arm, maxMen);
  b.sides[side].hand.pop();
  const fac = side === 0 ? b.attackerFactionId : b.defenderFactionId;
  b.units.push({ iid, defId: `unit_${fac}_${arm}`, owner: side, arm, name: fac === 'cao' ? '测试部队' : '测试守军', men, maxMen, flatBonus: 0, pctBonus: 0, ward: 0 });
  // Directly fielded setup troops are part of that side's initial army for survivor accounting.
  b.initialTroops[side][arm] += maxMen;
  return iid;
}

export function giveDeckTactic(b: BattleState, side: Side, defId: string): string {
  const iid = giveTactic(b, side, defId);
  b.sides[side].hand.pop();
  b.sides[side].deck.push(iid);
  return iid;
}

export function play(b: BattleState, side: Side, iid: string, target?: Target): void {
  applyBattleAction(b, side, { type: 'PLAY_CARD', cardIid: iid, target });
}

export function respond(b: BattleState, side: Side, iid: string | null): void {
  applyBattleAction(b, side, { type: 'RESPOND', cardIid: iid });
}

/** Decline with whoever holds response priority until the window resolves. */
export function declineUntilResolved(b: BattleState): void {
  let guard = 0;
  while (b.response) {
    if (guard++ > 20) throw new Error('response window did not resolve');
    respond(b, b.response.priority, null);
  }
}

export function unitByDef(b: BattleState, side: Side, defId: string) {
  return b.units.find((u) => u.owner === side && u.defId === defId)!;
}

export const NONE: Target = { type: 'none' };
export const unitTarget = (iid: string): Target => ({ type: 'unit', iid });
export const armTarget = (arm: Arm): Target => ({ type: 'arm', arm });
export const weatherTarget = (weather: 'clear' | 'rain' | 'wind' | 'fog'): Target => ({ type: 'weather', weather });
