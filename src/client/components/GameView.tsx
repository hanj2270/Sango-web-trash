import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  AlertTriangle, ArrowRight, BookOpen, Castle, Check, ChevronDown, ChevronRight, CloudFog, CloudRain, Coins, Crown,
  Flag, Handshake, Heart, HelpCircle, Home, Landmark, LoaderCircle, ScrollText, Shield, Skull, Sun, Swords, TentTree,
  Users, Wheat, Wind, X
} from 'lucide-react';
import type { Arm, BattleAction, CampaignAction, CampaignState, DevelopStat, SaveSnapshot } from '../../game/types';
import {
  activeOfficers, developmentGain, forecastMonth, maxEdictsFor, ownedCities, prisonersHeldBy, prisonerRecruitChance,
  troopsTotal, attackFoodCost, RULES_VERSION, commandScore
} from '../../game/strategy';
import { CATALOG } from '../../game/catalog';
import { wuCardCount, zhiCardCount } from '../../game/deck';
import { ARM_LABEL, ARM_ORDER, CITIES_BY_ID, FACTIONS, FACTIONS_BY_ID, OFFICER_DEFS, TERRAIN_RULES, WEATHER_RULES, WEATHER_LABEL } from '../viewData';
import { armyTotal, formatLocalTime, FACTION_COLORS, MONTH_NAMES, signed, timeShort } from '../format';
import { MapView } from './MapView';
import { ConfirmDialog, DevelopDialog, IntegrateDialog, RecruitDialog, AttackDialog } from './ActionDialogs';
import { CardFace } from './CardFace';
import { BattleScreen } from './BattleScreen';

export interface ActResult { ok: boolean; error?: string }
interface Props {
  snapshot: SaveSnapshot;
  busy: boolean;
  conflict: string | null;
  onAct: (action: CampaignAction | BattleAction) => Promise<ActResult>;
  onExit: () => void;
  onCodex: () => void;
}

type Dialog =
  | { type: 'develop'; stat: DevelopStat }
  | { type: 'recruit' }
  | { type: 'integrate' }
  | { type: 'attack'; from: string; to: string }
  | { type: 'end' }
  | { type: 'prisoner'; id: string }
  | null;

const WEATHER_ICON: Record<string, typeof Sun> = { clear: Sun, rain: CloudRain, wind: Wind, fog: CloudFog };
const DEV_ORDERS: Array<{ stat: DevelopStat; label: string; glyph: string; cost: string; tone: string }> = [
  { stat: 'agri', label: '劝农', glyph: '禾', cost: '80金', tone: 'gold' },
  { stat: 'commerce', label: '兴商', glyph: '商', cost: '90金', tone: 'jade' },
  { stat: 'defense', label: '修城', glyph: '城', cost: '100金', tone: 'slate' },
  { stat: 'order', label: '安民', glyph: '民', cost: '60金', tone: 'rose' },
  { stat: 'training', label: '练兵', glyph: '练', cost: '60粮', tone: 'ember' }
];

