import { describe, expect, it } from 'vitest';
import { applyBattleAction, eligibleResponses, enumerateNormalPlays, legalNormalCards, sidePower, survivorsOf, targetOptions, unitPower } from '../src/game/battle';
import { getCardDef } from '../src/game/catalog';
import type { Arm } from '../src/game/types';
import { armTarget, declineUntilResolved, giveDeckTactic, giveTactic, giveUnit, isolatedBattle, NONE, play, putUnit, respond, unitByDef, unitTarget, weatherTarget } from './battle-helpers';

describe('effective power formula', () => {
  it('applies men ratio → shared terrain/weather → pct + training + fort → flat bonus', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const iid = giveUnit(b, 0, 'cav', 500);
    play(b, 0, iid);
    const u = unitByDef(b, 0, 'unit_cao_cav');
    // plain ×1.2, clear ×1, base 5 → 6.0
    expect(unitPower(b, u)).toBe(6);
    b.weather = 'wind'; // ×1.1 → 6.6
    expect(unitPower(b, u)).toBe(6.6);
    b.sides[0].training = 100; // ×1.2 → 7.92 → 7.9
    expect(unitPower(b, u)).toBe(7.9);
    u.pctBonus = 0.5;
    u.flatBonus = 2;
    // 5 × 1.2 × 1.1 × 1.5 × 1.2 + 2 = 13.88 → 13.9
    expect(unitPower(b, u)).toBe(13.9);
    u.men = 200; // 40% of original raw
    const expected = 5 * (200 / 500) * 1.2 * 1.1 * 1.5 * 1.2 + 2;
    expect(unitPower(b, u)).toBe(Math.round(expected * 10) / 10);
  });

  it('gives terrain/weather to both sides but training and fortification only to their owner', () => {
    const b = isolatedBattle();
    b.terrain = 'mountain'; b.weather = 'fog';
    b.sides[0].training = 60; b.sides[1].training = 20; b.sides[1].defense = 80;
    b.activeSide = 0;
    const a = giveUnit(b, 0, 'arc', 500);
    play(b, 0, a);
    const d = giveUnit(b, 1, 'arc', 500);
    b.activeSide = 1; play(b, 1, d);
    const ua = unitByDef(b, 0, 'unit_cao_arc');
    const ud = unitByDef(b, 1, 'unit_liu_arc');
    const raw = 4 * 0.95 * 0.75;
    expect(unitPower(b, ua)).toBe(Math.round(raw * (1 + 60 / 500) * 10) / 10);
    expect(unitPower(b, ud)).toBe(Math.round(raw * (1 + 20 / 500) * (1 + 80 / 1000) * 10) / 10);
    expect(sidePower(b, 0)).toBe(unitPower(b, ua));
    expect(sidePower(b, 1)).toBe(unitPower(b, ud));
  });

  it('clamps negative modifiers at zero and keeps one-decimal totals', () => {
    const b = isolatedBattle();
    b.activeSide = 0; const i = giveUnit(b, 0, 'inf'); play(b, 0, i);
    const u = unitByDef(b, 0, 'unit_cao_inf');
    u.flatBonus = -99;
    expect(unitPower(b, u)).toBe(0);
    u.flatBonus = 0.3; u.men = 333;
    // 4 × (333/500) + 0.3 = 2.964 → 3.0
    expect(unitPower(b, u)).toBe(3);
  });
});

