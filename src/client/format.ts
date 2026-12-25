import type { Arm, Troops, Weather, Terrain } from '../game/types';
import { FACTIONS_BY_ID, WEATHER_LABEL, TERRAIN_LABEL } from '../game/world';

export const MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];

export function armyTotal(t: Troops): number {
  return t.inf + t.arc + t.cav;
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

export function formatLocalTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeShort(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const FACTION_COLORS: Record<string, { color: string; accent: string; short: string; name: string }> = Object.fromEntries(
  Object.values(FACTIONS_BY_ID).map((f) => [f.id, { color: f.color, accent: f.accent, short: f.short, name: f.name }])
);

export const ARM_GLYPH: Record<Arm, string> = { inf: '步', arc: '弓', cav: '骑' };
export const ARM_ROMAN: Record<Arm, string> = { inf: '盾', arc: '羽', cav: '骑' };
export const WEATHER_GLYPH: Record<Weather, string> = { clear: '晴', rain: '雨', wind: '风', fog: '雾' };
export const TERRAIN_GLYPH: Record<Terrain, string> = { plain: '原', hill: '丘', mountain: '山', forest: '林', river: '泽' };
export { WEATHER_LABEL, TERRAIN_LABEL };
