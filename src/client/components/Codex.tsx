import { useMemo, useState } from 'react';
import { BookOpen, Compass, Search, Sparkles, Swords, X } from 'lucide-react';
import { CATALOG } from '../../game/catalog';
import { CARD_DEFS } from '../../game/cards';
import { OFFICER_DEFS, TERRAIN_RULES, WEATHER_RULES, ARM_LABEL } from '../viewData';
import { CardFace } from './CardFace';

type Tab = 'rules' | 'cards' | 'manual';
type Filter = 'all' | 'wu' | 'zhi' | 'signature' | 'unit';

export function Codex({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('rules');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const cards = useMemo(() => {
    const all = Object.values(CATALOG);
    return all.filter((c) => (filter === 'all' || c.kind === filter || (filter === 'wu' && c.kind === 'wu')) && (!query.trim() || c.name.includes(query.trim()) || c.desc.includes(query.trim()) || (c.officerId && OFFICER_DEFS[c.officerId]?.name.includes(query.trim()))));
  }, [filter, query]);
  return (
    <div className="modal-layer codex-layer" role="dialog" aria-modal="true" aria-label="烽烟九州规则典籍">
      <div className="modal-scrim" onClick={onClose}></div>
      <section className="codex ornate-frame">
        <header className="codex-head">
          <div><p className="eyebrow">FENYAN CODEX · 规则 v1.0</p><h2><BookOpen size={24} /> 烽烟九州 · 军略典籍</h2></div>
          <div className="codex-tabs" role="tablist">
            <button type="button" className={tab === 'rules' ? 'active' : ''} onClick={() => setTab('rules')}><Compass size={15} /> 天下规则</button>
            <button type="button" className={tab === 'cards' ? 'active' : ''} onClick={() => setTab('cards')}><Sparkles size={15} /> 牌策图鉴 <small>{Object.keys(CATALOG).length}</small></button>
            <button type="button" className={tab === 'manual' ? 'active' : ''} onClick={() => setTab('manual')}><Swords size={15} /> 行军手册</button>
          </div>
          <button type="button" className="icon-btn" aria-label="关闭典籍" onClick={onClose}><X size={21} /></button>
        </header>
        <div className="codex-content panel-scroll">
          {tab === 'rules' && <RulesTab />}
          {tab === 'cards' && (
            <div className="cards-codex">
              <div className="codex-filter">
                <div className="filter-pills">
                  {([['all', '全部'], ['unit', '兵力牌'], ['wu', '武力牌'], ['zhi', '谋略牌'], ['signature', '武将本命牌']] as Array<[Filter, string]>).map(([k, label]) => <button type="button" key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{label}</button>)}
                </div>
                <label className="codex-search"><Search size={15} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜牌名、效果或武将名…" /></label>
              </div>
              <p className="codex-count">共 {cards.length} 张牌 · 点击无需操作，鼠标悬停可看牌义提示。所有卡图均为本作原创文字印章与矢量纹样。</p>
              <div className="codex-card-grid">{cards.map((c) => <CardFace key={c.id} def={c} size="compendium" />)}</div>
            </div>
          )}
          {tab === 'manual' && <ManualTab />}
        </div>
        <footer className="codex-foot"><span>初版规则讨论稿 v0.9 → 实现冻结版 v1.0 · 2026-12-24</span><button type="button" className="btn btn-primary btn-small" onClick={onClose}>合卷</button></footer>
      </section>
    </div>
  );
}

function RulesTab() {
  return (
    <div className="codex-prose rules-page">
      <section className="codex-hero"><p className="eyebrow">核心宣言</p><h3>山河为局，名将为牌；一局定胜负，一牌见人心。</h3><p>这是一款单人对七 AI 的汉末战略卡牌游戏。战略层管理城池、人口、农桑商贸、操练城防、征兵、粮饷与行军；接敌后不再是自动战棋，而是双方以真实兵员为牌、以武将作牌组的单局三列对抗。</p></section>
      <div className="rules-two-col">
        <article><h4>一、继承了什么，删除了什么</h4><ul>
          <li><b>保留：</b>城池经营、人口与农商品、城防民心、征兵粮饷、武将属性忠诚、出征邻城、败将处置等战略骨架。</li>
          <li><b>删除：</b>武将体力、战场体力消耗、接敌后的格子移动力/攻击距离、自动战棋、士气条、单挑与装备店。</li>
          <li><b>替换：</b>兵力不再只是百分比或自动碰撞，而是每500人化一张牌；武将不上场挨打，只有兵力牌人数会减少，武将本人在战后才可能被俘、撤退或下野。</li>
        </ul></article>
        <article><h4>二、月度法则</h4><ul>
          <li>每月政令 = clamp(3 + ⌊城数/2⌋, 3, 8)。玩家结束后七雄依次行动，再统一月结。政令不跨月。</li>
          <li>金入=∑⌊人口/10000×(商业×0.8+民心×0.2)×0.45⌋；粮入=∑⌊人口/10000×农业×1.05+民心×0.35⌋。</li>
          <li>俸禄=30×在籍武将；军粮=⌈(各城驻军+预备兵)/15⌉。金不足民心−3；粮不足各城各兵种逃散8%、民心−2。</li>
          <li>劝农/兴商/修城/安民/练兵由驻城将属性决定收益；征兵500人扣人口与金，训练度按原兵×原训与新兵×40加权平均。城池≤10000人。</li>
          <li>人口月增 = ⌊人口×(0.002+民心/100000)⌋；每将每月可执行多道政令，不另计“体力”。</li>
        </ul></article>
        <article><h4>三、点将出征</h4><ul>
          <li>只能从己方城攻击舆图相邻敌城。主将1名、副将最多2名，均须在本城，且出后至少留一将。出征1–10000人，耗1政令与⌈总兵/100⌉粮。</li>
          <li>主将带：武力属性牌 + 智力属性牌 + 本命牌×2。每副将仅带自己的本命牌×1。属性候选+本命牌最多20张功能牌，超出时按规则裁去部分属性牌。</li>
          <li>智牌数：90+为10、80+为7、70+为6、60+为5、其余3。武牌数：≥95为10、≥85为8、≥70为6、≥55为4、≥40为2、其余1。</li>
          <li>守方由该城全部驻军应战，取综合最高的至多三将组牌；城防为己方全体守军加战力。</li>
        </ul></article>
        <article><h4>四、牌桌行动</h4><ul>
          <li>双方各6张起手，手牌上限8，牌库空不洗回。正常交替行动：每人每次打1张合法牌或鸣金。没有合法普通牌必须自动鸣金。</li>
          <li>双方各完成一次正常行动=1战斗轮。轮末尚未鸣金且手牌&lt;5者补至5；然后重置轮。Pass后另一方连续行动，不触发轮补牌。</li>
          <li>强行军是唯一奖励行动：原牌结算后立即额外部署1张合法兵力，不增加轮计数；仍受空营封锁。也可直接Pass放弃奖励。</li>
          <li>双方都Pass立即比较已部署单位的有效总战力。高者胜、平局守城方保住城；攻方平局余部退回出发城，不触发战败处置。</li>
        </ul></article>
      </div>
      <article><h4>五、有效战力公式</h4><div className="formula-box"><code>基础 = 兵种基础战力 × 当前人数 ÷ 编制人数</code><span>↓</span><code>× 共享地形 × 共享天气 × (1+单位百分比加成) × 训练修正 × (守方?城防修正:1) + 固定战力加成</code></div><p className="codex-p">步/弓/骑满500人基础战力为 <b>4.0 / 4.0 / 5.0</b>。训练修正=1+训练/500（上限+20%）；守方城防修正=1+城防/1000（上限+10%）。结果四舍五入到一位小数，负值按0。固定加成不被地形/天气/城防再次放大。</p></article>
      <div className="env-tables">
        <table><caption>共享地形（同时作用于双方）</caption><thead><tr><th>地形</th><th>步</th><th>弓</th><th>骑</th><th>火攻</th><th>效果</th></tr></thead><tbody>{Object.entries(TERRAIN_RULES).map(([k, v]) => <tr key={k}><th>{({ plain: '平原', hill: '丘陵', mountain: '山地', forest: '森林', river: '河流' })[k as 'plain']} · {v.title}</th><td>×{v.arms.inf}</td><td>×{v.arms.arc}</td><td>×{v.arms.cav}</td><td>×{v.fire}</td><td>{v.text}</td></tr>)}</tbody></table>
        <table><caption>共享天气（同时作用于双方）</caption><thead><tr><th>天气</th><th>步</th><th>弓</th><th>骑</th><th>火攻</th><th>效果</th></tr></thead><tbody>{Object.entries(WEATHER_RULES).map(([k, v]) => <tr key={k}><th>{({ clear: '晴', rain: '雨', wind: '风', fog: '雾' })[k as 'clear']} · {v.title}</th><td>×{v.arms.inf}</td><td>×{v.arms.arc}</td><td>×{v.arms.cav}</td><td>×{v.fire}</td><td>{v.text}</td></tr>)}</tbody></table>
      </div>
      <div className="rules-two-col">
        <article><h4>六、计谋、封锁与反制</h4><ul>
          <li><b>伤害/治疗：</b>伤害先扣护盾 ward，再按实际扣人数；单位人数到0移出，不能复活。治疗只选存活受伤单位，最多补回编制。护盾吸收量消耗，未用护盾不增加战力。</li>
          <li><b>空营计：</b>选择敌列，直到对方下一次自己回合结束不能在该列部署新单位。普通部署、强行军额外部署、诱敌/调虎离山强制部署都受限；已上场单位照常生效受强化。层数可叠加，每过目标一个回合减1。</li>
          <li><b>火攻：</b>选敌方一列，对该列所有敌方单位造成⌈110×地形火倍率×天气火倍率⌉（四舍五入到整数）。密林+风可达248，河流+雨仅28。</li>
          <li><b>诱敌：</b>从敌方手牌全部兵力牌中随机一张，强制部署到其兵种列，仍归敌方控制、仍为满编制；若该列被空营封锁则留在手牌。无论成败诱敌与行动都消耗。</li>
          <li><b>调虎离山：</b>先指定一列，只随机该列手牌兵力牌强制尝试部署；若该列封锁或无该列牌则失败留手，其余同诱敌。</li>
          <li><b>响应栈：</b>可识破计谋打出后，只有反制牌可响应。识破取消栈顶敌方可识破计谋；反间取消栈顶敌方识破/反间。双方连续两次不响应后从栈顶逆序结算。例：空营计→识破→反间，最后反间取消识破，空营计生效。反制不占正常行动；无论是否被取消均入弃牌堆；已Pass方不可响应。</li>
          <li><b>观星</b>抽1；<b>天时</b>改天气（可识破）；<b>激励</b>+2；<b>坚阵</b>限步兵+2与100盾；<b>冲锋</b>限骑兵+3；<b>突击</b>160伤害；<b>协同作战</b>每个同兵种其他友军+1。</li>
        </ul></article>
        <article><h4>七、战后：占城、战俘与计算</h4><ul>
          <li>未部署的兵力牌完整保留；只有已部署单位受的净伤害成为实际损失，治疗恢复的保留。战后余兵=初始−净损失；被替换或撤退单位保留余兵（本版初始牌表未启用强制替换）。</li>
          <li>攻方胜占目标城：攻方余部与出征将入城；城防−15、民心−20。败方全部守将整队同命，不入胜方牌组：<b>被俘</b>则武将成为胜方俘虏，余兵全部转胜方预备兵池；<b>撤退</b>则全队携余兵撤至图最近己方城，超出容量或20牌编制部分转己方预备兵池；<b>无己方城</b>则下野，余兵散失。</li>
          <li>守方胜：城不破，攻方按上述处置。平局：攻方直接退兵，守方保有城，无战败处置。</li>
          <li><b>被俘概率：</b>以败方队内最高武力 Wu、战后总余兵 R、余兵率 r、最短路程 d、沿途不属于败方的中间节点 h：<code>Z=0.15−0.035×(Wu−50)+0.00045×(2500−R)+0.9×(0.5−r)+0.28×(d−1)+0.35×h</code>，<code>P=clamp(1/(1+e^−Z),0.05,0.95)</code>。被俘只影响武将归属，不额外减少卡牌已结算的士兵。</li>
          <li><b>招降：</b>耗1政令100金，<code>P=clamp(0.05+君主魅力/300+(100−原忠贞)/180,0.05,0.90)</code>。成功加入己方并驻入在城武将最少之城，动态忠贞60；失败仍为俘虏，金令不退。</li>
          <li>余数编制与容量：每兵种每个500人或不足500余数生成1张牌，低编制牌按实际人数/编制缩放；若余数使兵力牌超过20张，须调整出征/调拨；撤退溢出自动转预备池。</li>
        </ul></article>
      </div>
      <p className="codex-footnote">设计边界：此为本作对规则书 v0.9 的冻结实现，并非《霸王的大陆》或《巫师3》的商业规则原文。卡牌对战为单局三列，无三局两胜、无玩家牌库自由构筑、无单挑/体力。</p>
    </div>
  );
}

function ManualTab() {
  return (
    <div className="codex-prose manual-page">
      <div className="rules-two-col">
        <article><h4>壹 · 入局与三公共档</h4><ol>
          <li>主界面三卷存档存于服务器，同一部署上所有人看到同一组进度。空档点「于此立国」自选一雄；已有进度点「继续逐鹿」；要覆盖需二次确认，不影响另外两档。</li>
          <li>每次出牌、内政、结束月令都会即时写盘。另一个页面以旧版本提交会被拒绝，并自动载入最新局势，不需要刷新浏览器。</li>
          <li>「归营」仅返回主界面，不放弃进度；再次进入当前档即回到原局面，包括打到一半的牌局。</li>
        </ol></article>
        <article><h4>贰 · 治一国</h4><ol>
          <li>点击舆图任意城池阅览。我方城右侧显示农/商/城防/民心/训练、人口、驻军分池。</li>
          <li>「劝农、兴商、修城、安民、练兵」须从该城现存武将选一人执行；属性越高增益越大，各消耗1政令与相应金/粮。</li>
          <li>「征兵」每批500人，自选步/弓/骑；花步280金、弓360金、骑450金；会扣人口并影响训练。</li>
          <li>「整编」把预备兵池调回城池，需满足≤10000人和余数牌≤20张。</li>
          <li>「结束本月」后七雄各自行动。若被他国进攻，会自动进入牌局，由你守卫。政令不累计。</li>
        </ol></article>
        <article><h4>叁 · 出征与牌局</h4><ol>
          <li>选中我方城，在「出征邻邦」选目标；或在敌城面板选择相邻我方城「从此城出征」。</li>
          <li>出征对话框选主将与副将，调三兵种人数；显示总兵、耗粮、牌数。点「发兵接敌」扣费并进入牌局。</li>
          <li>牌局上半部是对手阵容，下半部是你。中间共享地形与天气显示于顶栏。</li>
          <li><b>出牌：</b>点击可用手牌选中；若无需目标，在右下按「部署/打出」；若需目标，战场会金光高亮可点的敌方/我方单位或列，点击目标即结算。天时牌在右下选择天气。</li>
          <li><b>反制：</b>对手打出可识破计谋时，右下变为响应界面。发亮的【识破】【反间】可点选并确认，也可点「不出牌·静观其变」。AI 对你打出的计谋也可能自动反制。</li>
          <li><b>鸣金：</b>点右下「鸣金收兵」并确认。Pass 不可撤回。双方都Pass后出结算战报，返回舆图。</li>
        </ol></article>
        <article><h4>肆 · 看图识牌与界面符号</h4><ul>
          <li>卡牌左上「兵力/武力/谋略/将略」是四个类别；签名牌与普通属性牌同为功能牌，共用20张额度。</li>
          <li>单位牌大数字是当前<b>有效战力</b>（一位小数），条是当前人数/编制；金色+数字是固定战力，百分比是临时战力倍率，◆是护盾吸收池。</li>
          <li>每列左侧显示「地×… 天×…」是共用环境对应该兵种的基础倍率，不含训练、城防、卡牌buff。</li>
          <li>战报中的「被俘概率」是结算前概率；实际由种子随机判定。未部署士兵不受伤，应保留的兵员会如实回到战略层。</li>
          <li>目标：攻占全部其他势力或使其全灭。最后一城失守则败北。</li>
        </ul></article>
      </div>
      <div className="manual-tip"><b>初学者三步：</b>先给每城留2名以上武将，优先点1–2次「练兵」与「征兵」；挑守军较少、城防不高的邻敌，用主将与副将的本命牌配合属性牌集中强化一列；牌局中留意对手不补牌、Pass方不再响应，适当时机用一张关键牌或反制换取节奏。</div>
    </div>
  );
}

void CARD_DEFS;
void ARM_LABEL;
