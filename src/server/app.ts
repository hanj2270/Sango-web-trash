import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { ApiError, CampaignAction, CampaignState, SaveSnapshot, SaveSummary } from '../game/types';
import { BattleRuleError } from '../game/battle';
import { applyCampaignAction, applyPlayerBattleAction, CampaignRuleError, createCampaign, RULES_VERSION } from '../game/strategy';
import { FACTIONS_BY_ID } from '../game/world';
import { EDITION, isSlotId, SaveStore, SlotOccupiedError, type SaveRecord, type SlotId } from './store';

const BATTLE_ACTIONS = new Set(['PLAY_CARD', 'PASS', 'RESPOND']);
const CAMPAIGN_ACTIONS = new Set(['DEVELOP', 'RECRUIT', 'INTEGRATE', 'RECRUIT_PRISONER', 'ATTACK', 'END_TURN']);

function snapshot(record: SaveRecord): SaveSnapshot {
  const faction = FACTIONS_BY_ID[record.state.playerFactionId];
  return {
    slot: record.slot, version: record.version, state: record.state,
    meta: { edition: EDITION, playerFactionName: faction?.name ?? record.state.playerFactionId, rulesVersion: RULES_VERSION }
  };
}

function apiError(res: Response, status: number, error: string, message: string, current?: SaveSnapshot): void {
  const body: ApiError = { error, message };
  if (current) body.current = current;
  res.status(status).json(body);
}

export interface AppOptions {
  clientDir?: string;
  now?: () => Date;
  seed?: () => number;
}

