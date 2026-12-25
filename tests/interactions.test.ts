import { describe, expect, it } from 'vitest';
import { applyBattleAction, eligibleResponses, enumerateNormalPlays, sidePower } from '../src/game/battle';
import { getCardDef } from '../src/game/catalog';
import type { BattleState } from '../src/game/types';
import { armTarget, declineUntilResolved, giveTactic, giveUnit, isolatedBattle, NONE, play, putUnit, respond, unitByDef, unitTarget } from './battle-helpers';

function emptyBoard(seed = 777): BattleState {
  return isolatedBattle({ seed });
}

describe('空营计 deployment blockade', () => {
  it('resolves as a counterable scheme, blocks normal deployment in the chosen row, allows others, and expires after the victim turn', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    const qi = giveUnit(b, 1, 'inf');
    const qc = giveUnit(b, 1, 'cav');
    play(b, 0, lock, armTarget('inf'));
    expect(b.response?.priority).toBe(1);
    expect(b.sides[0].discard).toContain(lock);
    expect(b.sides[1].locks).toHaveLength(0); // not yet resolved while window open
    declineUntilResolved(b);
    expect(b.sides[1].locks).toHaveLength(1);
    expect(b.sides[1].locks[0]).toMatchObject({ arm: 'inf', life: 1 });
    expect(b.activeSide).toBe(1);
    expect(enumerateNormalPlays(b, 1).map((p) => p.cardIid)).toEqual([qc]);
    expect(() => play(b, 1, qi, NONE)).toThrow();
    expect(b.activeSide).toBe(1); // illegal action did not finish turn or expire the lock
    play(b, 1, qc, NONE);
    expect(b.activeSide).toBe(0);
    expect(b.sides[1].locks).toHaveLength(0);
    expect(b.sides[1].passed).toBe(false);
  });

  it('does not affect already deployed units: existing row still contributes power and can be buffed while locked', () => {
    const b = emptyBoard();
    b.activeSide = 1;
    const cav = giveUnit(b, 1, 'cav');
    play(b, 1, cav, NONE); // active → 0
    const existingCav = unitByDef(b, 1, 'unit_liu_cav');
    const powerBefore = sidePower(b, 1);
    // Give attacker the lock and buff; manually it's attacker's turn already.
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    play(b, 0, lock, armTarget('cav'));
    declineUntilResolved(b);
    // Q is now active with an existing cavalry unit despite blocked row.
    expect(b.sides[1].locks[0].arm).toBe('cav');
    const buff = giveUnit(b, 1, 'inf');
    const other = giveTactic(b, 1, 'wu_jili');
    expect(eligibleResponses(b, 1)).toEqual([]);
    expect(sidePower(b, 1)).toBe(powerBefore);
    // Existing unit remains legal buff target even though its row cannot accept new units.
    b.activeSide = 1;
    play(b, 1, other, unitTarget(existingCav.iid));
    expect(existingCav.flatBonus).toBe(2);
    expect(b.sides[1].locks).toHaveLength(0);
    expect(b.sides[1].hand).toContain(buff); // inf still blocked but can be played next turn
  });

  it('blocks extra deployment in the locked row: 强行军 may only use a legal unlocked troop', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lockedInf = giveUnit(b, 0, 'inf');
    giveUnit(b, 0, 'cav');
    const march = giveTactic(b, 0, 'wu_qiangxingjun');
    b.sides[0].locks.push({ owner: 0, arm: 'inf', life: 1 });
    play(b, 0, march, NONE);
    expect(b.bonusDeploy).toBe(1);
    expect(b.activeSide).toBe(0);
    const legal = enumerateNormalPlays(b, 0).map((p) => b.cards[p.cardIid].arm);
    expect(legal).toEqual(['cav']);
    expect(() => play(b, 0, lockedInf, NONE)).toThrow();
    // Use the only legal bonus card.
    const cavIid = b.sides[0].hand.find((iid) => b.cards[iid].arm === 'cav')!;
    play(b, 0, cavIid, NONE);
    expect(b.sides[0].locks).toHaveLength(0); // own turn now ended
  });
});

