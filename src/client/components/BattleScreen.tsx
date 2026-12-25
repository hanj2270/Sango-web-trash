import { useEffect, useState, type CSSProperties } from 'react';
import {
  AlertTriangle, BookOpen, Check, ChevronRight, CloudFog, CloudRain, Crown, Flame, Home, LoaderCircle, LockKeyhole,
  Shield, Sparkles, Sun, Swords, Wind, X
} from 'lucide-react';
import type { Arm, BattleAction, BattleSide, BattleState, BattleUnit, CampaignAction, SaveSnapshot, Side, Target } from '../../game/types';
import { eligibleResponses, enumerateNormalPlays, sidePower, targetMode, topStackEntry, unitPower } from '../../game/battle';
import { getCardDef } from '../../game/catalog';
import { ARM_LABEL, ARM_ORDER, FACTIONS, FACTIONS_BY_ID, OFFICER_DEFS, TERRAIN_LABEL, TERRAIN_RULES, WEATHER_LABEL, WEATHER_RULES } from '../viewData';
import { ARM_GLYPH, signed } from '../format';
import { CardBack, CardFace } from './CardFace';
import { ConfirmDialog } from './ActionDialogs';

export interface BattleProps {
  snapshot: SaveSnapshot;
  busy: boolean;
  conflict: string | null;
  onAct: (action: CampaignAction | BattleAction) => Promise<{ ok: boolean; error?: string }>;
  onExit: () => void;
  onCodex: () => void;
}

const WEATHER_ICON: Record<string, typeof Sun> = { clear: Sun, rain: CloudRain, wind: Wind, fog: CloudFog };

