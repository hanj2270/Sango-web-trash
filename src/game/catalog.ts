import { CARD_DEFS, BASE_POWER, CARD_NAME } from './cards';
import { FACTIONS, ARM_LABEL } from './world';
import type { Arm, CardDef } from './types';

/** Complete runtime catalog: standard/signature cards + faction-flavoured generic troop cards. */
const defs: Record<string, CardDef> = Object.fromEntries(CARD_DEFS.map((c) => [c.id, c]));

for (const faction of FACTIONS) {
  for (const arm of ['inf', 'arc', 'cav'] as Arm[]) {
    const id = `unit_${faction.id}_${arm}`;
    defs[id] = {
      id,
      name: faction.arms[arm],
      kind: 'unit',
      arm,
      factionId: faction.id,
      basePower: BASE_POWER[arm],
      desc: `部署到${ARM_LABEL[arm]}列。标准编制500人，基础战力${BASE_POWER[arm].toFixed(1)}；有效战力随当前人数线性变化。`,
      flavor: `${faction.name}麾下${CARD_NAME[arm]}。`
    };
  }
}

export const CATALOG: Record<string, CardDef> = defs;

export function getCardDef(id: string): CardDef {
  const def = defs[id];
  if (!def) throw new Error(`未知卡牌定义：${id}`);
  return def;
}
