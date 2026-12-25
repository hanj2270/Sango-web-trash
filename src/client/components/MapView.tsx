import { Compass } from 'lucide-react';
import type { CampaignState } from '../../game/types';
import { CITIES, CITIES_BY_ID, FACTIONS_BY_ID } from '../viewData';
import { armyTotal } from '../format';

interface Props {
  state: CampaignState;
  selectedCityId: string;
  playerFactionId: string;
  onSelect: (cityId: string) => void;
}

const W = 1000;
const H = 680;
const px = (x: number) => (x / 100) * W;
const py = (y: number) => (y / 100) * H;

export function MapView({ state, selectedCityId, playerFactionId, onSelect }: Props) {
  const edges: Array<{ a: string; b: string }> = [];
  const seen = new Set<string>();
  for (const c of CITIES) {
    for (const n of c.links) {
      const key = [c.id, n].sort().join('|');
      if (!seen.has(key)) { seen.add(key); edges.push({ a: c.id, b: n }); }
    }
  }
  const selected = CITIES_BY_ID[selectedCityId];
  return (
    <div className="map-wrap">
      <div className="map-heading">
        <div>
          <p className="eyebrow">山河舆图 · 天下二十四城</p>
          <h2>九州形势</h2>
        </div>
        <div className="map-legend"><span><i className="you"></i>我方疆域</span><span><i className="link"></i>可行军之路</span><span><i className="gold"></i>当前选中</span></div>
      </div>
      <div className="map-board" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg className="map-svg" viewBox={`0 0 ${W} ${H}`} role="presentation">
          <defs>
            <radialGradient id="mapGlow" cx="48%" cy="45%" r="65%"><stop offset="0" stopColor="#213d3b" stopOpacity=".72" /><stop offset=".55" stopColor="#112528" stopOpacity=".82" /><stop offset="1" stopColor="#071013" stopOpacity="1" /></radialGradient>
            <linearGradient id="edgeGold" x1="0" x2="1"><stop offset="0" stopColor="#b99a5c" stopOpacity=".1" /><stop offset=".5" stopColor="#f0d58f" stopOpacity=".8" /><stop offset="1" stopColor="#b99a5c" stopOpacity=".1" /></linearGradient>
            <filter id="softGlow"><feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            <pattern id="mapGrid" width="46" height="46" patternUnits="userSpaceOnUse"><path d="M46 0H0V46" fill="none" stroke="#8eb1a1" strokeOpacity=".04" /></pattern>
          </defs>
          <rect width={W} height={H} fill="url(#mapGlow)" />
          <rect width={W} height={H} fill="url(#mapGrid)" />
          {/* Original painterly land and ridge motifs; not a political boundary map. */}
          <path className="ink-land" d="M156 246 Q195 176 314 161 Q420 105 562 142 Q702 117 791 193 Q858 258 818 340 Q872 419 817 493 Q735 586 587 603 Q468 648 333 598 Q201 566 160 474 Q94 372 156 246Z" />
          <g className="contours" fill="none">
            <path d="M166 317 Q261 252 357 248 T542 218 T752 242" />
            <path d="M142 418 Q268 360 363 391 T613 359 T841 413" />
            <path d="M185 505 Q295 475 388 509 T600 509 T794 499" />
            <path d="M267 218 Q320 276 273 342 M658 210 Q702 282 667 350 M314 540 Q358 564 413 549 M688 539 Q738 519 772 472" />
          </g>
          {/* Stylized Yellow River & Yangtze courses */}
          <path className="map-river yellow" d="M280 252 Q337 292 385 268 T458 268 T529 300 T601 298 T678 327 Q705 341 674 356" />
          <path className="map-river yangtze" d="M242 425 Q320 442 382 430 T466 442 T548 459 T623 482 T687 458 T768 462" />
          <text x="567" y="346" className="river-label">黄 河</text>
          <text x="500" y="473" className="river-label">长 江</text>
          {/* subtle mountain silhouettes */}
          <g className="ink-mountains" fill="none" strokeLinejoin="round">
            <path d="M208 222 l22 -34 l17 21 l16 -29 l25 40 M262 222 l19 -25 l14 23 M690 239 l22 -31 l15 22 l17 -28 l20 36 M748 251 l16 -22 l14 24" />
            <path d="M265 578 l22 -32 l17 21 l17 -29 l26 37 M675 563 l21 -34 l14 20 l19 -27 l23 41 M715 580 l13 -18 l15 20" />
            <path d="M553 204 l14 -19 l13 16 l10 -15 l17 21 M372 562 l16 -22 l12 19 l13 -20 l18 24" />
          </g>
          <g className="map-edges">
            {edges.map(({ a, b }) => {
              const A = CITIES_BY_ID[a]; const B = CITIES_BY_ID[b];
              const incident = a === selectedCityId || b === selectedCityId;
              const friendlyLink = A.factionId === playerFactionId && B.factionId === playerFactionId;
              return <line key={`${a}-${b}`} x1={px(A.x)} y1={py(A.y)} x2={px(B.x)} y2={py(B.y)} className={`map-edge ${incident ? 'is-incident' : ''} ${friendlyLink ? 'is-friendly' : ''}`} />;
            })}
          </g>
        </svg>
        <div className="map-watermark"><Compass size={16} /> 山川形胜 · 兵家必争</div>
        <div className="compass-rose" aria-hidden="true"><span>北</span><i></i></div>
        <div className="city-layer">
          {CITIES.map((def) => {
            const city = state.cities[def.id];
            const owner = FACTIONS_BY_ID[city.ownerId];
            const isPlayer = city.ownerId === playerFactionId;
            const isSelected = def.id === selectedCityId;
            const isNeighbor = selected?.links.includes(def.id) ?? false;
            const total = armyTotal(city.troops);
            return (
              <button
                type="button" key={def.id}
                className={`city-node ${isPlayer ? 'is-own' : 'is-rival'} ${isSelected ? 'is-selected' : ''} ${isNeighbor ? 'is-neighbor' : ''}`}
                style={{ left: `${def.x}%`, top: `${def.y}%`, ['--node-color' as string]: owner.color, ['--node-accent' as string]: owner.accent }}
                onClick={() => onSelect(def.id)}
                aria-label={`${def.name}，${owner.name}所属，驻军${total}人，地形${def.terrain}${isOwnLabel(isPlayer)}`}
                aria-pressed={isSelected}
                data-city={def.id}
                title={`${def.name} · ${owner.name} · 驻军 ${total}`}
              >
                <span className="city-ring">
                  <span className="city-name">{def.name}</span>
                  {isPlayer && <span className="city-home-dot"></span>}
                </span>
                <span className="city-garrison">{total.toLocaleString('zh-CN')}<small>兵</small></span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="map-footnote"><span>点击城池查看军情与政令</span><span>{selected ? `当前：${selected.name} · ${FACTIONS_BY_ID[state.cities[selected.id].ownerId].name}` : ''}</span></div>
    </div>
  );
}

function isOwnLabel(isPlayer: boolean): string { return isPlayer ? '，我方' : ''; }