describe('units, damage, healing and ward', () => {
  it('deals real manpower damage, removes zero-men units, and preserves net survivors', () => {
    const b = isolatedBattle();
    const enemy = putUnit(b, 1, 'cav');
    const strike = giveTactic(b, 0, 'wu_tuji');
    play(b, 0, strike, unitTarget(enemy));
    const u = unitByDef(b, 1, 'unit_liu_cav');
    expect(u.men).toBe(340);
    expect(b.sides[1].loss.cav).toBe(160);
    expect(survivorsOf(b, 1)).toEqual({ inf: 500, arc: 0, cav: 340 });
    expect(b.units).toHaveLength(1);
    // Unit card itself was only in hand, not committed to battle: initial defender 500 inf => untouched.
    expect(survivorsOf(b, 1).inf).toBe(500);
    b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    expect(unitByDef(b, 1, 'unit_liu_cav').men).toBe(180);
    b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    expect(unitByDef(b, 1, 'unit_liu_cav').men).toBe(20);
    b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    expect(b.units.find((x) => x.iid === enemy)).toBeUndefined();
    expect(b.sides[1].loss.cav).toBe(500);
    expect(survivorsOf(b, 1).cav).toBe(0);
  });

  it('absorbs damage with ward first; unused ward stays as a defensive pool', () => {
    const b = isolatedBattle();
    const u = putUnit(b, 0, 'inf');
    play(b, 0, giveTactic(b, 0, 'wu_jianzhen'), unitTarget(u));
    const unit = unitByDef(b, 0, 'unit_cao_inf');
    expect(unit.flatBonus).toBe(2);
    expect(unit.ward).toBe(100);
    b.activeSide = 1;
    play(b, 1, giveTactic(b, 1, 'wu_tuji'), unitTarget(u));
    expect(unit.ward).toBe(0);
    expect(unit.men).toBe(440);
    expect(b.sides[0].loss.inf).toBe(60);
  });

  it('heals only wounded living units, never above max, and healing restores net manpower', () => {
    const b = isolatedBattle();
    b.activeSide = 1;
    const own = putUnit(b, 1, 'inf');
    const heal = giveTactic(b, 1, 'sig_xiahou_dun');
    // Play the heal on a full unit: +3 power still applies, heal is capped at zero.
    b.activeSide = 1; play(b, 1, heal, unitTarget(own));
    let u = unitByDef(b, 1, 'unit_liu_inf');
    expect(u.men).toBe(500); expect(u.flatBonus).toBe(3); expect(b.sides[1].loss.inf).toBe(0);
    // Deal 170 damage then heal 120.
    b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(u.iid));
    expect(u.men).toBe(340);
    b.activeSide = 1;
    play(b, 1, giveTactic(b, 1, 'wu_jili'), unitTarget(u.iid));
    b.activeSide = 1;
    play(b, 1, giveTactic(b, 1, 'sig_xiahou_dun'), unitTarget(u.iid));
    expect(u.men).toBe(460);
    expect(b.sides[1].loss.inf).toBe(40);
    expect(u.men).toBeLessThanOrEqual(u.maxMen);
  });

  it('never resurrects a removed unit because it is no longer a legal target', () => {
    const b = isolatedBattle();
    const enemy = putUnit(b, 1, 'inf');
    b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    b.activeSide = 0; play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    b.activeSide = 0; play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    b.activeSide = 0; play(b, 0, giveTactic(b, 0, 'wu_tuji'), unitTarget(enemy));
    expect(unitByDef(b, 1, 'unit_liu_inf')).toBeUndefined();
    const healIid = giveTactic(b, 1, 'sig_xiahou_dun');
    expect(targetOptions(b, 1, getCardDef('sig_xiahou_dun'))).toEqual([]);
    expect(legalNormalCards(b, 1)).not.toContain(healIid);
    expect(() => play(b, 1, healIid, unitTarget(enemy))).toThrow(/不合法|时机/);
  });
});