export function GameView({ snapshot, busy, conflict, onAct, onExit, onCodex }: Props) {
  const state = snapshot.state;
  const player = state.playerFactionId;
  const facDef = FACTIONS_BY_ID[player];
  const facState = state.factions[player];
  const [selectedCityId, setSelectedCityId] = useState<string>(() => {
    const rulerCity = activeOfficers(state, player).find((o) => o.id === facDef.rulerId)?.cityId;
    return rulerCity ?? ownedCities(state, player)[0]?.id ?? Object.keys(state.cities)[0];
  });
  const [tab, setTab] = useState<'city' | 'officers' | 'prisoners'>('city');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [expandedOfficer, setExpandedOfficer] = useState<string | null>(null);
  // Only a report produced during this mounted session pops automatically; reopening a save does not replay old reports.
  const [dismissedReport, setDismissedReport] = useState<number | null>(() => state.lastReport?.id ?? null);
  const [dismissedOutcome, setDismissedOutcome] = useState(false);

  useEffect(() => { if (conflict) setDialog(null); }, [conflict]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3600); return () => clearTimeout(t); } }, [toast]);
  useEffect(() => { if (!state.siege && dialog && dialog.type !== 'end') { /* dialogs close on successful action through callback */ } }, [state.siege]);
  if (state.siege) return <BattleScreen snapshot={snapshot} busy={busy} conflict={conflict} onAct={onAct} onExit={onExit} onCodex={onCodex} />;

  const city = state.cities[selectedCityId] ?? state.cities[Object.keys(state.cities)[0]];
  const cityDef = CITIES_BY_ID[city.id];
  const owner = FACTIONS_BY_ID[city.ownerId];
  const isOwn = city.ownerId === player;
  const officersInCity = activeOfficers(state, player, city.id);
  const forecast = forecastMonth(state, player);
  const maxEdicts = maxEdictsFor(ownedCities(state, player).length);
  const active = state.outcome === 'playing' && !busy;
  const WeatherIcon = WEATHER_ICON[state.weather] ?? Sun;
  const totalCities = ownedCities(state, player).length;
  const myOfficers = activeOfficers(state, player);
  const prisoners = prisonersHeldBy(state, player);
  const finish = async (action: CampaignAction | BattleAction, okMessage?: string): Promise<string | null> => {
    const r = await onAct(action);
    if (r.ok) { setDialog(null); if (okMessage) setToast(okMessage); return null; }
    return r.error ?? '指令未被执行';
  };
  const openAttack = (from: string, to: string) => { if (active && facState.edicts > 0) setDialog({ type: 'attack', from, to }); };
  const report = state.lastReport;
  const showReport = !!report && dismissedReport !== report.id && !state.siege;

  return (
    <div className="game-shell" style={{ '--player-color': facDef.color, '--player-accent': facDef.accent } as CSSProperties}>
      <header className="hud-bar">
        <div className="hud-brand" title="烽烟九州">
          <span className="brand-seal small">烽</span>
          <div><strong>烽烟九州</strong><small>初平元年 · 单人推演</small></div>
        </div>
        <div className="hud-faction">
          <span className="faction-seal tiny">{facDef.short}</span>
          <div><b>{facDef.name}</b><small>{myOfficers.find((o) => o.id === facDef.rulerId) ? OFFICER_DEFS[facDef.rulerId].title : '流亡之君'} · {totalCities}城</small></div>
        </div>
        <div className="hud-date">
          <div><b>公元 {state.year} 年</b><span>{MONTH_NAMES[state.month - 1]}</span></div>
          <div className="weather-chip"><WeatherIcon size={15} />{WEATHER_LABEL[state.weather]}<small>{WEATHER_RULES[state.weather].title}</small></div>
        </div>
        <div className="hud-resources">
          <div className="resource gold" title={`月入${fcSigned(forecast.goldIncome - forecast.salaries)}，含俸禄`}><Coins size={19} /><span><small>府库黄金</small><b>{facState.gold.toLocaleString('zh-CN')}</b></span><em>{signed(forecast.netGold)}/月</em></div>
          <div className="resource food" title={`月净${signed(forecast.netFood)}，已扣军粮`}><Wheat size={19} /><span><small>军需粮草</small><b>{facState.food.toLocaleString('zh-CN')}</b></span><em>{signed(forecast.netFood)}/月</em></div>
          <div className="resource reserve" title="被俘或撤退溢出的兵员，可用整编政令编入城池"><Users size={19} /><span><small>预备兵池</small><b>{troopsTotal(facState.reserve).toLocaleString('zh-CN')}</b></span></div>
          <div className="resource edicts" title="每月政令；月结重置">
            <Crown size={18} /><span><small>本月政令</small><b>{facState.edicts}<i> / {maxEdicts}</i></b></span>
            <div className="edict-pips" aria-label={`剩余${facState.edicts}道政令`}>{Array.from({ length: maxEdicts }, (_, i) => <i key={i} className={i < facState.edicts ? 'lit' : ''}></i>)}</div>
          </div>
        </div>
        <div className="hud-actions">
          <span className="saved-flag"><Check size={13} />已落盘 {timeShort(state.updatedAt)}</span>
          <button type="button" className="hud-btn" onClick={onCodex} title="规则、牌鉴与操作说明"><BookOpen size={16} /><span>典籍</span></button>
          <button type="button" className="hud-btn" onClick={onExit} title="返回三档主界面，进度已保存"><Home size={16} /><span>归营</span></button>
        </div>
      </header>
      {conflict && <div className="sync-banner" role="status"><AlertTriangle size={16} />{conflict}</div>}
      {state.outcome !== 'playing' && !dismissedOutcome && !showReport && <OutcomeOverlay state={state} onClose={() => setDismissedOutcome(true)} onExit={onExit} />}

      <div className="game-layout">
        <aside className="left-rail panel-scroll">
          <section className="rail-card ruler-card">
            <p className="eyebrow">我方势力</p>
            <div className="ruler-head">
              <span className="faction-seal large">{facDef.short}</span>
              <div><h2>{facDef.name}</h2><p>{facDef.motto}</p></div>
            </div>
            <p className="ruler-desc">{facDef.description}</p>
          </section>
          <section className="rail-card ledger-card">
            <div className="rail-title"><span><Landmark size={15} /> 月度岁计</span><small>仅供筹划</small></div>
            <div className="ledger-row"><span>府库岁入</span><b className="good">+{forecast.goldIncome}</b></div>
            <div className="ledger-row"><span>百官俸禄 <small>{myOfficers.length}人×{30}金</small></span><b className="bad">−{forecast.salaries}</b></div>
            <div className="ledger-row total"><span>月净黄金</span><b className={forecast.netGold >= 0 ? 'good' : 'bad'}>{signed(forecast.netGold)}</b></div>
            <div className="ledger-divider"></div>
            <div className="ledger-row"><span>田赋粮入</span><b className="good">+{forecast.foodIncome}</b></div>
            <div className="ledger-row"><span>军粮消耗</span><b className="bad">−{forecast.foodUpkeep}</b></div>
            <div className="ledger-row total"><span>月净粮草</span><b className={forecast.netFood >= 0 ? 'good' : 'bad'}>{signed(forecast.netFood)}</b></div>
            {forecast.netFood < 0 && <p className="ledger-warning"><AlertTriangle size={13} /> 粮耗入不敷出，若库粮见底将逃兵。</p>}
          </section>
          <section className="rail-card ranking-card">
            <div className="rail-title"><span><Flag size={15} /> 群雄座次</span><small>按城池·兵势</small></div>
            <div className="rank-list">
              {rankFactions(state).map((r, i) => (
                <div key={r.id} className={`rank-row ${r.id === player ? 'is-me' : ''} ${!r.alive ? 'is-dead' : ''}`}>
                  <span className="rank-no">{i + 1}</span>
                  <i className="rank-dot" style={{ background: r.color }}></i>
                  <span className="rank-name">{r.name}{r.id === player && <em>我</em>}{!r.alive && <small>亡</small>}</span>
                  <span className="rank-num">{r.alive ? `${r.cities}城 · ${(r.troops / 1000).toFixed(1)}k兵` : '已灭'}</span>
                </div>
              ))}
            </div>
          </section>
          <div className="left-tip"><HelpCircle size={15} /><p>先以政令富国强兵，再择弱邻出征。真正的胜负在接敌后的牌桌上由你亲手打出。</p></div>
        </aside>

        <main className="center-column panel-scroll">
          <MapView state={state} selectedCityId={city.id} playerFactionId={player} onSelect={(id) => { setSelectedCityId(id); setTab('city'); }} />
          <section className="chronicle-card">
            <div className="chronicle-head"><div><ScrollText size={15} /><b>军情纪要</b></div><span>已载 {state.nextLogSeq - 1} 条 · 保留最近 {state.logs.length}</span></div>
            <div className="chronicle-list">
              {[...state.logs].slice(-9).reverse().map((l) => (
                <div key={l.seq} className={`chronicle-row kind-${l.kind}`}><span className="chron-time">{l.year}.{String(l.month).padStart(2, '0')}</span><span className="chron-dot" style={l.factionId ? { background: FACTIONS_BY_ID[l.factionId]?.color } : undefined}></span><p>{l.text}</p></div>
              ))}
            </div>
          </section>
        </main>

        <aside className="right-rail">
          <div className="rail-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'city'} className={tab === 'city' ? 'active' : ''} onClick={() => setTab('city')}><Castle size={15} />城池</button>
            <button type="button" role="tab" aria-selected={tab === 'officers'} className={tab === 'officers' ? 'active' : ''} onClick={() => setTab('officers')}><Users size={15} />武将<span>{myOfficers.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === 'prisoners'} className={tab === 'prisoners' ? 'active' : ''} onClick={() => setTab('prisoners')}><Handshake size={15} />俘虏<span>{prisoners.length}</span></button>
          </div>
          <div className="right-scroll panel-scroll">
            {tab === 'city' && (
              <div className="city-tab">
                <div className="city-banner" style={{ '--owner-color': owner.color, '--owner-accent': owner.accent } as CSSProperties}>
                  <span className="city-banner-seal">{cityDef.name}</span>
                  <div className="city-banner-main"><p>{cityDef.region} · {CITIES_BY_ID[city.id].terrain && TERRAIN_RULES[CITIES_BY_ID[city.id].terrain].title}</p><h2>{cityDef.name}<small>{cityDef.terrain === 'plain' ? '平原' : cityDef.terrain === 'hill' ? '丘陵' : cityDef.terrain === 'mountain' ? '山地' : cityDef.terrain === 'forest' ? '森林' : '河流'}</small></h2><span>{owner.name} {isOwn ? '· 我方疆域' : '· 敌占'}</span></div>
                  <span className="city-owner-chip" style={{ color: owner.accent }}>{owner.short}</span>
                </div>
                <div className="city-stats-grid">
                  {([
                    ['农业', city.agri, 'agri', Wheat], ['商业', city.commerce, 'commerce', Coins], ['城防', city.defense, 'defense', Shield],
                    ['民心', city.order, 'order', Heart], ['训练', city.training, 'training', Swords]
                  ] as Array<[string, number, string, typeof Wheat]>).map(([label, val, cls, Icon]) => (
                    <div key={label} className={`mini-stat ${cls}`}><div><Icon size={13} /><span>{label}</span><b>{val}<small>/100</small></b></div><div className="mini-bar"><i style={{ width: `${val}%` }}></i></div></div>
                  ))}
                  <div className="mini-stat pop"><div><Users size={13} /><span>人口</span><b>{city.population.toLocaleString('zh-CN')}</b></div><div className="mini-bar"><i style={{ width: `${Math.min(100, city.population / 1000)}%` }}></i></div></div>
                </div>
                <div className="garrison-row">
                  <div className="garrison-total"><small>驻军总数</small><b>{armyTotal(city.troops).toLocaleString('zh-CN')}<small> / 10000</small></b></div>
                  {ARM_ORDER.map((arm) => <div key={arm} className={`garrison-arm arm-${arm}`}><span>{arm === 'inf' ? '步' : arm === 'arc' ? '弓' : '骑'}</span><small>{ARM_LABEL[arm]}</small><b>{city.troops[arm].toLocaleString()}</b></div>)}
                </div>
                {isOwn ? (
                  <>
                    <div className="orders-heading"><div><h3>本月政令</h3><small>每道耗1政令 · 尚余 {facState.edicts} / {maxEdicts}</small></div><div className="edict-pips large">{Array.from({ length: maxEdicts }, (_, i) => <i key={i} className={i < facState.edicts ? 'lit' : ''}></i>)}</div></div>
                    <div className="orders-grid">
                      {DEV_ORDERS.map((o) => (
                        <button type="button" key={o.stat} className={`order-btn tone-${o.tone}`} disabled={!active || facState.edicts < 1} onClick={() => setDialog({ type: 'develop', stat: o.stat })} data-order={o.stat}>
                          <span className="order-glyph">{o.glyph}</span><span><b>{o.label}</b><small>{o.cost} · +{bestDevelopmentGain(city, officersInCity, o.stat)}</small></span>
                        </button>
                      ))}
                      <button type="button" className="order-btn tone-steel" disabled={!active || facState.edicts < 1} onClick={() => setDialog({ type: 'recruit' })} data-order="recruit"><span className="order-glyph">兵</span><span><b>征兵</b><small>500人 · 280金起</small></span></button>
                      <button type="button" className="order-btn tone-violet" disabled={!active || facState.edicts < 1 || troopsTotal(facState.reserve) <= 0} onClick={() => setDialog({ type: 'integrate' })} data-order="integrate"><span className="order-glyph">整</span><span><b>整编</b><small>预备池 {troopsTotal(facState.reserve)}人</small></span></button>
                    </div>
                    <div className="section-rule"><span>出征邻邦</span><i></i></div>
                    <div className="attack-targets">
                      {CITIES_BY_ID[city.id].links.map((nid) => state.cities[nid]).filter((n) => n.ownerId !== player).map((n) => {
                        const nd = CITIES_BY_ID[n.id]; const no = FACTIONS_BY_ID[n.ownerId];
                        return <button type="button" key={n.id} className="attack-neighbor" disabled={!active || facState.edicts < 1 || officersInCity.length < 2} onClick={() => openAttack(city.id, n.id)} style={{ '--enemy-color': no.color } as CSSProperties}>
                          <span className="enemy-mark" style={{ background: no.color }}></span><span><b>征讨 {nd.name}</b><small>{no.name}守军 {armyTotal(n.troops).toLocaleString()}人 · {TERRAIN_RULES[nd.terrain].title}</small></span><ChevronRight size={17} />
                        </button>;
                      })}
                      {CITIES_BY_ID[city.id].links.every((nid) => state.cities[nid].ownerId === player) && <p className="quiet-note"><Shield size={14} /> 四邻皆我疆土，可从此城出兵或择他城攻略。</p>}
                    </div>
                    {officersInCity.length < 2 && <p className="quiet-note warn"><AlertTriangle size={14} /> 本城仅{ouc(officersInCity.length)}，须留一将守城，暂不能从此出征。</p>}
                    <div className="city-actions-footer">
                      <button type="button" className="btn btn-endturn" disabled={!active} onClick={() => setDialog({ type: 'end' })} data-testid="end-turn"><Crown size={17} /> 结束本月 <ArrowRight size={16} /></button>
                      <small>尚余 {facState.edicts} 道政令；结束后七雄将依次行动，进攻可能随时来临。</small>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="enemy-intel">
                      <h3><Skull size={15} /> 敌城军情</h3>
                      <p>{owner.name}治下。守将按统率、武力与智力综合排序，前三名参战并计入牌组；其余驻将随城承受战后处置。</p>
                      <div className="defender-list">
                        {activeOfficers(state, city.ownerId, city.id).length === 0 && <span className="quiet-note">城中暂无武将。</span>}
                        {activeOfficers(state, city.ownerId, city.id).sort((a, b) => commandScore(b.id) - commandScore(a.id) || a.id.localeCompare(b.id)).map((o, i) => {
                          const d = OFFICER_DEFS[o.id]; return <div key={o.id} className="defender-row"><span className={`df-rank ${i === 0 ? 'main' : ''}`}>{d.name.slice(0, 1)}</span><span><b>{d.name}{i === 0 && <em>主将</em>}</b><small>{d.title} · 武{d.stats.wu} 智{d.stats.zhi} 统{d.stats.lead}</small></span><small className="df-sig">{CATALOG[d.signatureId]?.name}</small></div>;
                        })}
                      </div>
                    </div>
                    <div className="section-rule"><span>可从此城出兵</span><i></i></div>
                    <div className="attack-targets">
                      {CITIES_BY_ID[city.id].links.map((nid) => state.cities[nid]).filter((n) => n.ownerId === player && activeOfficers(state, player, n.id).length >= 2).map((own) => {
                        const od = CITIES_BY_ID[own.id];
                        return <button type="button" key={own.id} className="attack-neighbor attack-from" disabled={!active || facState.edicts < 1} onClick={() => openAttack(own.id, city.id)} style={{ '--enemy-color': facDef.color } as CSSProperties}>
                          <span className="enemy-mark" style={{ background: facDef.color }}></span><span><b>由 {od.name} 出征</b><small>我驻军 {armyTotal(own.troops).toLocaleString()}人 · 操练{own.training}</small></span><Swords size={16} />
                        </button>;
                      })}
                      {CITIES_BY_ID[city.id].links.every((nid) => state.cities[nid].ownerId !== player || activeOfficers(state, player, nid).length < 2) && <p className="quiet-note"><Shield size={14} /> 相邻我方城池暂皆不足两将（须留一将守城），无法从此出征。</p>}
                    </div>
                    <div className="terrain-note"><span>{TERRAIN_RULES[cityDef.terrain].title}</span><p>{TERRAIN_RULES[cityDef.terrain].text} 此地形由攻守双方共享，非守方专属。</p></div>
                  </>
                )}
              </div>
            )}
            {tab === 'officers' && (
              <div className="officers-tab">
                <div className="tab-intro"><h3><Users size={17} /> 麾下将录</h3><p>主将率属性牌组与两张本命牌；副将只带一张本命牌。点击武将查看牌组与五维。</p></div>
                {myOfficers.length === 0 && <div className="empty-panel"><Skull size={28} /><p>麾下已无可用之将。</p></div>}
                {myOfficers.map((o) => {
                  const d = OFFICER_DEFS[o.id]; const open = expandedOfficer === o.id; const sig = CATALOG[d.signatureId];
                  return (
                    <div key={o.id} className={`officer-card ${open ? 'is-open' : ''}`}>
                      <button type="button" className="officer-row" onClick={() => setExpandedOfficer(open ? null : o.id)} aria-expanded={open}>
                        <span className="officer-seal">{d.name.slice(0, 1)}</span>
                        <span className="officer-main"><b>{d.name}<small>{d.title}</small>{o.id === facDef.rulerId && <em>君主</em>}</b><span>驻 {o.cityId ? CITIES_BY_ID[o.cityId].name : '行军中'} · 武{d.stats.wu} 智{d.stats.zhi} 统{d.stats.lead}</span></span>
                        {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                      </button>
                      {open && (
                        <div className="officer-detail">
                          <p className="officer-bio">{d.bio}</p>
                          <div className="stat-bars">
                            {([['武力', d.stats.wu, 'wu'], ['智力', d.stats.zhi, 'zhi'], ['统率', d.stats.lead, 'lead'], ['政治', d.stats.pol, 'pol'], ['魅力', d.stats.cha, 'cha'], ['忠贞', o.loyalty, 'loy']] as Array<[string, number, string]>).map(([label, val, k]) => <div key={label}><span>{label}</span><div><i style={{ width: `${val}%` }}></i></div><b>{val}</b></div>)}
                          </div>
                          <div className="deck-formula"><span>若为主将</span><b>武牌 {wuCardCount(d.stats.wu)} · 智牌 {zhiCardCount(d.stats.zhi)} · 本命×2</b><small>若为副将：仅本命牌×1；属性牌总候选过多时按规则裁剪至功能牌≤20</small></div>
                          <div className="signature-wrap"><CardFace def={sig} size="compendium" /><div><p className="eyebrow">武将本命牌</p><h4>【{sig.name}】</h4><p>{sig.flavor}</p></div></div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {tab === 'prisoners' && (
              <div className="prisoners-tab">
                <div className="tab-intro"><h3><Handshake size={17} /> 战俘营</h3><p>被俘武将会被羁押。耗1政令与100金遣使招降；成功加入吾方，忠贞不足则需多费口舌。</p></div>
                {prisoners.length === 0 && <div className="empty-panel"><Handshake size={30} /><p>当前没有俘虏。</p><small>在接敌中击败并俘获敌将后，可在此招降。</small></div>}
                {prisoners.map((p) => {
                  const d = OFFICER_DEFS[p.id]; const chance = prisonerRecruitChance(state, player, p.id);
                  return <div key={p.id} className="prisoner-card">
                    <span className="officer-seal dim">{d.name.slice(0, 1)}</span>
                    <div className="prisoner-main"><b>{d.name}<small>{d.title}</small></b><span>旧属 {p.capturedFrom ? FACTIONS_BY_ID[p.capturedFrom]?.name : '—'} · 武{d.stats.wu} 智{d.stats.zhi} 统{d.stats.lead}</span><small>原忠贞 {d.stats.loyal} · 本命【{CATALOG[d.signatureId]?.name}】</small></div>
                    <div className="recruit-chance"><small>招降率</small><b>{Math.round(chance * 100)}%</b><button type="button" className="btn btn-small btn-primary" disabled={!active || facState.edicts < 1 || facState.gold < 100} onClick={() => setDialog({ type: 'prisoner', id: p.id })}>遣使招降</button></div>
                  </div>;
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {dialog?.type === 'develop' && <DevelopDialog state={state} cityId={city.id} stat={dialog.stat} busy={busy} onClose={() => setDialog(null)} onSubmit={(a) => finish(a, '内政已颁行，结果已记入军情纪要')} />}
      {dialog?.type === 'recruit' && <RecruitDialog state={state} cityId={city.id} busy={busy} onClose={() => setDialog(null)} onSubmit={(a) => finish(a, '新兵已入营，训练度已更新')} />}
      {dialog?.type === 'integrate' && <IntegrateDialog state={state} cityId={city.id} busy={busy} onClose={() => setDialog(null)} onSubmit={(a) => finish(a, '预备兵已整编入城')} />}
      {dialog?.type === 'attack' && <AttackDialog state={state} fromCityId={dialog.from} toCityId={dialog.to} busy={busy} onClose={() => setDialog(null)} onSubmit={async (a) => { const r = await finish(a); return r; }} />}
      {dialog?.type === 'end' && (
        <ConfirmDialog title="结束本月？" eyebrow={`${state.year}年${MONTH_NAMES[state.month - 1]} · 收束政令`} confirmLabel="结束本月 · 静观其变" busy={busy} onClose={() => setDialog(null)} onConfirm={async () => { await finish({ type: 'END_TURN' }, '月结已毕，天下风云又起'); }}>
          <p className="dialog-note">尚余 <b>{facState.edicts} 道政令</b>，结束后本月未用政令作废。七雄将依次登台：募兵、修城、出征，AI 的刀锋随时可能落在你的边境。</p>
          <div className="endturn-preview"><div><span>预计月净金</span><b>{signed(forecast.netGold)}</b></div><div><span>预计月净粮</span><b>{signed(forecast.netFood)}</b></div><div><span>当前城池</span><b>{totalCities}座</b></div></div>
          <p className="dialog-fineprint">若他国来攻，将立即进入卡牌战场，由你亲自调兵遣将。营业结束后自动月结、重掷天气并进入下一月。</p>
        </ConfirmDialog>
      )}
      {dialog?.type === 'prisoner' && (() => {
        const d = OFFICER_DEFS[dialog.id]; const chance = prisonerRecruitChance(state, player, dialog.id);
        return <ConfirmDialog title={`遣使招降 · ${d.name}`} eyebrow="战俘营 · 招贤纳士" confirmLabel={`耗100金 · 尝试招降（${Math.round(chance * 100)}%）`} busy={busy} onClose={() => setDialog(null)} onConfirm={async () => { const r = await finish({ type: 'RECRUIT_PRISONER', prisonerId: dialog.id }, '招降结果已揭晓，详情见军情纪要'); if (r) setToast(`招降未定：${r}`); }}>
          <p className="dialog-note">成功则 <b>{d.name}</b> 归入麾下，驻入己方武将最少的城池，成为可用的主将或副将；失败仍为俘虏，但 <b>100金与1政令不退还</b>。</p>
          <div className="recruit-preview"><div><span>君主魅力</span><b>{d.stats ? OFFICER_DEFS[facDef.rulerId].stats.cha : ''}</b></div><div><span>对方原忠贞</span><b>{d.stats.loyal}</b></div><div><span>预估成功率</span><b className="gold-text">{Math.round(chance * 100)}%</b></div></div>
          <p className="dialog-fineprint">胜败乃兵家常事，名将亦有气节。是否为此消耗一道政令，由君定夺。</p>
        </ConfirmDialog>;
      })()}
      {showReport && report && <BattleReportOverlay report={report} state={state} onClose={() => setDismissedReport(report.id)} />}
      {toast && <div className="toast-message" role="status"><Check size={15} />{toast}</div>}
      {busy && <div className="busy-veil"><LoaderCircle size={22} className="spin" /><span>军令传递中…</span></div>}
    </div>
  );
}

function fcSigned(n: number): string { return signed(n); }
function ouc(n: number): string { return n === 0 ? '无将驻守' : `有${n}名武将`; }

function rankFactions(state: CampaignState) {
  return FACTIONS.map((f) => {
    const fs = state.factions[f.id]; const cities = state.cities ? Object.values(state.cities).filter((c) => c.ownerId === f.id) : [];
    return { id: f.id, name: f.name, color: f.color, alive: fs.alive, cities: cities.length, troops: cities.reduce((n, c) => n + troopsTotal(c.troops), 0) + troopsTotal(fs.reserve) };
  }).sort((a, b) => Number(b.alive) - Number(a.alive) || b.cities - a.cities || b.troops - a.troops);
}

export function OutcomeOverlay({ state, onClose, onExit }: { state: CampaignState; onClose: () => void; onExit: () => void }) {
  const player = state.playerFactionId; const def = FACTIONS_BY_ID[player]; const win = state.outcome === 'victory';
  return (
    <div className="modal-layer outcome-layer" role="dialog" aria-modal="true" aria-label={win ? '一统天下' : '霸业已终'}>
      <div className="modal-scrim"></div>
      <section className={`outcome-card ornate-frame ${win ? 'is-victory' : 'is-defeat'}`} style={{ '--faction-color': def.color } as CSSProperties}>
        <span className="outcome-seal">{win ? '统' : '终'}</span>
        <p className="eyebrow">{win ? '九合诸侯 · 一匡天下' : '金陵王气黯然收'}</p>
        <h2>{win ? '天下一统' : '霸业已终'}</h2>
        <p className="outcome-lead">{win ? `${def.name}扫平七雄，山河重归一统。兴亡谁人定，盛衰岂无凭。` : `${def.name}已无城池可守，群雄逐鹿的棋局上，只余史官一笔。`}</p>
        <div className="outcome-stats"><div><b>{state.year - 190 + 1}</b><small>载春秋</small></div><div><b>{state.nextBattleId - 1}</b><small>场接敌</small></div><div><b>{state.logs.length}</b><small>条军情存卷</small></div></div>
        <div className="outcome-actions"><button type="button" className="btn btn-ghost" onClick={onClose}>观览终局舆图</button><button type="button" className="btn btn-primary btn-large" onClick={onExit}>返回公共三档</button></div>
      </section>
    </div>
  );
}

export function BattleReportOverlay({ report, state, onClose }: { report: NonNullable<CampaignState['lastReport']>; state: CampaignState; onClose: () => void }) {
  const playerName = FACTIONS_BY_ID[state.playerFactionId]?.name;
  const won = report.winner === 'draw' ? null : (report.winner === 'attacker') === (report.attackerName === playerName);
  const tone = won === null ? 'draw' : won ? 'victory' : 'defeat';
  return (
    <div className="modal-layer report-layer" role="dialog" aria-modal="true" aria-label="战报">
      <div className="modal-scrim" onClick={onClose}></div>
      <section className={`report-card ornate-frame tone-${tone}`}>
        <header className="report-head">
          <div><p className="eyebrow">烽火战报 · 第{report.id}战</p><h2>{report.targetName}之战</h2><p>{report.summary}</p></div>
          <span className={`report-stamp ${tone}`}>{won === null ? '和' : won ? '捷' : '败'}</span>
          <button type="button" className="icon-btn report-close" aria-label="收起战报" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="report-score">
          <div className="score-side attacker"><span>攻方 · {report.attackerName}</span><b>{report.attackerPower.toFixed(1)}</b><small>牌桌战力</small></div>
          <div className="score-vs"><Swords size={20} /><em>{report.winner === 'draw' ? '平局' : report.winner === 'attacker' ? '攻方胜' : '守方胜'}</em></div>
          <div className="score-side defender"><span>守方 · {report.defenderName}</span><b>{report.defenderPower.toFixed(1)}</b><small>牌桌战力</small></div>
        </div>
        <div className="report-survivors">
          {([['攻方余部', report.attackerSurvivors, report.attackerInitial], ['守方余部', report.defenderSurvivors, report.defenderInitial]] as Array<[string, {inf:number;arc:number;cav:number}, {inf:number;arc:number;cav:number}]>).map(([label, s, init]) => {
            const after = armyTotal(s), before = armyTotal(init);
            return <div key={label} className="surv-col"><h4>{label}<small>战前{before.toLocaleString()} → 战后{after.toLocaleString()}（伤亡{Math.max(0, before - after).toLocaleString()}）</small></h4><div className="surv-arms">{ARM_ORDER.map((arm) => <div key={arm} className={`surv-arm arm-${arm}`}><span>{arm === 'inf' ? '步' : arm === 'arc' ? '弓' : '骑'}</span><b>{init[arm].toLocaleString()}</b><ChevronRight size={12} /><strong>{s[arm].toLocaleString()}</strong><small>减 {(init[arm] - s[arm]).toLocaleString()}</small></div>)}</div></div>;
          })}
        </div>
        <div className="report-details">{report.details.map((d, i) => <p key={i}><span>{i + 1}</span>{d}</p>)}</div>
        {(report.capturedOfficerIds.length > 0 || report.retreatedOfficerIds.length > 0 || report.goneOfficerIds.length > 0) && (
          <div className="report-fates">
            {report.capturedOfficerIds.length > 0 && <div className="fate fate-captured"><b>被俘</b><span>{report.capturedOfficerIds.map((id) => OFFICER_DEFS[id]?.name).join('、')}</span></div>}
            {report.retreatedOfficerIds.length > 0 && <div className="fate fate-retreated"><b>撤离</b><span>{report.retreatedOfficerIds.map((id) => OFFICER_DEFS[id]?.name).join('、')}{report.retreatCityId ? ` → ${CITIES_BY_ID[report.retreatCityId]?.name}` : ''}</span></div>}
            {report.goneOfficerIds.length > 0 && <div className="fate fate-gone"><b>下野</b><span>{report.goneOfficerIds.map((id) => OFFICER_DEFS[id]?.name).join('、')} · 余兵星散</span></div>}
          </div>
        )}
        <footer className="report-foot"><span>战果已写入共享存档 · {formatLocalTime(state.updatedAt)}</span><button type="button" className="btn btn-primary" onClick={onClose}>收卷 · 返回舆图</button></footer>
      </section>
    </div>
  );
}

function bestDevelopmentGain(city: CampaignState['cities'][string], officers: Array<{ id: string }>, stat: DevelopStat): number {
  if (!officers.length) return 0;
  const key = stat === 'agri' ? 'pol' : stat === 'commerce' ? 'zhi' : stat === 'order' ? 'cha' : 'lead';
  const best = [...officers].sort((a, b) => OFFICER_DEFS[b.id].stats[key] - OFFICER_DEFS[a.id].stats[key])[0];
  return Math.min(100 - city[stat], developmentGain(stat, best.id));
}

void AlertTriangle; void TentTree; void RULES_VERSION; void attackFoodCost; void Landmark; void Castle; void LoaderCircle;
void (null as unknown as Arm);
