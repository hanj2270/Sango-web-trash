import { useState, type CSSProperties } from 'react';
import { BookOpen, Crown, LoaderCircle, LockKeyhole, Plus, RotateCcw, ScrollText, Swords, Users, X } from 'lucide-react';
import type { SaveSummary } from '../../game/types';
import { CITIES_BY_ID, FACTIONS, FACTIONS_BY_ID, OFFICER_DEFS, OFFICER_IDS_BY_FACTION, OWNED_CITY_NAMES } from '../viewData';
import { formatLocalTime, MONTH_NAMES } from '../format';

interface Props {
  slots: SaveSummary[];
  loading: boolean;
  online: boolean;
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpen: (slot: number) => void;
  onNew: (slot: number, factionId: string, overwrite: boolean) => Promise<void>;
  onCodex: () => void;
}

function Backdrop() {
  return (
    <div className="lobby-backdrop" aria-hidden="true">
      <div className="sky-wash"></div>
      <div className="moon-disc"></div>
      <div className="title-cloud cloud-a"></div>
      <div className="title-cloud cloud-b"></div>
      <svg className="title-mountains" viewBox="0 0 1600 700" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="mtnFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1e3036" /><stop offset="1" stopColor="#0e1b20" /></linearGradient>
          <linearGradient id="mtnMid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#142529" /><stop offset="1" stopColor="#091418" /></linearGradient>
          <linearGradient id="mtnNear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1517" /><stop offset="1" stopColor="#050b0d" /></linearGradient>
        </defs>
        <path fill="url(#mtnFar)" d="M0 530 L100 478 L170 506 L280 376 L355 446 L440 305 L515 405 L596 364 L675 427 L790 242 L882 388 L972 332 L1080 414 L1192 302 L1286 420 L1396 330 L1510 441 L1600 390 L1600 700 L0 700Z" />
        <path fill="url(#mtnMid)" d="M0 590 L120 518 L230 568 L336 462 L450 542 L572 450 L680 558 L806 437 L918 545 L1042 469 L1150 550 L1272 428 L1384 534 L1500 486 L1600 541 L1600 700 L0 700Z" />
        <path fill="none" stroke="#c3a56a" strokeOpacity=".12" d="M0 570 Q280 510 420 542 T800 500 T1250 518 T1600 490" />
        <path fill="none" stroke="#c3a56a" strokeOpacity=".08" d="M0 600 Q300 544 510 568 T940 528 T1390 552 T1600 526" />
        <path fill="url(#mtnNear)" d="M0 665 L140 618 L300 645 L472 585 L640 652 L820 597 L1000 655 L1160 584 L1300 638 L1450 611 L1600 646 L1600 700 L0 700Z" />
      </svg>
      <div className="lobby-vignette"></div>
    </div>
  );
}