describe('hand, deck, battle rounds, refill and card draw', () => {
  it('does not auto-draw after a normal play; refills to 5 only for unpassed sides at round end', () => {
    const b = isolatedBattle();
    // Attacker starts with 5 (will fall to 4), defender with 6 (will stay at 5).
    for (let i = 0; i < 5; i++) giveUnit(b, 0, 'inf');
    for (let i = 0; i < 6; i++) giveUnit(b, 1, 'inf');
    giveDeckTactic(b, 0, 'wu_jili');
    const top = b.sides[0].deck[b.sides[0].deck.length - 1];
    b.activeSide = 0;
    const a1 = b.sides[0].hand[0];
    play(b, 0, a1);
    expect(b.sides[0].hand).toHaveLength(4);
    expect(b.sides[0].deck).toContain(top); // no automatic draw for a single action
    expect(b.roundActions).toBe(1);
    expect(b.activeSide).toBe(1);
    const d1 = b.sides[1].hand[0];
    play(b, 1, d1);
    // Attacker: 5→4 then refill 1 from top. Defender: 6→5, not below 5.
    expect(b.sides[0].hand).toHaveLength(5);
    expect(b.sides[0].hand).toContain(top);
    expect(b.sides[0].deck).toHaveLength(0);
    expect(b.sides[1].hand).toHaveLength(5);
    expect(b.roundActions).toBe(0);
    expect(b.activeSide).toBe(0);
  });

  it('never refills a side that already passed and allows continuous actions without rounds', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    for (let i = 0; i < 3; i++) giveUnit(b, 1, 'cav');
    giveUnit(b, 0, 'inf');
    giveDeckTactic(b, 1, 'wu_jili'); giveDeckTactic(b, 1, 'wu_jili');
    applyBattleAction(b, 0, { type: 'PASS' });
    expect(b.sides[0].passed).toBe(true);
    expect(b.activeSide).toBe(1);
    // Opponent had only 3 cards; plays all three consecutively without any refill.
    play(b, 1, b.sides[1].hand[0]);
    expect(b.activeSide).toBe(1); expect(b.roundActions).toBe(0); expect(b.sides[1].hand).toHaveLength(2);
    play(b, 1, b.sides[1].hand[0]);
    expect(b.sides[1].hand).toHaveLength(1); expect(b.sides[1].deck).toHaveLength(2);
    expect(b.activeSide).toBe(1);
    applyBattleAction(b, 1, { type: 'PASS' });
    expect(b.settled).toBe(true);
    expect(b.sides[1].hand).toHaveLength(1); // leftovers not drawn/discarded automatically
    expect(b.sides[0].hand).toHaveLength(1); // attacker's unused card was not refilled or discarded
  });

  it('handles full-hand overflow by discarding excess drawn cards without reshuffling', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    for (let i = 0; i < 7; i++) giveUnit(b, 0, 'inf');
    const draw2 = giveTactic(b, 0, 'sig_xun_yu'); // 8 cards incl. this one
    giveDeckTactic(b, 0, 'wu_jili'); giveDeckTactic(b, 0, 'wu_jili'); giveDeckTactic(b, 0, 'wu_jili');
    expect(b.sides[0].hand).toHaveLength(8);
    play(b, 0, draw2, NONE);
    expect(b.sides[0].hand).toHaveLength(8);
    // The played card left hand, then the two draws produced one hand card and one overflow discard.
    expect(b.sides[0].discard).toContain(draw2);
    expect(b.sides[0].discard.filter((iid) => b.cards[iid].defId === 'wu_jili')).toHaveLength(1);
    expect(b.sides[0].discard).toHaveLength(2);
  });

  it('does not reshuffle discard when deck empties; draw cards become unplayable when nothing can resolve', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const gx = giveTactic(b, 0, 'zhi_guanxing');
    for (let i = 0; i < 4; i++) b.sides[0].discard.push(giveDeckTactic(b, 0, 'wu_jili'));
    b.sides[0].deck = [];
    expect(legalNormalCards(b, 0)).toEqual([]);
    expect(() => play(b, 0, gx, NONE)).toThrow(/不合法|目标|时机/);
    expect(b.sides[0].deck).toHaveLength(0);
    expect(b.sides[0].hand).toContain(gx);
  });

  it('allows playing pass despite remaining cards and it is irreversible', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    giveUnit(b, 0, 'inf');
    applyBattleAction(b, 0, { type: 'PASS' });
    expect(b.sides[0].passed).toBe(true);
    expect(() => applyBattleAction(b, 0, { type: 'PASS' })).toThrow();
    expect(() => play(b, 0, b.sides[0].hand[0])).toThrow();
    expect(eligibleResponses(b, 0)).toEqual([]);
  });
});

