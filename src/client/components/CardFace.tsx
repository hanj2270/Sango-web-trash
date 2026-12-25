import type { CSSProperties } from 'react';
import type { CardDef, CardInstance } from '../../game/types';
import { FACTION_COLORS } from '../format';

export type CardSize = 'hand' | 'display' | 'compendium';

const KIND_LABEL: Record<CardDef['kind'], string> = { unit: '兵力', wu: '武力', zhi: '谋略', signature: '将略' };
const ARM_LABEL_CARD: Record<string, string> = { inf: '步兵', arc: '弓兵', cav: '骑兵' };

export interface CardFaceProps {
  def: CardDef;
  instance?: CardInstance;
  size?: CardSize;
  selected?: boolean;
  playable?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
  className?: string;
}

export function CardFace({ def, instance, size = 'hand', selected, playable, dimmed, onClick, className }: CardFaceProps) {
  const kind = def.kind;
  const color = def.factionId ? FACTION_COLORS[def.factionId]?.color : undefined;
  const glyph = kind === 'unit'
    ? ({ inf: '步', arc: '弓', cav: '骑' } as Record<string, string>)[def.arm ?? 'inf']
    : def.name.slice(0, kind === 'signature' ? 2 : 1);
  const subtitle = kind === 'unit'
    ? `${ARM_LABEL_CARD[def.arm ?? 'inf']} · ${instance?.maxMen ?? 500}人`
    : def.kind === 'signature' ? '武将本命牌' : def.counterable ? '计谋 · 可识破' : def.responseOnly ? '反制 · 仅响应' : def.kind === 'wu' ? '武力牌' : '谋略牌';
  const style = { '--card-accent': color ?? (def.arm === 'cav' ? '#d46a5a' : def.arm === 'arc' ? '#63b6a1' : def.arm === 'inf' ? '#c99a5b' : kind === 'signature' ? '#f0ca72' : kind === 'zhi' ? '#86aee0' : '#e18a75') } as CSSProperties;
  const classes = ['game-card', `card-${kind}`, `card-${size}`, selected ? 'is-selected' : '', playable ? 'is-playable' : '', dimmed ? 'is-dimmed' : '', className ?? ''].filter(Boolean).join(' ');
  const content = (
    <>
      <div className="card-art" aria-hidden="true">
        <svg viewBox="0 0 160 90" preserveAspectRatio="none">
          <path d="M0 72 L28 44 L48 59 L77 22 L101 54 L122 36 L160 69 L160 90 L0 90Z" fill="currentColor" opacity=".18" />
          <path d="M0 79 L36 56 L60 68 L97 41 L125 61 L160 49 L160 90 L0 90Z" fill="currentColor" opacity=".12" />
          <circle cx="124" cy="19" r="10" fill="currentColor" opacity=".22" />
        </svg>
        <span className="card-glyph">{glyph}</span>
        <span className="card-kind-tag">{KIND_LABEL[kind]}</span>
        {def.arm && <span className="card-arm-tag">{ARM_LABEL_CARD[def.arm]}</span>}
      </div>
      <div className="card-body">
        <div className="card-heading">
          <strong className="card-name">{def.name}</strong>
          {def.kind === 'unit' ? <span className="card-stat">{def.basePower?.toFixed(1)}</span> : null}
        </div>
        <div className="card-sub">{subtitle}{def.kind === 'unit' ? ' · 基础战力' : ''}</div>
        {size !== 'hand' || true ? <p className="card-desc">{def.desc}</p> : null}
        <div className="card-ornament"><span></span><i>◆</i><span></span></div>
      </div>
    </>
  );
  if (onClick) {
    return <button type="button" className={classes} style={style} onClick={onClick} aria-pressed={selected} title={`${def.name}：${def.desc}`}>{content}</button>;
  }
  return <div className={classes} style={style}>{content}</div>;
}

export function CardBack({ count, small }: { count?: number; small?: boolean }) {
  return (
    <div className={`card-back ${small ? 'is-small' : ''}`} aria-hidden="true">
      <div className="card-back-inner"><span>烽</span></div>
      {typeof count === 'number' && <b className="card-back-count">{count}</b>}
    </div>
  );
}