describe('response window and LIFO counter chains', () => {
  it('空营计 → 识破 cancels the scheme, consumes cards and still spends the original normal action', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    const shipo = giveTactic(b, 1, 'zhi_shipo');
    giveUnit(b, 1, 'inf');
    play(b, 0, lock, armTarget('inf'));
    expect(b.response?.priority).toBe(1);
    expect(eligibleResponses(b, 1)).toContain(shipo);
    respond(b, 1, shipo);
    expect(b.response?.stack.map((e) => e.defId)).toEqual(['zhi_kongying', 'zhi_shipo']);
    expect(b.roundActions).toBe(0); // still resolving
    declineUntilResolved(b);
    expect(b.response).toBeNull();
    expect(b.sides[1].locks).toHaveLength(0);
    expect(b.sides[1].discard).toContain(shipo);
    expect(b.sides[0].discard).toContain(lock);
    expect(b.roundActions).toBe(1);
    expect(b.activeSide).toBe(1);
    expect(b.sides[1].hand.filter((iid) => b.cards[iid].arm)).toHaveLength(1);
  });

  it('空营计 → 识破 → 反间 resolves in reverse so the lock survives; all played cards go to discard', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    const shipo = giveTactic(b, 1, 'zhi_shipo');
    const fanjian = giveTactic(b, 0, 'zhi_fanjian');
    giveUnit(b, 1, 'inf');
    play(b, 0, lock, armTarget('inf'));
    respond(b, 1, shipo);
    expect(b.response?.priority).toBe(0);
    expect(eligibleResponses(b, 0)).toEqual([fanjian]);
    respond(b, 0, fanjian);
    expect(b.response?.priority).toBe(1);
    expect(eligibleResponses(b, 1)).toEqual([]); // no more counters in hand
    expect(b.activeSide).toBe(0); // responder did not gain/consume a normal turn
    declineUntilResolved(b);
    expect(b.response).toBeNull();
    expect(b.sides[1].locks).toHaveLength(1);
    expect(b.sides[1].locks[0].arm).toBe('inf');
    expect(b.sides[0].discard).toEqual(expect.arrayContaining([lock, fanjian]));
    expect(b.sides[1].discard).toContain(shipo);
    expect(b.activeSide).toBe(1);
    expect(b.roundActions).toBe(1);
    expect(b.bonusDeploy).toBe(0);
  });

  it('supports a four-layer counter chain: the last 反间 cancels the first one', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    const shipo = giveTactic(b, 1, 'zhi_shipo');
    const fan1 = giveTactic(b, 0, 'zhi_fanjian');
    const fan2 = giveTactic(b, 1, 'zhi_fanjian');
    play(b, 0, lock, armTarget('inf'));
    respond(b, 1, shipo);
    respond(b, 0, fan1);
    respond(b, 1, fan2);
    expect(b.response?.priority).toBe(0);
    expect(eligibleResponses(b, 0)).toEqual([]);
    declineUntilResolved(b);
    expect(b.sides[1].locks).toHaveLength(0); // fan2 cancels fan1 → shipo cancels lock
    expect(b.response).toBeNull();
  });

  it('offers only valid counters and does not treat Passed or unaffected sides as able to respond', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    giveUnit(b, 1, 'inf');
    const wrong = giveTactic(b, 1, 'zhi_fanjian'); // no counter on stack to反间
    const lock = giveTactic(b, 0, 'zhi_kongying');
    play(b, 0, lock, armTarget('inf'));
    expect(eligibleResponses(b, 1)).toEqual([]);
    expect(wrong).toBeTruthy();
    const b2 = emptyBoard();
    b2.activeSide = 0;
    putUnit(b2, 1, 'inf');
    const fire2 = giveTactic(b2, 0, 'zhi_huogong');
    giveTactic(b2, 1, 'zhi_shipo');
    b2.sides[1].passed = true;
    play(b2, 0, fire2, armTarget('inf'));
    expect(eligibleResponses(b2, 1)).toEqual([]);
    respond(b2, 1, null); // a passed side cannot play a counter; its only legal response is declining
    expect(b2.response?.priority).toBe(0);
    expect(eligibleResponses(b2, 1)).toEqual([]);
    respond(b2, 0, null);
    expect(b2.response).toBeNull();
  });

  it('does not allow 识破 to counter martial buffs and rejects playing response-only cards as normal actions', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const inf = putUnit(b, 0, 'inf');
    const shipo = giveTactic(b, 0, 'zhi_shipo');
    const jili = giveTactic(b, 0, 'wu_jili');
    expect(() => play(b, 0, shipo, NONE)).toThrow();
    play(b, 0, jili, unitTarget(inf));
    expect(b.response).toBeNull(); // no response window for a martial card
    expect(b.activeSide).toBe(1);
    expect(b.sides[0].hand).toContain(shipo); // remains unplayable until a target exists
  });

  it('only the most recently played counterable card is the target; another counter can cancel the first 反间', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const lock = giveTactic(b, 0, 'zhi_kongying');
    const shipo = giveTactic(b, 1, 'zhi_shipo');
    const fan1 = giveTactic(b, 0, 'zhi_fanjian');
    giveUnit(b, 1, 'inf');
    play(b, 0, lock, armTarget('inf'));
    respond(b, 1, shipo);
    expect(eligibleResponses(b, 0)).toContain(fan1);
    respond(b, 0, fan1);
    expect(b.response?.priority).toBe(1);
    // Top is now AI's own? It belongs to side0 (反间), so side1 still has a valid target type (counter), but no card left.
    expect(eligibleResponses(b, 1)).toEqual([]);
    declineUntilResolved(b);
    expect(b.sides[1].locks).toHaveLength(1);
  });
});