export function BattleScreen({ snapshot, busy, conflict, onAct, onExit, onCodex }: BattleProps) {
  const state = snapshot.state;
  const ctx = state.siege!;
  const battle = ctx.battle;
  const human: Side = battle.attackerFactionId === state.playerFactionId ? 0 : 1;
  const opp: Side = (1 - human) as Side;
  const my = battle.sides[human];
  const their = battle.sides[opp];
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmPass, setConfirmPass] = useState(false);

  useEffect(() => { setSelected(null); setError(null); setConfirmPass(false); }, [snapshot.version]);
  useEffect(() => { if (conflict) { setSelected(null); setError(conflict); } }, [conflict]);

  const rw = battle.response;
  const waiting = !!rw && rw.priority === human && !battle.settled;
  const eligible = waiting ? eligibleResponses(battle, human) : [];
  const needResponse = waiting && eligible.length > 0;
  const legalPlays = !rw && battle.activeSide === human && !my.passed && !battle.settled ? enumerateNormalPlays(battle, human) : [];
  const canNormal = legalPlays.length > 0;
  const myPlayable = new Set(legalPlays.map((p) => p.cardIid));
  const selectedDef = selected ? getCardDef(battle.cards[selected].defId) : null;
  const selectedPlays = selected ? legalPlays.filter((p) => p.cardIid === selected) : [];
  const selectedIsResponse = !!(needResponse && selected && eligible.includes(selected));
  const unitTargets = new Map<string, string>();
  for (const p of selectedPlays) if (p.target.type === 'unit') unitTargets.set(p.target.iid, p.target.iid);
  const armTargets = new Map<Arm, Target>();
  for (const p of selectedPlays) if (p.target.type === 'arm') armTargets.set(p.target.arm, p.target);
  const weatherTargets = selectedPlays.map((p) => p.target).filter((t): t is Extract<Target, { type: 'weather' }> => t.type === 'weather');
  const noTargetPlay = selectedPlays.find((p) => p.target.type === 'none');
  const selectedMode = selectedDef ? targetMode(selectedDef) : null;
  const rowOwner: Side | null = selectedMode === 'ownArm' ? human : (selectedMode === 'enemyArm' || selectedMode === 'enemyHandArm') ? opp : null;

  const submit = async (action: BattleAction) => {
    if (busy) return;
    setError(null);
    const r = await onAct(action);
    if (!r.ok) setError(r.error ?? '此令未成，请另择合法目标');
    else { setSelected(null); setConfirmPass(false); }
  };
  const chooseCard = (iid: string) => {
    if (busy) return;
    setError(null);
    if (needResponse) {
      if (eligible.includes(iid)) setSelected(iid);
      else setError('这张牌现在不能响应栈顶计谋');
      return;
    }
    if (!legalPlays.some((p) => p.cardIid === iid)) {
      setError(waiting ? '请等待对手完成响应' : battle.sides[human].passed ? '你已鸣金，不可再出牌' : '此牌当前没有合法目标或行动时机，请选择其它牌或鸣金');
      return;
    }
    setSelected((cur) => cur === iid ? null : iid);
  };
  const clickUnit = (u: BattleUnit) => {
    if (!selected || !unitTargets.has(u.iid)) return;
    void submit({ type: 'PLAY_CARD', cardIid: selected, target: { type: 'unit', iid: u.iid } });
  };
  const clickRow = (side: Side, arm: Arm) => {
    if (!selected || rowOwner !== side || !armTargets.has(arm)) return;
    void submit({ type: 'PLAY_CARD', cardIid: selected, target: armTargets.get(arm)! });
  };
  const playNone = () => { if (selected && noTargetPlay) void submit({ type: 'PLAY_CARD', cardIid: selected, target: { type: 'none' } }); };
  const respondSelected = () => { if (selected && selectedIsResponse) void submit({ type: 'RESPOND', cardIid: selected }); };

  const attackerDef = FACTIONS_BY_ID[battle.attackerFactionId];
  const defenderDef = FACTIONS_BY_ID[battle.defenderFactionId];
  const p0 = sidePower(battle, 0);
  const p1 = sidePower(battle, 1);
  const terrain = TERRAIN_RULES[battle.terrain];
  const weather = WEATHER_RULES[battle.weather];
  const WeatherIcon = WEATHER_ICON[battle.weather] ?? Sun;
  const aScore = human === 0;
  const myLabel = aScore ? '攻方' : '守方';
  const oppLabel = aScore ? '守方' : '攻方';
  const top = topStackEntry(battle);
  const topDef = top ? getCardDef(top.defId) : null;

  return (
    <div className="battle-screen" style={{ '--my-color': aScore ? attackerDef.color : defenderDef.color, '--foe-color': aScore ? defenderDef.color : attackerDef.color } as CSSProperties}>
      <header className="battle-header">
        <div className="battle-title">
          <span className="brand-seal small">烽</span>
          <div><p className="eyebrow">接敌 · 卡牌对局</p><h1>{battle.targetCityName}之战</h1></div>
        </div>
        <div className="powerboard">
          <div className={`power-side ${aScore ? 'is-me' : ''}`} style={{ '--fcolor': attackerDef.color } as CSSProperties}>
            <span><i></i>{attackerDef.name} · 攻方{aScore && <em>你</em>}</span>
            <b>{p0.toFixed(1)}</b>
            <small>主将 {OFFICER_DEFS[battle.sides[0].commanderId]?.name}</small>
          </div>
          <div className="power-vs"><Swords size={18} /><span>{p0 === p1 ? '势均力敌' : p0 > p1 ? '攻方领先' : '守方领先'} <small>差 {Math.abs(p0 - p1).toFixed(1)}</small></span></div>
          <div className={`power-side defender ${!aScore ? 'is-me' : ''}`} style={{ '--fcolor': defenderDef.color } as CSSProperties}>
            <span><i></i>{defenderDef.name} · 守方{!aScore && <em>你</em>}</span>
            <b>{p1.toFixed(1)}</b>
            <small>主将 {OFFICER_DEFS[battle.sides[1].commanderId]?.name}</small>
          </div>
        </div>
        <div className="battle-env">
          <div className="env-chip terrain"><span>{TERRAIN_LABEL[battle.terrain]}</span><b>{terrain.title}</b><small>步×{terrain.arms.inf} 弓×{terrain.arms.arc} 骑×{terrain.arms.cav}</small></div>
          <div className="env-chip weather"><WeatherIcon size={16} /><span>{WEATHER_LABEL[battle.weather]}</span><b>{weather.title}</b><small>步×{weather.arms.inf} 弓×{weather.arms.arc} 骑×{weather.arms.cav}</small></div>
        </div>
        <div className="battle-head-actions">
          <button type="button" className="hud-btn" onClick={onCodex}><BookOpen size={16} /><span>规则</span></button>
          <button type="button" className="hud-btn" onClick={onExit}><Home size={16} /><span>暂离</span></button>
        </div>
      </header>
      {conflict && <div className="sync-banner" role="status"><AlertTriangle size={16} />{conflict}</div>}
      <div className="battle-main">
        <section className="battle-stage panel-scroll">
          <ArmyZone battle={battle} side={opp} human={human} targetIds={unitTargets} selectableArms={rowOwner === opp ? new Set(armTargets.keys()) : new Set()} onRow={clickRow} onUnit={clickUnit} />
          <div className="field-divider">
            <span className="divider-line"></span><div className="field-center"><LockKeyhole size={13} /><span>共享战场</span><i>·</i><span>地形与天气同时作用于双方</span></div><span className="divider-line"></span>
          </div>
          <ArmyZone battle={battle} side={human} human={human} targetIds={unitTargets} selectableArms={rowOwner === human ? new Set(armTargets.keys()) : new Set()} onRow={clickRow} onUnit={clickUnit} />
        </section>
        <aside className="battle-side">
          <div className={`turn-card ${needResponse ? 'is-response' : canNormal ? 'is-my-turn' : my.passed ? 'is-passed' : ''}`}>
            <div className="turn-top"><span className="turn-orb"></span><div><small>{battle.settled ? '已鸣金' : needResponse ? '响应窗口' : canNormal ? (battle.bonusDeploy ? '强行军 · 额外部署' : '轮到你行动') : my.passed ? '你已鸣金' : '对手行动中'}</small><b>{needResponse ? '对手之计，待你应对' : canNormal ? (battle.bonusDeploy ? '立即额外部署一张兵力牌' : '择牌而发，或鸣金收兵') : '静候对手落子'}</b></div></div>
            {canNormal && !battle.bonusDeploy && <p>正常交替阶段：你与对手各完成一次行动后，未鸣金且手牌不足5张者补至5张。奖励部署不计入战斗轮。</p>}
            {battle.bonusDeploy === 1 && <p>本回合还须从手牌部署一张合法兵力牌（受空营封锁限制），随后才换手；也可鸣金放弃。</p>}
            {needResponse && <p>请选择一张反制牌并确认，或不出牌让对手计谋按逆序结算。</p>}
          </div>
          {rw && (
            <div className="stack-panel">
              <div className="side-heading"><Sparkles size={14} /><span>结算栈 · 后进先出</span><small>优先：{rw.priority === human ? '你' : '对手'}</small></div>
              <div className="stack-list">
                {[...rw.stack].reverse().map((e, idx) => {
                  const d = getCardDef(e.defId); const owner = battle.sides[e.owner].factionId;
                  return <div key={e.cardIid} className={`stack-entry ${e.cancelled ? 'is-cancelled' : ''} ${idx === 0 ? 'is-top' : ''}`}><span style={{ background: FACTIONS_BY_ID[owner].color }}>{idx === rw.stack.length - 1 ? '底' : idx === 0 ? '顶' : '链'}</span><div><b>【{d.name}】</b><small>{FACTIONS_BY_ID[owner].name}{e.cancelled ? ' · 已被抵消' : e.counterTarget ? ' · 反制' : ''}</small></div>{e.cancelled && <X size={14} />}</div>;
                })}
              </div>
            </div>
          )}
          <div className="locks-panel">
            <div className="side-heading"><LockKeyhole size={14} /><span>持续状态</span></div>
            {battle.terrain === 'forest' && <div className="lock-pill terrain-pill">密林：火攻伤害×{terrain.fire} {battle.weather === 'wind' && '· 风助火势×1.5'}</div>}
            {battle.sides.every((s) => s.locks.length === 0) ? <small className="no-lock">无进行中的封锁效果</small> : battle.sides.flatMap((s, si) => s.locks.map((l, i) => <div key={`${si}-${l.arm}-${i}`} className="lock-pill"><span style={{ background: FACTIONS_BY_ID[s.factionId].color }}></span>{FACTIONS_BY_ID[s.factionId].name} · {ARM_LABEL[l.arm]}列被【空营计】封锁 <b>{l.life}层</b></div>))}
            {battle.sides.some((s) => s.passed) && <div className="lock-pill pass-pill">{FACTIONS_BY_ID[battle.sides.findIndex((s) => s.passed) === 0 ? battle.attackerFactionId : battle.defenderFactionId].name} 已鸣金，不再补牌或响应</div>}
          </div>
          <div className="battle-log-panel">
            <div className="side-heading"><Swords size={14} /><span>战局纪要</span><small>{battle.log.length}条</small></div>
            <div className="battle-log" aria-live="polite">
              {[...battle.log].reverse().slice(0, 30).map((l) => <p key={l.seq} className={`log-${l.kind} ${l.side !== undefined ? (l.side === human ? 'mine' : 'theirs') : ''}`}>{l.text}</p>)}
            </div>
          </div>
          <div className="pile-summary"><span>牌库 <b>{my.deck.length}</b></span><span>弃牌 <b>{my.discard.length}</b></span><span>敌方手牌 <b>{their.hand.length}</b></span></div>
        </aside>
      </div>
      <footer className="hand-zone">
        <div className="hand-head">
          <div><Crown size={15} /><b>你的手牌</b><span>{my.hand.length} / 8</span><small>兵力牌部署后成为真实单位；计谋牌打出即入弃牌堆</small></div>
          <div className="hand-backs"><CardBack count={their.hand.length} small /><span>对手手牌 · 牌库{their.deck.length}</span></div>
        </div>
        <div className="hand-row">
          <div className="hand-cards">
            {my.hand.length === 0 && <div className="hand-empty">手中已无牌。</div>}
            {my.hand.map((iid) => {
              const inst = battle.cards[iid]; const def = getCardDef(inst.defId);
              const playable = needResponse ? eligible.includes(iid) : myPlayable.has(iid);
              const isSel = selected === iid;
              const kind = inst.arm ? 'unit' : def.kind === 'zhi' || def.responseOnly ? 'zhi' : def.kind === 'signature' ? 'wu' : def.kind;
              return <div key={iid} className={`hand-slot ${isSel ? 'is-picked' : ''} ${!playable ? 'cannot-play' : 'can-play'} ${needResponse && playable ? 'is-response-ready' : ''}`} data-card={def.id}>
                <CardFace def={def} instance={inst} size="hand" selected={isSel} playable={playable} dimmed={!playable} onClick={() => chooseCard(iid)} />
                {isSel && <span className="pick-mark"><Check size={11} /> 已选</span>}
              </div>;
            })}
          </div>
          <div className="play-panel">
            {needResponse ? (
              <>
                <div className="play-hint"><Sparkles size={16} /><div><b>对方打出【{topDef?.name}】</b><small>{selectedIsResponse ? `将打出反制【${selectedDef?.name}】` : eligible.length ? '选择一张反制牌，或不出牌。' : '无牌可反，静观其变。'}</small></div></div>
                {selectedIsResponse && <button type="button" className="btn btn-primary btn-play" disabled={busy} onClick={respondSelected}>{busy ? <LoaderCircle size={16} className="spin" /> : <Shield size={16} />} 确认反制【{selectedDef?.name}】</button>}
                <button type="button" className="btn btn-ghost btn-decline" disabled={busy} onClick={() => submit({ type: 'RESPOND', cardIid: null })}>不出牌 · 静观其变</button>
              </>
            ) : (
              <>
                <div className="play-hint">
                  {battle.bonusDeploy ? <Sparkles className="gold-text" size={17} /> : selectedDef ? <Flame size={17} /> : <Crown size={17} />}
                  <div><b>{battle.bonusDeploy ? '强行军 · 额外部署' : selectedDef ? `已选【${selectedDef.name}】` : canNormal ? '请选择一张手牌' : '当前无可用手牌'}</b><small>{selectedDef ? (canAutoOrTarget(selectedDef, selectedPlays) ? selectedDef.desc : '请在战场上点击高亮目标') : canNormal ? '高亮卡牌可用；选中后若需目标，战场将以金光标出。' : '若已鸣金则只能等对手行动；否则请鸣金。'}</small></div>
                </div>
                {selectedDef && weatherTargets.length > 0 && <div className="weather-choices">{weatherTargets.map((t) => t.type === 'weather' ? <button type="button" key={t.weather} className="btn btn-ghost btn-small" disabled={busy} onClick={() => submit({ type: 'PLAY_CARD', cardIid: selected!, target: t })}>{WEATHER_LABEL[t.weather]} · {WEATHER_RULES[t.weather].title}</button> : null)}</div>}
                {selectedDef && noTargetPlay && weatherTargets.length === 0 && <button type="button" className="btn btn-primary btn-play" data-testid="play-selected" disabled={busy} onClick={playNone}>{busy ? <LoaderCircle size={16} className="spin" /> : <Swords size={16} />} {selectedDef.kind === 'unit' ? '部署' : '打出'}【{selectedDef.name}】</button>}
                {selectedDef && weatherTargets.length === 0 && !noTargetPlay && <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setSelected(null)}>取消选牌</button>}
                {canNormal && <button type="button" className="btn btn-pass" data-testid="pass-button" disabled={busy} onClick={() => setConfirmPass(true)}>鸣金收兵 <small>Pass · 不可撤回</small></button>}
              </>
            )}
          </div>
        </div>
        {error && <div className="battle-error" role="alert"><AlertTriangle size={15} />{error}</div>}
        {busy && <div className="battle-thinking"><LoaderCircle size={15} className="spin" /> 对手正在斟酌牌路…</div>}
      </footer>
      {confirmPass && (
        <ConfirmDialog title="鸣金收兵？" eyebrow="Pass · 一经鸣金，不可撤回" confirmLabel="确认鸣金 · 放弃后续行动" busy={busy} onClose={() => setConfirmPass(false)} onConfirm={() => submit({ type: 'PASS' })}>
          <p className="dialog-note">鸣金后你<b>不能再出牌、使用额外部署或响应反制</b>，仍会承受对手后续效果。对手可继续连续出牌且不触发战斗轮补牌。双方都鸣金后立即比较有效战力。</p>
          <div className="endturn-preview"><div><span>我方战力</span><b>{aScore ? p0.toFixed(1) : p1.toFixed(1)}</b></div><div><span>对方战力</span><b>{aScore ? p1.toFixed(1) : p0.toFixed(1)}</b></div><div><span>手牌 / 牌库</span><b>{my.hand.length} / {my.deck.length}</b></div></div>
        </ConfirmDialog>
      )}
    </div>
  );
}

