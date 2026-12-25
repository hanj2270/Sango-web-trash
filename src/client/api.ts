import type { BattleAction, CampaignAction, SaveSnapshot, SaveSummary } from '../game/types';

export class ApiFailure extends Error {
  status: number;
  code: string;
  current?: SaveSnapshot;
  constructor(status: number, code: string, message: string, current?: SaveSnapshot) {
    super(message);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
    this.current = current;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: init?.body ? { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } : init?.headers });
  } catch {
    throw new ApiFailure(0, 'NETWORK', '无法连接游戏服务器，请检查服务是否在运行后重试。');
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* non-json */ }
  if (!res.ok) {
    const obj = (data ?? {}) as { error?: string; message?: string; current?: SaveSnapshot };
    throw new ApiFailure(res.status, obj.error ?? 'HTTP_ERROR', obj.message ?? `请求失败（HTTP ${res.status}）`, obj.current);
  }
  return data as T;
}

export interface SaveListResponse { slots: SaveSummary[]; edition: string; rulesVersion: string }
export interface HealthResponse { ok: boolean; name: string; edition: string; rulesVersion: string; occupied: number }

export const api = {
  health: () => request<HealthResponse>('/api/health'),
  listSaves: () => request<SaveListResponse>('/api/saves'),
  getSave: (slot: number) => request<SaveSnapshot>(`/api/saves/${slot}`),
  newGame: (slot: number, factionId: string, overwrite = false) =>
    request<SaveSnapshot>(`/api/saves/${slot}/new`, { method: 'POST', body: JSON.stringify({ factionId, overwrite }) }),
  act: (slot: number, version: number, action: CampaignAction | BattleAction) =>
    request<SaveSnapshot>(`/api/saves/${slot}/actions`, { method: 'POST', body: JSON.stringify({ version, action }) })
};
