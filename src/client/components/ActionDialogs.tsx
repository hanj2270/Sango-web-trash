import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Check, Coins, LoaderCircle, Swords, Wheat, X } from 'lucide-react';
import type { Arm, CampaignAction, CampaignState, DevelopStat, Troops } from '../../game/types';
import { activeOfficers, attackFoodCost, CITY_TROOP_CAP, commandScore, DEV_COST, developmentGain, maxEdictsFor, ownedCities, RECRUIT_BATCH, RECRUIT_COST, troopsTotal } from '../../game/strategy';
import { troopCards } from '../../game/deck';
import { ARM_LABEL, ARM_ORDER, CITIES_BY_ID, FACTIONS_BY_ID, OFFICER_DEFS, TERRAIN_LABEL, TERRAIN_RULES, WEATHER_LABEL, WEATHER_RULES } from '../viewData';
import { signed } from '../format';

export type SubmitAction = (action: CampaignAction) => Promise<string | null>;

export function ModalShell({ children, onClose, busy, className = '', label }: { children: ReactNode; onClose: () => void; busy?: boolean; className?: string; label: string }) {
  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label={label}>
      <div className="modal-scrim" onClick={() => !busy && onClose()}></div>
      <section className={`dialog ornate-frame ${className}`}>{children}</section>
    </div>
  );
}

function DialogHead({ eyebrow, title, icon, onClose, busy }: { eyebrow: string; title: string; icon?: ReactNode; onClose: () => void; busy?: boolean }) {
  return (
    <header className="dialog-head">
      <div><p className="eyebrow">{eyebrow}</p><h2>{icon}{title}</h2></div>
      <button type="button" className="icon-btn" aria-label="关闭" disabled={busy} onClick={onClose}><X size={19} /></button>
    </header>
  );
}

const STAT_META: Record<DevelopStat, { title: string; field: 'agri' | 'commerce' | 'defense' | 'order' | 'training'; stat: 'pol' | 'zhi' | 'lead' | 'cha'; verb: string; note: string; glyph: string }> = {
  agri: { title: '劝农', field: 'agri', stat: 'pol', verb: '劝课农桑', note: '提高农业，增加每月粮入与人口承载。', glyph: '禾' },
  commerce: { title: '兴商', field: 'commerce', stat: 'zhi', verb: '通商惠工', note: '提高商业，增加每月金入。', glyph: '商' },
  defense: { title: '修城', field: 'defense', stat: 'lead', verb: '缮甲治城', note: '提高城防，守城时全体守军有效战力最高+10%。', glyph: '城' },
  order: { title: '安民', field: 'order', stat: 'cha', verb: '抚民安境', note: '提高民心，增加金粮收入与人口增长。低民心时收入更差。', glyph: '民' },
  training: { title: '练兵', field: 'training', stat: 'lead', verb: '训卒练阵', note: '提高训练度，每点训练为出征/守城全军有效战力提供加成（100点=+20%）。', glyph: '练' }
};