describe('extra deployment: 强行军', () => {
  it('grants one immediate troop deployment without another round action, respecting legal locks', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const march = giveTactic(b, 0, 'wu_qiangxingjun');
    const inf = giveUnit(b, 0, 'inf');
    const cav = giveUnit(b, 0, 'cav');
    giveUnit(b, 1, 'inf'); // defender legal hand card for later
    play(b, 0, march, NONE);
    expect(b.bonusDeploy).toBe(1);
    expect(b.activeSide).toBe(0);
    expect(b.roundActions).toBe(1);
    // Only unit cards are legal while the reward is pending.
    expect(legalNormalCards(b, 0).sort()).toEqual([inf, cav].sort());
    expect(() => play(b, 0, giveTactic(b, 0, 'wu_jili'), NONE)).toThrow();
    play(b, 0, inf, NONE);
    expect(b.bonusDeploy).toBe(0);
    expect(b.activeSide).toBe(1);
    expect(b.roundActions).toBe(1);
    expect(b.units.filter((u) => u.owner === 0)).toHaveLength(1);
    play(b, 1, b.sides[1].hand[0], NONE);
    expect(b.roundActions).toBe(0); // now the pair is complete
    expect(b.bonusDeploy).toBe(0);
  });

  it('requires an actually deployable troop card to be played normally', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const march = giveTactic(b, 0, 'wu_qiangxingjun');
    const inf = giveUnit(b, 0, 'inf');
    b.sides[0].locks.push({ owner: 0, arm: 'inf', life: 1 });
    expect(legalNormalCards(b, 0)).not.toContain(march);
    expect(() => play(b, 0, march, NONE)).toThrow();
    b.sides[0].locks = [];
    expect(legalNormalCards(b, 0)).toContain(march);
    expect(inf).toBeTruthy();
  });
});

describe('shared terrain/weather and fire tactics', () => {
  it('applies fire damage to every enemy unit in one row only, modified by terrain×weather fire factors', () => {
    const b = isolatedBattle();
    putUnit(b, 1, 'inf'); putUnit(b, 1, 'inf'); putUnit(b, 1, 'cav');
    b.terrain = 'forest'; b.weather = 'wind';
    b.activeSide = 0;
    const fire = giveTactic(b, 0, 'zhi_huogong');
    play(b, 0, fire, armTarget('inf'));
    expect(b.response).toBeTruthy(); // counterable scheme opens a response window
    declineUntilResolved(b);
    const infs = b.units.filter((u) => u.owner === 1 && u.arm === 'inf');
    expect(infs.map((u) => u.men)).toEqual([252, 252]); // 500 - round(110×1.5×1.5)=500-248
    expect(unitByDef(b, 1, 'unit_liu_cav').men).toBe(500);
    expect(b.sides[1].loss.inf).toBe(496);
    expect(b.activeSide).toBe(1);
  });

  it('uses half fire in river+rain with integer rounding of 27.5 to 28', () => {
    const b = isolatedBattle();
    putUnit(b, 1, 'inf');
    b.terrain = 'river'; b.weather = 'rain'; b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'zhi_huogong'), armTarget('inf'));
    declineUntilResolved(b);
    expect(unitByDef(b, 1, 'unit_liu_inf').men).toBe(472);
  });

  it('天时 replaces shared weather and immediately changes both sides power', () => {
    const b = isolatedBattle();
    putUnit(b, 0, 'cav');
    b.terrain = 'plain'; b.weather = 'clear';
    const beforeAtk = sidePower(b, 0);
    const wind = giveTactic(b, 0, 'zhi_tianshi');
    b.activeSide = 0;
    expect(targetOptions(b, 0, getCardDef('zhi_tianshi')).map((t) => t.type === 'weather' ? t.weather : '')).toEqual(['rain', 'wind', 'fog']);
    play(b, 0, wind, weatherTarget('wind'));
    declineUntilResolved(b);
    expect(b.weather).toBe('wind');
    expect(sidePower(b, 0)).toBeGreaterThan(beforeAtk); // clear 6.0 → wind 6.6
    expect(b.activeSide).toBe(1);
  });
});

