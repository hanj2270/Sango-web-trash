import { BASE_POWER, CARD_DEF_MAP } from './cards';
import { OFFICER_DEFS } from './world';
import type { Arm, CardInstance, OfficerDef, Side, Troops } from './types';
import { ARMS } from './types';

export const WU_COUNT_BY_TIER: Array<[number, number]> = [[95, 10], [85, 8], [70, 6], [55, 4], [40, 2], [0, 1]];
export const ZHI_COUNTS: Array<[number, number]> = [[90, 10], [80, 7], [70, 6], [60, 5], [0, 3]];

export function wuCardCount(wu: number): number {
  return WU_COUNT_BY_TIER.find(([min]) => wu >= min)?.[1] ?? 1;
}

export function zhiCardCount(zhi: number): number {
  return ZHI_COUNTS.find(([min]) => zhi >= min)?.[1] ?? 3;
}

const WU_RECIPES: Record<number, string[]> = {
  1: ['wu_jili'],
  2: ['wu_jili', 'wu_tuji'],
  4: ['wu_jili', 'wu_jianzhen', 'wu_chongfeng', 'wu_tuji'],
  6: ['wu_jili', 'wu_jili', 'wu_jianzhen', 'wu_chongfeng', 'wu_tuji', 'wu_qiangxingjun'],
  8: ['wu_jili', 'wu_jili', 'wu_jianzhen', 'wu_chongfeng', 'wu_chongfeng', 'wu_tuji', 'wu_qiangxingjun', 'wu_xietong'],
  10: ['wu_jili', 'wu_jili', 'wu_jianzhen', 'wu_jianzhen', 'wu_chongfeng', 'wu_chongfeng', 'wu_tuji', 'wu_tuji', 'wu_qiangxingjun', 'wu_xietong']
};

const ZHI_RECIPES: Record<number, string[]> = {
  3: ['zhi_guanxing', 'zhi_shipo', 'zhi_huogong'],
  5: ['zhi_guanxing', 'zhi_shipo', 'zhi_huogong', 'zhi_kongying', 'zhi_youdi'],
  6: ['zhi_guanxing', 'zhi_shipo', 'zhi_huogong', 'zhi_huogong', 'zhi_kongying', 'zhi_youdi'],
  7: ['zhi_guanxing', 'zhi_shipo', 'zhi_huogong', 'zhi_kongying', 'zhi_youdi', 'zhi_tianshi', 'zhi_fanjian'],
  10: ['zhi_guanxing', 'zhi_shipo', 'zhi_shipo', 'zhi_fanjian', 'zhi_huogong', 'zhi_huogong', 'zhi_kongying', 'zhi_youdi', 'zhi_tiaohu', 'zhi_tianshi']
};

export interface FunctionalRecipe {
  wu: string[];
  zhi: string[];
  signatures: Array<{ defId: string; copies: number; officerId: string }>;
  genericTrimmed: string[];
  total: number;
}

export function functionalRecipe(commander: Pick<OfficerDef, 'stats' | 'signatureId' | 'id'>, deputies: Pick<OfficerDef, 'signatureId' | 'id'>[]): FunctionalRecipe {
  let wu = [...(WU_RECIPES[wuCardCount(commander.stats.wu)] ?? [])];
  let zhi = [...(ZHI_RECIPES[zhiCardCount(commander.stats.zhi)] ?? [])];
  const signatures = [
    { defId: commander.signatureId, copies: 2, officerId: commander.id },
    ...deputies.slice(0, 2).map((d) => ({ defId: d.signatureId, copies: 1, officerId: d.id }))
  ];
  const sigCount = signatures.reduce((n, s) => n + s.copies, 0);
  const trimmed: string[] = [];
  while (wu.length + zhi.length + sigCount > 20) {
    if (wu.length >= zhi.length && wu.length > 0) trimmed.push(wu.pop()!);
    else if (zhi.length > 0) trimmed.push(zhi.pop()!);
    else break;
  }
  return { wu, zhi, signatures, genericTrimmed: trimmed, total: wu.length + zhi.length + sigCount };
}

export function troopCards(troops: Troops): Array<{ arm: Arm; maxMen: number }> {
  const out: Array<{ arm: Arm; maxMen: number }> = [];
  for (const arm of ARMS) {
    const total = Math.max(0, Math.floor(troops[arm] ?? 0));
    if (total <= 0) continue;
    const n = Math.ceil(total / 500);
    for (let i = 0; i < n; i++) {
      const remaining = total - i * 500;
      out.push({ arm, maxMen: Math.min(500, remaining) });
    }
  }
  return out;
}

export function totalTroops(t: Troops): number {
  return ARMS.reduce((n, arm) => n + (t[arm] ?? 0), 0);
}

/**
 * Build a side's battle deck from real committed troops and generals.
 * Returned cards are unshuffled; BattleState shuffles them with its stored RNG.
 */
export function buildBattleCards(
  owner: Side,
  prefix: string,
  factionId: string,
  commanderId: string,
  deputyIds: string[],
  troops: Troops
): CardInstance[] {
  const commander = OFFICER_DEFS[commanderId];
  if (!commander) throw new Error(`Unknown commander ${commanderId}`);
  const deputies = deputyIds.map((id) => OFFICER_DEFS[id]).filter(Boolean);
  const recipe = functionalRecipe(commander, deputies);
  const cards: CardInstance[] = [];
  let seq = 1;
  const nextIid = (tag: string) => `${prefix}_${tag}_${String(seq++).padStart(3, '0')}`;
  const units = troopCards(troops);
  if (units.length > 20) throw new Error('Troop cards exceed 20');
  for (const u of units) {
    const defId = `unit_${factionId}_${u.arm}`;
    // Unit defs are created in data; deck generation only needs stable ids and arm/max.
    cards.push({ iid: nextIid('u'), defId, owner, arm: u.arm, maxMen: u.maxMen });
    if (!CARD_DEF_MAP[defId]?.basePower && CARD_DEF_MAP[defId]?.basePower !== 0) {
      // BASE_POWER is the canonical fallback for generated unit defs.
      void BASE_POWER[u.arm];
    }
  }
  for (const sig of recipe.signatures) {
    for (let c = 0; c < sig.copies; c++) {
      const def = CARD_DEF_MAP[sig.defId];
      if (!def) throw new Error(`Missing signature card ${sig.defId}`);
      cards.push({ iid: nextIid('s'), defId: sig.defId, owner });
    }
  }
  for (const id of [...recipe.wu, ...recipe.zhi]) {
    if (!CARD_DEF_MAP[id]) throw new Error(`Missing functional card ${id}`);
    cards.push({ iid: nextIid('f'), defId: id, owner });
  }
  if (cards.filter((c) => c.arm).length > 20) throw new Error('Too many unit cards');
  if (cards.filter((c) => !c.arm).length > 20) throw new Error('Too many functional cards');
  if (cards.length > 40) throw new Error('Deck exceeds 40 cards');
  return cards;
}