export function createApp(store: SaveStore, options: AppOptions = {}) {
  const app = express();
  const now = options.now ?? (() => new Date());
  const seed = options.seed ?? (() => crypto.randomBytes(4).readUInt32BE(0));
  const clientDir = options.clientDir ?? path.resolve(process.cwd(), 'dist', 'client');
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '256kb', strict: true }));

  const slotParam = (req: Request, res: Response): SlotId | null => {
    const n = Number(req.params.slot);
    if (!isSlotId(n)) {
      apiError(res, 404, 'BAD_SLOT', '存档位只有 1、2、3 号。');
      return null;
    }
    return n;
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true, name: '烽烟九州', edition: EDITION, rulesVersion: RULES_VERSION, schemaVersion: 1,
      slots: [1, 2, 3], occupied: store.list().filter((s) => s.occupied).length,
      serverTime: now().toISOString()
    });
  });

  app.get('/api/saves', (_req, res) => {
    res.json({ slots: store.list() as SaveSummary[], edition: EDITION, rulesVersion: RULES_VERSION });
  });

  app.get('/api/saves/:slot', (req, res) => {
    const slot = slotParam(req, res); if (slot === null) return;
    const rec = store.get(slot);
    if (!rec) return apiError(res, 404, 'EMPTY_SLOT', '这个存档位尚为空，请先选择势力立国。');
    res.json(snapshot(rec));
  });

  app.post('/api/saves/:slot/new', (req, res) => {
    const slot = slotParam(req, res); if (slot === null) return;
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || typeof body.factionId !== 'string' || !FACTIONS_BY_ID[body.factionId]) {
      return apiError(res, 400, 'BAD_FACTION', '请选择有效的势力。');
    }
    const overwrite = body.overwrite === true;
    if (store.get(slot) && !overwrite) {
      return apiError(res, 409, 'SLOT_OCCUPIED', '该存档位已有进度；如确定覆盖，请明确确认。');
    }
    const iso = now().toISOString();
    let state: CampaignState;
    try {
      state = createCampaign(seed(), body.factionId, iso);
    } catch (e) {
      return apiError(res, 400, 'NEW_GAME_FAILED', e instanceof Error ? e.message : '创建失败');
    }
    try {
      const rec = store.create(slot, state, overwrite, iso);
      res.status(201).json(snapshot(rec));
    } catch (e) {
      if (e instanceof SlotOccupiedError) return apiError(res, 409, 'SLOT_OCCUPIED', '该存档位刚被占用，请刷新。');
      throw e;
    }
  });

  app.post('/api/saves/:slot/actions', (req, res) => {
    const slot = slotParam(req, res); if (slot === null) return;
    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || !body.action || typeof body.action !== 'object' || Array.isArray(body.action)) {
      return apiError(res, 400, 'BAD_REQUEST', '请求缺少 action。');
    }
    if (typeof body.version !== 'number' || !Number.isInteger(body.version) || body.version < 1) {
      return apiError(res, 400, 'BAD_VERSION', '缺少有效的存档版本号。');
    }
    const expectedVersion = body.version;
    const action = body.action as { type?: unknown; [key: string]: unknown };
    if (typeof action.type !== 'string') return apiError(res, 400, 'BAD_ACTION', '动作缺少 type。');
    const rec = store.get(slot);
    if (!rec) return apiError(res, 404, 'EMPTY_SLOT', '该存档位为空。');
    if (rec.state.rulesVersion !== RULES_VERSION || rec.state.schemaVersion !== 1) {
      return apiError(res, 409, 'RULES_MISMATCH', '此存档由不兼容的规则版本创建，无法在本服务器继续。', snapshot(rec));
    }
    if (rec.version !== expectedVersion) {
      return apiError(res, 409, 'VERSION_CONFLICT', '此存档已被另一个页面或玩家更新。你的本次操作未保存，已载入最新进度；请检查局面后重试。', snapshot(rec));
    }
    const working = structuredClone(rec.state);
    const iso = now().toISOString();
    try {
      if (working.siege) {
        if (action.type === 'RESPOND') {
          if (!(action.cardIid === null || typeof action.cardIid === 'string')) return apiError(res, 400, 'BAD_ACTION', '响应动作需要 cardIid 字符串或 null。');
          applyPlayerBattleAction(working, { type: 'RESPOND', cardIid: action.cardIid as string | null }, iso);
        } else if (action.type === 'PASS') {
          applyPlayerBattleAction(working, { type: 'PASS' }, iso);
        } else if (action.type === 'PLAY_CARD') {
          if (typeof action.cardIid !== 'string') return apiError(res, 400, 'BAD_ACTION', '出牌需要 cardIid。');
          applyPlayerBattleAction(working, { type: 'PLAY_CARD', cardIid: action.cardIid, target: action.target as never }, iso);
        } else {
          return apiError(res, 422, 'BATTLE_IN_PROGRESS', '当前战斗尚未结束，请先完成卡牌对局。');
        }
      } else {
        if (!CAMPAIGN_ACTIONS.has(action.type)) return apiError(res, 400, 'UNKNOWN_ACTION', '没有这种战略指令。');
        applyCampaignAction(working, action as unknown as CampaignAction, iso);
      }
    } catch (e) {
      if (e instanceof CampaignRuleError || e instanceof BattleRuleError) return apiError(res, 422, 'RULE_REJECTED', e.message);
      if (e instanceof TypeError || e instanceof RangeError || e instanceof SyntaxError) return apiError(res, 400, 'INVALID_ACTION', '指令格式或参数不合法。');
      console.error('[action-error]', e);
      return apiError(res, 500, 'INTERNAL', '服务器处理指令时发生内部错误，进度未写入。');
    }
    working.updatedAt = iso;
    const saved = store.compareAndSwap(slot, expectedVersion, working, iso);
    if (!saved) {
      const latest = store.get(slot);
      return apiError(res, 409, 'VERSION_CONFLICT', '存档在本次操作期间被其他页面更新，本次操作未保存。', latest ? snapshot(latest) : undefined);
    }
    res.json(snapshot(saved));
  });

  app.use('/api', (_req, res) => apiError(res, 404, 'NOT_FOUND', 'API 路径不存在。'));

  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: 'index.html', maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.includes('.')) return next();
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => res.status(503).type('text/plain').send('烽烟九州尚未构建前端，请先运行 npm run build。'));
  }
  app.use((_req, res) => res.status(404).type('text/plain').send('未找到该资源。'));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      return apiError(res, 400, 'BAD_JSON', '请求体不是有效的 JSON。');
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      return apiError(res, 413, 'TOO_LARGE', '请求体过大。');
    }
    console.error('[unhandled]', err);
    if (!res.headersSent) apiError(res, 500, 'INTERNAL', '服务器内部错误。');
  });
  return app;
}