describe('normal  武力/兵力 constraints', () => {
  it('enforces arm restrictions for 坚阵 (infantry), 冲锋 (cavalry), 协同作战 and caps by available valid targets', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const inf = putUnit(b, 0, 'inf'); const cav = putUnit(b, 0, 'cav'); const arc = putUnit(b, 0, 'arc');
    const jz = giveTactic(b, 0, 'wu_jianzhen'); const cf = giveTactic(b, 0, 'wu_chongfeng');
    expect(targetOptions(b, 0, getCardDef('wu_jianzhen')).map((t) => t.type === 'unit' ? t.iid : '')).toEqual([inf]);
    expect(targetOptions(b, 0, getCardDef('wu_chongfeng')).map((t) => t.type === 'unit' ? t.iid : '')).toEqual([cav]);
    expect(() => play(b, 0, jz, unitTarget(cav))).toThrow(/不合法|目标/);
    expect(() => play(b, 0, cf, unitTarget(inf))).toThrow(/不合法|目标/);
    play(b, 0, cf, unitTarget(cav));
    expect(unitByDef(b, 0, 'unit_cao_cav').flatBonus).toBe(3);
    b.activeSide = 0;
    // Add a second infantry ally so target inf has 1 other infantry → rally +1.
    putUnit(b, 0, 'inf'); b.activeSide = 0;
    play(b, 0, giveTactic(b, 0, 'wu_xietong'), unitTarget(inf));
    const first = b.units.find((u) => u.iid === inf)!;
    expect(first.flatBonus).toBe(1);
    const secondInf = b.units.filter((u) => u.arm === 'inf' && u.owner === 0 && u.iid !== inf)[0];
    expect(secondInf.flatBonus).toBe(0);
    void arc;
  });

  it("rejects opponent's units, nonexistent cards and passive response cards as normal plays", () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const enemy = giveUnit(b, 1, 'inf');
    const jl = giveTactic(b, 0, 'wu_jili');
    expect(() => play(b, 0, jl, unitTarget(enemy))).toThrow();
    const shipo = giveTactic(b, 0, 'zhi_shipo');
    const fanjian = giveTactic(b, 0, 'zhi_fanjian');
    expect(targetOptions(b, 0, getCardDef('zhi_shipo'))).toEqual([]);
    expect(legalNormalCards(b, 0)).not.toContain(shipo);
    expect(legalNormalCards(b, 0)).not.toContain(fanjian);
    expect(() => play(b, 0, shipo, NONE)).toThrow();
    expect(() => play(b, 0, 'not-a-card', NONE)).toThrow();
  });

  it('computes 协同作战 from other same-arm allies only, at resolution time', () => {
    const b = isolatedBattle();
    b.activeSide = 0;
    const i1 = putUnit(b, 0, 'cav'); const i2 = putUnit(b, 0, 'cav'); const i3 = putUnit(b, 0, 'arc');
    play(b, 0, giveTactic(b, 0, 'wu_xietong'), unitTarget(i1));
    expect(b.units.find((u) => u.iid === i1)!.flatBonus).toBe(1); // only i2 is another cavalry
    expect(b.units.find((u) => u.iid === i2)!.flatBonus).toBe(0);
    expect(b.units.find((u) => u.iid === i3)!.flatBonus).toBe(0);
  });
});

void applyBattleAction;
void enumerateNormalPlays;
void respond;
void (null as unknown as Arm);