function SlotCard({ slot, index, busy, onOpen, onPick, onConfirmedNew }: {
  slot: SaveSummary; index: number; busy: boolean; onOpen: () => void;
  onPick: (overwrite: boolean) => void; onConfirmedNew?: never;
}) {
  const [confirming, setConfirming] = useState(false);
  const numeral = ['壹', '贰', '叁'][index];
  if (!slot.occupied) {
    return (
      <article className={`save-slot is-empty ${busy ? 'is-busy' : ''}`} data-slot={slot.slot} data-testid={`slot-${slot.slot}`}>
        <div className="slot-ornament top"></div>
        <div className="slot-number">{numeral}<small>号档</small></div>
        <div className="empty-seal"><Plus size={26} strokeWidth={1.4} /><span>虚位以待</span></div>
        <h3>尚无逐鹿之人</h3>
        <p>于此存档立国，选择一位雄主，与七路诸侯共争天下。</p>
        <button type="button" className="btn btn-primary slot-action" disabled={busy} onClick={() => onPick(false)}>
          {busy ? <LoaderCircle size={17} className="spin" /> : <Crown size={17} />} 于此立国
        </button>
        <div className="slot-foot"><span>全站共用存档位</span><span>版本 —</span></div>
      </article>
    );
  }
  const fac = slot.playerFactionId ? FACTIONS_BY_ID[slot.playerFactionId] : undefined;
  const outcomeLabel = slot.outcome === 'victory' ? '一统天下' : slot.outcome === 'defeat' ? '霸业已终' : '天下未定';
  return (
    <article className={`save-slot is-occupied ${busy ? 'is-busy' : ''}`} data-slot={slot.slot} data-testid={`slot-${slot.slot}`} style={{ '--faction-color': fac?.color ?? '#d9b56d', '--faction-accent': fac?.accent ?? '#ffe6a6' } as CSSProperties}>
      <div className="slot-ornament top"></div>
      <div className="slot-head">
        <div className="slot-number">{numeral}<small>号档</small></div>
        <span className={`outcome-chip outcome-${slot.outcome ?? 'playing'}`}>{outcomeLabel}</span>
      </div>
      <div className="slot-ruler">
        <div className="faction-seal big" style={{ background: `radial-gradient(circle at 35% 30%, ${fac?.color ?? '#888'}, ${fac?.color ?? '#888'}55 75%, #0a1115 110%)` }}>
          <span>{fac?.short}</span>
        </div>
        <div>
          <p className="eyebrow">{fac?.name}麾下 · {fac?.motto}</p>
          <h3>{slot.year}年 · {MONTH_NAMES[(slot.month ?? 1) - 1]}</h3>
          <p className="slot-sub">建安逐鹿，胜败未央</p>
        </div>
      </div>
      <div className="slot-stats">
        <div><b>{slot.cities}<small> / 24</small></b><span>城池</span></div>
        <div><b>{slot.officers}</b><span>在籍将</span></div>
        <div><b>{slot.troopTotal?.toLocaleString('zh-CN')}</b><span>带甲</span></div>
      </div>
      <div className="slot-saved">最近落盘 · {formatLocalTime(slot.updatedAt)} · 进度版本 v{slot.version}</div>
      <div className="slot-buttons">
        <button type="button" className="btn btn-primary slot-action" disabled={busy} onClick={onOpen}>
          <Swords size={17} /> 继续逐鹿
        </button>
        <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setConfirming(true)} title="覆盖并另立新档" aria-label={`重开${numeral}号档`}><RotateCcw size={15} /> 重开</button>
      </div>
      {confirming && (
        <div className="inline-confirm" role="alertdialog" aria-label="确认覆盖存档">
          <p><strong>覆盖{numeral}号档？</strong>当前 {fac?.name ?? ''}的进度将被永久替换，无法恢复。其他两档不受影响。</p>
          <div className="inline-confirm-actions">
            <button type="button" className="btn btn-danger btn-small" onClick={() => { setConfirming(false); onPick(true); }}>确认覆盖</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirming(false)}>再想想</button>
          </div>
        </div>
      )}
      <div className="slot-ornament bottom"></div>
    </article>
  );
}