function canAutoOrTarget(def: ReturnType<typeof getCardDef>, plays: Array<{ target: Target }>): boolean {
  return plays.some((p) => p.target.type === 'none');
}

interface ArmyProps {
  battle: BattleState; side: Side; human: Side; targetIds: Map<string, string>; selectableArms: Set<Arm>;
  onRow: (side: Side, arm: Arm) => void; onUnit: (u: BattleUnit) => void;
}

function ArmyZone({ battle, side, human, targetIds, selectableArms, onRow, onUnit }: ArmyProps) {
  const bs = battle.sides[side]; const fac = FACTIONS_BY_ID[bs.factionId];
  const isHuman = side === human;
  return (
    <div className={`army-zone ${isHuman ? 'is-own' : 'is-enemy'}`} style={{ '--army-color': fac.color, '--army-accent': fac.accent } as CSSProperties}>
      <div className="army-head">
        <div><span className="army-side-tag">{side === 0 ? '攻方' : '守方'}</span><b style={{ color: fac.color }}>{fac.name}</b>{isHuman && <em>你的军队</em>}<small>主将 {OFFICER_DEFS[bs.commanderId]?.name}{bs.officerIds.length > 1 ? ` · 副将 ${bs.officerIds.slice(1).map((id) => OFFICER_DEFS[id].name).join('、')}` : ''}</small></div>
        <div className="army-meta"><span>操练 {bs.training} <small>×{(1 + bs.training / 500).toFixed(2)}</small></span>{side === 1 && <span>城防 {bs.defense} <small>×{(1 + bs.defense / 1000).toFixed(2)}</small></span>}{bs.passed && <em className="passed-chip">已鸣金</em>}</div>
      </div>
      <div className="army-rows">
        {ARM_ORDER.map((arm) => {
          const units = battle.units.filter((u) => u.owner === side && u.arm === arm);
          const selectable = selectableArms.has(arm);
          const armTerrain = TERRAIN_RULES[battle.terrain].arms[arm]; const armWeather = WEATHER_RULES[battle.weather].arms[arm];
          return (
            <div key={arm} className={`battle-row arm-${arm} ${selectable ? 'is-targetable' : ''} ${isHuman ? 'row-own' : 'row-enemy'}`} onClick={() => onRow(side, arm)} role={selectable ? 'button' : undefined} aria-label={`${isHuman ? '我方' : '敌方'}${ARM_LABEL[arm]}列${selectable ? '，可选定为目标' : ''}`}>
              <div className="row-label"><span className="row-glyph">{ARM_GLYPH[arm]}</span><div><b>{ARM_LABEL[arm]}列</b><small>地×{armTerrain} · 天×{armWeather}</small></div><em>{units.length}<small>队</small></em></div>
              <div className="row-units">
                {units.length === 0 && <span className="row-empty">{selectable ? <><Sparkles size={13} /> 点击选定此列为目标</> : '空列 · 尚未部署'}</span>}
                {units.map((u) => <UnitCard key={u.iid} battle={battle} unit={u} targetable={targetIds.has(u.iid)} onClick={() => onUnit(u)} />)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function UnitCard({ battle, unit, targetable, onClick }: { battle: BattleState; unit: BattleUnit; targetable: boolean; onClick: () => void }) {
  const power = unitPower(battle, unit);
  const fac = FACTIONS_BY_ID[battle.sides[unit.owner].factionId];
  const chips: string[] = [];
  if (unit.flatBonus !== 0) chips.push(`${signed(unit.flatBonus)}战力`);
  if (unit.pctBonus !== 0) chips.push(`${unit.pctBonus > 0 ? '+' : ''}${Math.round(unit.pctBonus * 100)}%战力`);
  if (unit.ward > 0) chips.push(`护盾${unit.ward}`);
  return (
    <button type="button" className={`unit-card arm-${unit.arm} ${targetable ? 'is-targetable' : ''}`} style={{ '--uc-color': fac.color } as CSSProperties} onClick={(e) => { if (targetable) { e.stopPropagation(); onClick(); } }} aria-label={`${unit.name}，战力${power}，余兵${unit.men}/${unit.maxMen}${targetable ? '，可作为目标' : ''}`} title={`${unit.name}：${unit.men}/${unit.maxMen}人，当前有效战力${power}${chips.length ? '；' + chips.join('，') : ''}`}>
      <div className="unit-top"><span className="unit-glyph">{ARM_GLYPH[unit.arm]}</span><span className="unit-title"><b>{unit.name}</b><small>{ARM_LABEL[unit.arm]}{unit.maxMen < 500 ? ' · 余数编制' : ''}</small></span><strong className="unit-power">{power.toFixed(1)}</strong></div>
      <div className="unit-menbar"><i style={{ width: `${Math.max(0, Math.min(100, (unit.men / unit.maxMen) * 100))}%` }}></i></div>
      <div className="unit-bottom"><span>{unit.men}<small> / {unit.maxMen}人</small></span><div className="unit-chips">{unit.ward > 0 && <em className="ward">◆ {unit.ward}</em>}{chips.slice(0, 2).map((c) => <em key={c}>{c}</em>)}</div></div>
      {targetable && <span className="target-reticle">选定</span>}
    </button>
  );
}

void AlertTriangle; void Check; void Crown; void FACTIONS; void Shield; void Sparkles;