describe('forced deployment (诱敌 / 调虎离山)', () => {
  it('randomly selects only an opponent troop card, deploys it under the opponent control without spending their action', () => {
    const b = emptyBoard(1337);
    b.activeSide = 0;
    const youdi = giveTactic(b, 0, 'zhi_youdi');
    const qInf = giveUnit(b, 1, 'inf');
    const qCav = giveUnit(b, 1, 'cav');
    const qBuff = giveTactic(b, 1, 'wu_jili');
    giveUnit(b, 0, 'inf'); // for future defender's turn
    play(b, 0, youdi, NONE);
    expect(b.response?.priority).toBe(1);
    declineUntilResolved(b);
    const qUnits = b.units.filter((u) => u.owner === 1);
    expect(qUnits).toHaveLength(1);
    expect(['inf', 'cav']).toContain(qUnits[0].arm);
    expect(qUnits[0].men).toBe(500);
    expect(b.sides[1].hand.filter((i) => i === qInf || i === qCav)).toHaveLength(1);
    expect(b.sides[1].hand).toContain(qBuff);
    expect(b.sides[1].passed).toBe(false);
    expect(b.activeSide).toBe(1); // caster's action done; victim now takes normal turn
    expect(b.roundActions).toBe(1);
    expect(b.sides[0].discard).toContain(youdi);
  });

  it('still consumes 诱敌 if the randomly selected troop row is blocked, leaving it in the opponent hand', () => {
    const b = emptyBoard(42);
    b.activeSide = 0;
    const youdi = giveTactic(b, 0, 'zhi_youdi');
    const qInf = giveUnit(b, 1, 'inf');
    b.sides[1].locks.push({ owner: 1, arm: 'inf', life: 1 });
    play(b, 0, youdi, NONE);
    declineUntilResolved(b);
    expect(b.units.filter((u) => u.owner === 1)).toHaveLength(0);
    expect(b.sides[1].hand).toEqual([qInf]);
    expect(b.sides[0].discard).toContain(youdi);
    expect(b.activeSide).toBe(1);
  });

  it('is illegal when opponent has no troop card in hand', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const youdi = giveTactic(b, 0, 'zhi_youdi');
    giveTactic(b, 1, 'wu_jili');
    giveTactic(b, 1, 'zhi_guanxing');
    expect(enumerateNormalPlays(b, 0).map((p) => p.cardIid)).not.toContain(youdi);
    expect(() => play(b, 0, youdi, NONE)).toThrow();
  });

  it('调虎离山 forces only the named arm, never another arm from the opponent hand', () => {
    const b = emptyBoard(999);
    b.activeSide = 0;
    const tiaohu = giveTactic(b, 0, 'zhi_tiaohu');
    const qInf = giveUnit(b, 1, 'inf');
    const qCav = giveUnit(b, 1, 'cav');
    const qArc = giveUnit(b, 1, 'arc');
    play(b, 0, tiaohu, armTarget('arc'));
    declineUntilResolved(b);
    const deployed = b.units.filter((u) => u.owner === 1);
    expect(deployed).toHaveLength(1);
    expect(deployed[0].arm).toBe('arc');
    expect(b.sides[1].hand).toEqual(expect.arrayContaining([qInf, qCav]));
    expect(b.sides[1].hand).not.toContain(qArc);
  });

  it('does not spend the victim card if chosen row is locked', () => {
    const b = emptyBoard();
    b.activeSide = 0;
    const tiaohu = giveTactic(b, 0, 'zhi_tiaohu');
    const qCav = giveUnit(b, 1, 'cav');
    b.sides[1].locks.push({ owner: 1, arm: 'cav', life: 1 });
    play(b, 0, tiaohu, armTarget('cav'));
    declineUntilResolved(b);
    expect(b.units.filter((u) => u.owner === 1)).toHaveLength(0);
    expect(b.sides[1].hand).toContain(qCav);
    expect(b.sides[0].discard).toContain(tiaohu);
  });
});

void applyBattleAction;
void getCardDef;