function FactionPicker({ slot, overwrite, busy, error, onClose, onConfirm }: {
  slot: number; overwrite: boolean; busy: boolean; error: string | null; onClose: () => void; onConfirm: (factionId: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = chosen ? FACTIONS_BY_ID[chosen] : null;
  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label="选择势力">
      <div className="modal-scrim" onClick={() => !busy && onClose()}></div>
      <section className="faction-modal ornate-frame">
        <header className="modal-head">
          <div>
            <p className="eyebrow">择一雄主 · 授命立国</p>
            <h2>初平元年，谁主沉浮？</h2>
            <p className="modal-lead">你将独自执掌所选势力的政令、将令与牌局；其余七雄由电脑各怀野心，自行争伐。</p>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭" disabled={busy} onClick={onClose}><X size={20} /></button>
        </header>
        {overwrite && <div className="notice-strip warn"><RotateCcw size={15} /> 你正在重新开始 <strong>{slot} 号公共存档</strong>。确认立国后，旧进度将被替换。</div>}
        <div className="faction-grid">
          {FACTIONS.map((f) => {
            const active = chosen === f.id;
            const officers = OFFICER_IDS_BY_FACTION[f.id];
            const iconOfficers = officers.filter((id) => id !== f.rulerId).sort((a, b) => (OFFICER_DEFS[b].stats.wu + OFFICER_DEFS[b].stats.zhi) - (OFFICER_DEFS[a].stats.wu + OFFICER_DEFS[a].stats.zhi)).slice(0, 3);
            const style = { '--faction-color': f.color, '--faction-accent': f.accent } as CSSProperties;
            return (
              <button type="button" key={f.id} className={`faction-choice ${active ? 'is-active' : ''}`} style={style} data-faction={f.id} aria-pressed={active} onClick={() => setChosen(f.id)}>
                <div className="choice-top">
                  <div className="faction-seal"><span>{f.short}</span></div>
                  <div><h3>{f.name}</h3><p>{f.motto}</p></div>
                </div>
                <p className="choice-desc">{f.description}</p>
                <div className="choice-meta"><span>基业</span><b>{OWNED_CITY_NAMES[f.id].join(' · ')}</b></div>
                <div className="choice-meta"><span>股肱</span><b>{iconOfficers.map((id) => OFFICER_DEFS[id].name).join('、')}</b></div>
                <div className="choice-ribbon">选择 {f.name}</div>
              </button>
            );
          })}
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <footer className="modal-foot">
          <div className="choice-summary">{selected ? <><strong>{selected.name}</strong><span>{selected.rulerId ? OFFICER_DEFS[selected.rulerId].title : ''} · 三城八将，共图大业</span></> : <span>请选择一方势力以继续。</span>}</div>
          <div className="foot-actions">
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>返回</button>
            <button type="button" className="btn btn-primary btn-large" disabled={!selected || busy} data-testid="confirm-faction" onClick={() => chosen && onConfirm(chosen)}>
              {busy ? <LoaderCircle size={18} className="spin" /> : <Crown size={18} />} {overwrite ? '覆盖旧档 · 重新立国' : `受命立国 · ${slot}号档`}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}

export function Lobby({ slots, loading, online, busy, error, onRefresh, onOpen, onNew, onCodex }: Props) {
  const [picking, setPicking] = useState<{ slot: number; overwrite: boolean } | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const totalCities = slots.filter((s) => s.occupied).reduce((n, s) => n + (s.cities ?? 0), 0);
  return (
    <div className="lobby-screen">
      <Backdrop />
      <header className="lobby-top">
        <div className="lobby-brand"><span className="brand-seal">烽</span><span>烽烟九州<small>FENYAN · NINE PROVINCES</small></span></div>
        <div className="lobby-top-actions">
          <span className={`server-pill ${online ? 'is-online' : 'is-offline'}`}><i></i>{online ? '共享存档在线' : '连接中断'}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={onCodex}><BookOpen size={16} /> 规则典籍</button>
        </div>
      </header>
      <main className="lobby-main">
        <section className="hero-copy">
          <p className="hero-kicker"><span></span>汉末乱世 · 战略卡牌 · 单人推演<span></span></p>
          <h1><span>烽烟</span><span className="gold">九州</span></h1>
          <p className="hero-sub">山河为局，名将为牌。</p>
          <p className="hero-desc">执一州之政，观八雄之势。春耕秋赋、募卒练兵、发兵攻城；两军相接，则名将与百战之卒化作掌中牌阵——一计可锁千军，一牌可定山河。</p>
          <div className="hero-tags"><span><Crown size={15} /> 自选一雄</span><span><Users size={15} /> 七雄皆 AI</span><span><LockKeyhole size={15} /> 全站三档共用</span><span><Swords size={15} /> 即时牌局决战</span></div>
        </section>
        <section className="slots-section">
          <div className="section-heading">
            <div><p className="eyebrow"> PUBLIC ARCHIVES</p><h2>天下三卷 · 公共存档</h2></div>
            <button type="button" className="btn btn-ghost btn-small" onClick={onRefresh} disabled={loading}>{loading ? <LoaderCircle size={15} className="spin" /> : <RotateCcw size={15} />} 刷新三档</button>
          </div>
          <p className="slots-note"><LockKeyhole size={14} /> 三个档位由访问本站的所有玩家共同读取与续写；每次操作即时落盘，同一档旧页面不能覆盖新进度。每档仍是你的单机推演。</p>
          {online && !loading && slots.length === 0 ? <div className="lobby-offline"><p>暂时无法读取共享三档。</p><button className="btn btn-primary" onClick={onRefresh}>重新连接</button></div> : (
            <div className="slots-grid">
              {(loading && slots.length === 0 ? [1, 2, 3].map((slot) => ({ slot, occupied: false, version: 0 } as SaveSummary)) : slots).map((slot, i) => (
                <SlotCard key={slot.slot} slot={slot} index={i} busy={busy || loading} onOpen={() => onOpen(slot.slot)} onPick={(overwrite) => { setPickError(null); setPicking({ slot: slot.slot, overwrite }); }} />
              ))}
            </div>
          )}
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="lobby-legend">
            <div><ScrollText size={18} /><span><b>三卷同陈</b>1 / 2 / 3 号档独立进度、同一份尘埃落定</span></div>
            <div><LockKeyhole size={18} /><span><b>乐观锁防覆盖</b>旧页面提交会被拒绝并载入最新局势</span></div>
            <div><Crown size={18} /><span><b>服务器直存</b>不依赖本机浏览器缓存，换设备可续</span></div>
          </div>
        </section>
      </main>
      <footer className="lobby-foot"><span>烽烟九州 · 原创造型战略卡牌</span><span>规则 v1.0 · 无体力战棋 / 三列牌战 / 单局定胜负</span><span>八势力 · 二十四城 · 六十四将 · 六十四张本命牌</span></footer>
      {picking && (
        <FactionPicker slot={picking.slot} overwrite={picking.overwrite} busy={busy} error={pickError} onClose={() => { if (!busy) { setPicking(null); setPickError(null); } }}
          onConfirm={async (fid) => { setPickError(null); try { await onNew(picking.slot, fid, picking.overwrite); } catch (e) { setPickError(e instanceof Error ? e.message : '立国失败，请重试'); } }} />
      )}
    </div>
  );
}