export function DevelopDialog({ state, cityId, stat, busy, onClose, onSubmit }: { state: CampaignState; cityId: string; stat: DevelopStat; busy: boolean; onClose: () => void; onSubmit: SubmitAction }) {
  const meta = STAT_META[stat];
  const cost = DEV_COST[stat];
  const fac = state.factions[state.playerFactionId];
  const city = state.cities[cityId];
  const officers = activeOfficers(state, state.playerFactionId, cityId);
  const [officerId, setOfficerId] = useState(() => [...officers].sort((a, b) => OFFICER_DEFS[b.id].stats[meta.stat] - OFFICER_DEFS[a.id].stats[meta.stat])[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const current = city[meta.field];
  const gain = officerId ? developmentGain(stat, officerId) : 0;
  const capGain = Math.min(gain, 100 - current);
  let block: string | null = null;
  if (fac.edicts < 1) block = '本月政令已用尽'; else if (cost.coin && fac.gold < cost.coin) block = '黄金不足'; else if (cost.food && fac.food < cost.food) block = '粮草不足'; else if (current >= 100) block = '此项已臻上限'; else if (!officerId) block = '本城没有可执行政令的武将';
  return (
    <ModalShell onClose={onClose} busy={busy} label={meta.title}>
      <DialogHead eyebrow={`${cityId ? CITIES_BY_ID[cityId].name : ''} · 内政`} title={meta.title} icon={<span className="dialog-glyph">{meta.glyph}</span>} onClose={onClose} busy={busy} />
      <div className="dialog-body">
        <div className="stat-preview">
          <div><span>{meta.verb}</span><b>{current}<small> / 100</small></b></div>
          <ArrowRight size={20} />
          <div className="after"><span>预计达成</span><b>{Math.min(100, current + gain)}</b></div>
          <em className="gain-pill">+{capGain}</em>
        </div>
        <p className="dialog-note">{meta.note} 本次耗 <b>{cost.coin ?? 0} 金</b>{cost.food ? <> / <b>{cost.food} 粮</b></> : null} 与 1 政令。</p>
        <h4 className="field-title">择一驻城武将执行 <small>属性越高，收益越大</small></h4>
        <div className="delegate-list">
          {officers.map((o) => {
            const d = OFFICER_DEFS[o.id]; const g = developmentGain(stat, o.id); const active = officerId === o.id;
            return (
              <button type="button" key={o.id} className={`delegate-option ${active ? 'is-active' : ''}`} onClick={() => setOfficerId(o.id)} aria-pressed={active}>
                <span className="delegate-seal">{d.name.slice(0, 1)}</span>
                <span className="delegate-main"><b>{d.name}</b><small>{d.title} · {meta.stat === 'pol' ? '政治' : meta.stat === 'zhi' ? '智力' : meta.stat === 'lead' ? '统率' : '魅力'} {d.stats[meta.stat]}</small></span>
                <span className="delegate-gain">+{g}</span>
                {active && <Check size={16} />}
              </button>
            );
          })}
        </div>
        {block && <div className="form-error"><AlertTriangle size={15} /> {block}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
      <footer className="dialog-foot">
        <span className="cost-hint">现有 {fac.gold} 金 · {fac.food} 粮 · {fac.edicts} 政令</span>
        <div><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>取消</button><button type="button" className="btn btn-primary" disabled={busy || !!block} onClick={async () => { setError(null); const e = await onSubmit({ type: 'DEVELOP', cityId, stat, officerId }); if (e) setError(e); }}>{busy ? <LoaderCircle size={17} className="spin" /> : <Check size={17} />} 颁令{meta.title}</button></div>
      </footer>
    </ModalShell>
  );
}

export function RecruitDialog({ state, cityId, busy, onClose, onSubmit }: { state: CampaignState; cityId: string; busy: boolean; onClose: () => void; onSubmit: SubmitAction }) {
  const [arm, setArm] = useState<Arm>('inf');
  const [error, setError] = useState<string | null>(null);
  const fac = state.factions[state.playerFactionId];
  const city = state.cities[cityId];
  const existing = troopsTotal(city.troops);
  const after: Troops = { ...city.troops, [arm]: city.troops[arm] + RECRUIT_BATCH };
  let block: string | null = null;
  if (fac.edicts < 1) block = '本月政令已用尽'; else if (existing + RECRUIT_BATCH > CITY_TROOP_CAP) block = '城池驻军将超过10000上限'; else if (troopCards(after).length > 20) block = '余数编制将超过20张兵力牌上限'; else if (city.population < RECRUIT_BATCH) block = '人口不足500'; else if (fac.gold < RECRUIT_COST[arm]) block = '黄金不足';
  const newTraining = Math.round((existing * city.training + RECRUIT_BATCH * 40) / (existing + RECRUIT_BATCH));
  return (
    <ModalShell onClose={onClose} busy={busy} label="征兵">
      <DialogHead eyebrow={`${CITIES_BY_ID[cityId].name} · 军备`} title="征兵五百" icon={<span className="dialog-glyph">兵</span>} onClose={onClose} busy={busy} />
      <div className="dialog-body">
        <p className="dialog-note">每一批征募 <b>500</b> 名真实士兵，扣500人口、黄金与1政令；新兵训练度按40计入，会摊薄本城训练。所征士兵将进入对应兵种列。</p>
        <div className="arm-picker">
          {ARM_ORDER.map((a) => {
            const active = arm === a;
            return <button type="button" key={a} className={`arm-choice arm-${a} ${active ? 'is-active' : ''}`} aria-pressed={active} onClick={() => setArm(a)}>
              <span className="arm-glyph">{a === 'inf' ? '步' : a === 'arc' ? '弓' : '骑'}</span>
              <span><b>{ARM_LABEL[a]}</b><small>500人 · 基础战力{(a === 'cav' ? 5 : 4).toFixed(1)}</small></span>
              <em>{RECRUIT_COST[a]} 金</em>
            </button>;
          })}
        </div>
        <div className="recruit-preview">
          <div><span>驻军变化</span><b>{existing.toLocaleString()} <ArrowRight size={13} /> {(existing + RECRUIT_BATCH).toLocaleString()}</b></div>
          <div><span>训练度</span><b>{city.training} <ArrowRight size={13} /> {newTraining}</b><small>{newTraining < city.training ? '新兵摊薄' : '注入新血'}</small></div>
          <div><span>本城人口</span><b>{city.population.toLocaleString()} <ArrowRight size={13} /> {(city.population - RECRUIT_BATCH).toLocaleString()}</b></div>
        </div>
        {block && <div className="form-error"><AlertTriangle size={15} /> {block}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
      <footer className="dialog-foot">
        <span className="cost-hint"><Coins size={14} /> 现有 {fac.gold} 金 · {fac.edicts} 政令</span>
        <div><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>取消</button><button type="button" className="btn btn-primary" disabled={busy || !!block} onClick={async () => { setError(null); const e = await onSubmit({ type: 'RECRUIT', cityId, arm }); if (e) setError(e); }}>{busy ? <LoaderCircle size={17} className="spin" /> : <Check size={17} />} 征募{ARM_LABEL[arm]}500</button></div>
      </footer>
    </ModalShell>
  );
}

function fits(city: CampaignState['cities'][string], add: Troops): boolean {
  const trial = { inf: city.troops.inf + add.inf, arc: city.troops.arc + add.arc, cav: city.troops.cav + add.cav };
  return troopsTotal(trial) <= CITY_TROOP_CAP && troopCards(trial).length <= 20;
}

export function IntegrateDialog({ state, cityId, busy, onClose, onSubmit }: { state: CampaignState; cityId: string; busy: boolean; onClose: () => void; onSubmit: SubmitAction }) {
  const fac = state.factions[state.playerFactionId];
  const city = state.cities[cityId];
  const initial = useMemo(() => {
    const result: Troops = { inf: 0, arc: 0, cav: 0 };
    for (const arm of ARM_ORDER) {
      let lo = 0, hi = fac.reserve[arm];
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); const trial = { ...result, [arm]: mid }; if (fits(city, trial)) lo = mid; else hi = mid - 1; }
      result[arm] = lo;
    }
    return result;
  }, [cityId, fac.reserve.inf, fac.reserve.arc, fac.reserve.cav, city.troops.inf, city.troops.arc, city.troops.cav]);
  const [amounts, setAmounts] = useState<Troops>(initial);
  const [error, setError] = useState<string | null>(null);
  const totalAdd = troopsTotal(amounts);
  const valid = totalAdd > 0 && fits(city, amounts) && ARM_ORDER.every((a) => amounts[a] <= fac.reserve[a]);
  let block: string | null = null;
  if (fac.edicts < 1) block = '本月政令已用尽'; else if (totalAdd <= 0) block = '请至少调拨1名预备兵'; else if (!fits(city, amounts)) block = '超过城池10000人容量或20张余数兵力牌上限'; else if (!ARM_ORDER.every((a) => amounts[a] <= fac.reserve[a])) block = '调拨数超过预备兵池余量';
  const preview = { inf: city.troops.inf + amounts.inf, arc: city.troops.arc + amounts.arc, cav: city.troops.cav + amounts.cav };
  return (
    <ModalShell onClose={onClose} busy={busy} label="整编预备兵">
      <DialogHead eyebrow={`${CITIES_BY_ID[cityId].name} · 军备`} title="整编预备兵" icon={<span className="dialog-glyph">整</span>} onClose={onClose} busy={busy} />
      <div className="dialog-body">
        <p className="dialog-note">将被俘、撤退溢出的预备兵按原兵种编入本城。耗1政令；本城上限10000人且余数编制≤20张。</p>
        <div className="integrate-grid">
          {ARM_ORDER.map((arm) => (
            <label key={arm} className={`integrate-row arm-${arm}`}>
              <span className="arm-mini">{arm === 'inf' ? '步' : arm === 'arc' ? '弓' : '骑'}</span>
              <span><b>{ARM_LABEL[arm]}</b><small>预备池 {fac.reserve[arm].toLocaleString()}</small></span>
              <input type="range" min={0} max={fac.reserve[arm]} step={1} value={amounts[arm]} disabled={busy || fac.reserve[arm] === 0} onChange={(e) => setAmounts({ ...amounts, [arm]: Math.max(0, Math.min(fac.reserve[arm], Number(e.target.value) || 0)) })} aria-label={`${ARM_LABEL[arm]}调拨数`} />
              <input type="number" className="num-input" min={0} max={fac.reserve[arm]} value={amounts[arm]} disabled={busy || fac.reserve[arm] === 0} onChange={(e) => setAmounts({ ...amounts, [arm]: Math.max(0, Math.min(fac.reserve[arm], Math.floor(Number(e.target.value) || 0))) })} aria-label={`${ARM_LABEL[arm]}数量`} />
            </label>
          ))}
        </div>
        <div className="recruit-preview compact">
          <div><span>本城驻军</span><b>{troopsTotal(city.troops).toLocaleString()} <ArrowRight size={13} /> {troopsTotal(preview).toLocaleString()}</b><small>≤10000</small></div>
          <div><span>编制牌数</span><b>{troopCards(city.troops).length} <ArrowRight size={13} /> {troopCards(preview).length}</b><small>≤20张</small></div>
          <div><span>本次调拨</span><b>{totalAdd.toLocaleString()} 人</b></div>
        </div>
        {block && <div className="form-error"><AlertTriangle size={15} /> {block}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
      </div>
      <footer className="dialog-foot">
        <span className="cost-hint">预备总池 {troopsTotal(fac.reserve).toLocaleString()} 人 · {fac.edicts} 政令</span>
        <div><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>取消</button><button type="button" className="btn btn-primary" disabled={busy || !!block} onClick={async () => { setError(null); const e = await onSubmit({ type: 'INTEGRATE', cityId, amounts }); if (e) setError(e); }}>{busy ? <LoaderCircle size={17} className="spin" /> : <Check size={17} />} 颁令整编</button></div>
      </footer>
    </ModalShell>
  );
}

function battleScore(id: string): number { const s = OFFICER_DEFS[id].stats; return s.lead * 1.15 + s.wu * 0.65 + s.zhi * 0.8; }

/** Start with an all-in army that respects both the 10,000-man and 20-card caps. */
function initialArmy(avail: Troops): Troops {
  const t = { ...avail };
  let over = troopsTotal(t) - 10000;
  if (over > 0) for (const arm of ['cav', 'arc', 'inf'] as Arm[]) { const cut = Math.min(over, t[arm]); t[arm] -= cut; over -= cut; }
  let guard = 0;
  while (troopCards(t).length > 20 && guard++ < 50) {
    let reduced = false;
    for (const arm of ['cav', 'arc', 'inf'] as Arm[]) {
      const rem = t[arm] % 500;
      if (rem > 0) { t[arm] -= rem; reduced = true; break; }
    }
    if (!reduced) { for (const arm of ['cav', 'arc', 'inf'] as Arm[]) if (t[arm] >= 500) { t[arm] -= 500; break; } }
  }
  return t;
}

export function AttackDialog({ state, fromCityId, toCityId, busy, onClose, onSubmit }: { state: CampaignState; fromCityId: string; toCityId: string; busy: boolean; onClose: () => void; onSubmit: SubmitAction }) {
  const fid = state.playerFactionId;
  const fac = state.factions[fid];
  const origin = state.cities[fromCityId];
  const target = state.cities[toCityId];
  const originDef = CITIES_BY_ID[fromCityId]; const targetDef = CITIES_BY_ID[toCityId];
  const officers = activeOfficers(state, fid, fromCityId);
  const ranked = [...officers].sort((a, b) => battleScore(b.id) - battleScore(a.id) || a.id.localeCompare(b.id));
  const maxSelect = Math.min(3, Math.max(0, officers.length - 1));
  const [mainId, setMainId] = useState(ranked[0]?.id ?? '');
  const [deputyIds, setDeputyIds] = useState<string[]>(ranked.slice(1, maxSelect).map((o) => o.id));
  const [troops, setTroops] = useState<Troops>(() => initialArmy(origin.troops));
  const [error, setError] = useState<string | null>(null);
  const total = troopsTotal(troops);
  const cards = troopCards(troops).length;
  const foodCost = total > 0 ? attackFoodCost(total) : 0;
  const targetOwner = FACTIONS_BY_ID[target.ownerId];
  const defenders = activeOfficers(state, target.ownerId, toCityId).sort((a, b) => commandScore(b.id) - commandScore(a.id) || a.id.localeCompare(b.id));
  const terrain = TERRAIN_RULES[targetDef.terrain]; const weather = WEATHER_RULES[state.weather];
  let block: string | null = null;
  if (fac.edicts < 1) block = '本月政令已用尽'; else if (fac.food < foodCost) block = `粮草不足（需${foodCost}粮）`; else if (officers.length < 2) block = '本城仅1名武将，出征后须至少留1人守城'; else if (!mainId) block = '必须选择主将'; else if (total < 1) block = '至少派1名士兵出征'; else if (total > 10000) block = '出征总兵不得超过10000'; else if (cards > 20) block = '此兵种结构会生成超过20张兵力牌'; else if (ARM_ORDER.some((a) => troops[a] > origin.troops[a])) block = '出征人数超过本城驻军';
  const changeMain = (id: string) => { setMainId(id); setDeputyIds((prev) => prev.filter((d) => d !== id).slice(0, maxSelect - 1)); };
  const setDeputyAt = (idx: number, id: string) => { setDeputyIds((prev) => { const next = [...prev]; if (id) next[idx] = id; else next.splice(idx, 1); return [...new Set(next)].slice(0, maxSelect - 1); }); };
  const deputySlots = maxSelect - 1;
  return (
    <ModalShell onClose={onClose} busy={busy} className="dialog-wide" label="出征编组">
      <DialogHead eyebrow={`${originDef.name} → ${CITIES_BY_ID[toCityId].name} · 发兵接敌`} title="点将出征" icon={<Swords size={21} />} onClose={onClose} busy={busy} />
      <div className="dialog-body attack-body">
        <div className="attack-brief">
          <div className="battle-side attacker-brief" style={{ ['--faction-color' as string]: FACTIONS_BY_ID[fid].color }}>
            <span>我军 · 攻方</span><b>{originDef.name}</b><small>驻军 {troopsTotal(origin.troops).toLocaleString()} · 操练{origin.training} → 战力×{(1 + origin.training / 500).toFixed(2)}</small>
          </div>
          <div className="brief-vs"><Swords size={19} /><span>{TERRAIN_LABEL[targetDef.terrain]} · {WEATHER_LABEL[state.weather]}</span></div>
          <div className="battle-side defender-brief" style={{ ['--faction-color' as string]: targetOwner.color }}>
            <span>敌军 · 守方</span><b>{targetOwner.name} · {CITIES_BY_ID[toCityId].name}</b><small>守将 {defenders.slice(0, 3).map((o) => OFFICER_DEFS[o.id].name).join('、')} · 城防{target.defense}</small>
          </div>
        </div>
        <div className="env-preview">
          <span><b>{terrain.title}</b>{terrain.text}</span><span><b>{weather.title}</b>{weather.text}</span>
        </div>
        <div className="attack-columns">
          <section>
            <h4 className="field-title">一、点将 <small>主将带2张本命牌+属性牌组；副将各带1张本命牌；至少留1将守家</small></h4>
            <div className="select-grid">
              <label><span>主将</span><select value={mainId} disabled={busy} onChange={(e) => changeMain(e.target.value)} aria-label="主将">{ranked.map((o) => <option key={o.id} value={o.id}>{OFFICER_DEFS[o.id].name} · {OFFICER_DEFS[o.id].title}</option>)}</select></label>
              {Array.from({ length: deputySlots }, (_, i) => {
                const chosen = deputyIds[i] ?? '';
                return <label key={i}><span>副将{i + 1}</span><select value={chosen} disabled={busy} onChange={(e) => setDeputyAt(i, e.target.value)} aria-label={`副将${i + 1}`}><option value="">— 不设 —</option>{ranked.filter((o) => o.id !== mainId && !deputyIds.some((d, j) => j !== i && d === o.id)).map((o) => <option key={o.id} value={o.id}>{OFFICER_DEFS[o.id].name} · {OFFICER_DEFS[o.id].title}</option>)}</select></label>;
              })}
            </div>
            <div className="general-preview-row">
              {[mainId, ...deputyIds].filter(Boolean).map((id, i) => {
                const d = OFFICER_DEFS[id]; const sig = d.signatureId;
                return <div key={id} className={`general-chip ${i === 0 ? 'is-main' : ''}`}><span className="general-seal">{d.name.slice(0, 1)}</span><span><b>{d.name}{i === 0 ? ' · 主将' : ''}</b><small>{i === 0 ? '本命牌×2' : '本命牌×1'} · 武{d.stats.wu} 智{d.stats.zhi} 统{d.stats.lead}</small></span></div>;
              })}
            </div>
          </section>
          <section>
            <h4 className="field-title">二、调兵 <small>每500人=1张兵力牌，余数另成1张低编制牌；总牌≤20</small></h4>
            <div className="troop-allocation">
              {ARM_ORDER.map((arm) => (
                <div key={arm} className={`alloc-row arm-${arm}`}>
                  <span className="arm-mini">{arm === 'inf' ? '步' : arm === 'arc' ? '弓' : '骑'}</span>
                  <span className="alloc-label"><b>{ARM_LABEL[arm]}</b><small>本城 {origin.troops[arm].toLocaleString()}</small></span>
                  <input type="range" min={0} max={origin.troops[arm]} step={1} disabled={busy || origin.troops[arm] === 0} value={troops[arm]} onChange={(e) => setTroops({ ...troops, [arm]: Math.max(0, Math.min(origin.troops[arm], Number(e.target.value) || 0)) })} aria-label={`出征${ARM_LABEL[arm]}数`} />
                  <input type="number" className="num-input" min={0} max={origin.troops[arm]} value={troops[arm]} disabled={busy || origin.troops[arm] === 0} onChange={(e) => setTroops({ ...troops, [arm]: Math.max(0, Math.min(origin.troops[arm], Math.floor(Number(e.target.value) || 0))) })} aria-label={`${ARM_LABEL[arm]}出征人数`} />
                  <small className="alloc-cards">{troops[arm] > 0 ? `${Math.ceil(troops[arm] / 500)}张` : '—'}</small>
                </div>
              ))}
            </div>
            <div className="army-summary">
              <div><span>出征总兵</span><b>{total.toLocaleString()} <small>/ 10000</small></b></div>
              <div><span>兵力牌</span><b className={cards > 20 ? 'bad' : ''}>{cards} <small>/ 20张</small></b></div>
              <div><span>耗粮 / 政令</span><b>{foodCost}<small> 粮 · 1政令</small></b></div>
              <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setTroops(initialArmy(origin.troops))}>重新满编</button>
            </div>
            {!validPreview(cards, total) && <p className="hint-line">当前牌数或总兵不合规，可减少余数兵种人数。</p>}
          </section>
        </div>
        {block && <div className="form-error"><AlertTriangle size={15} /> {block}</div>}
        {error && <div className="form-error" role="alert">{error}</div>}
        <p className="dialog-fineprint">出征后本月政令立即扣除、粮草与出征兵从本城扣除。守方将率全城兵马应战；战后按牌局实际伤亡结算占城、俘虏、撤退或下野。战前可查看双方牌组构成：主将属性决定功能牌数量，地形与天气为双方共享。</p>
      </div>
      <footer className="dialog-foot">
        <span className="cost-hint">现有 {fac.food} 粮 · {fac.edicts} 政令</span>
        <div><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>暂不发兵</button><button type="button" className="btn btn-primary btn-battle" data-testid="launch-attack" disabled={busy || !!block} onClick={async () => { setError(null); const e = await onSubmit({ type: 'ATTACK', fromCityId, toCityId, mainOfficerId: mainId, deputyIds: selectedDeputies(mainId, deputyIds), troops }); if (e) setError(e); }}>{busy ? <LoaderCircle size={17} className="spin" /> : <Swords size={17} />} 发兵接敌</button></div>
      </footer>
    </ModalShell>
  );
}

function validPreview(cards: number, total: number): boolean { return cards <= 20 && total >= 1 && total <= 10000; }
function selectedDeputies(mainId: string, ids: string[]): string[] { return [...new Set(ids.filter((id) => id && id !== mainId))].slice(0, 2); }

export function ConfirmDialog({ title, eyebrow, children, confirmLabel, tone = 'primary', busy, onClose, onConfirm }: { title: string; eyebrow: string; children: ReactNode; confirmLabel: string; tone?: 'primary' | 'danger' | 'battle'; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <ModalShell onClose={onClose} busy={busy} className="dialog-small" label={title}>
      <DialogHead eyebrow={eyebrow} title={title} onClose={onClose} busy={busy} />
      <div className="dialog-body">{children}</div>
      <footer className="dialog-foot">
        <span className="cost-hint">进度将在服务器即时落盘</span>
        <div><button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>取消</button><button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : tone === 'battle' ? 'btn-battle btn-primary' : 'btn-primary'}`} disabled={busy} onClick={onConfirm}>{busy ? <LoaderCircle size={17} className="spin" /> : null}{confirmLabel}</button></div>
      </footer>
    </ModalShell>
  );
}

void Wheat; void maxEdictsFor; void ownedCities; void signed;
void (null as unknown as CSSProperties);
