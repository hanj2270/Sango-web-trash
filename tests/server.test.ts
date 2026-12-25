import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { SaveStore } from '../src/server/store';

interface Running { server: Server; base: string; store: SaveStore; dir: string }
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => { while (cleanups.length) await cleanups.pop()!(); });

async function boot(dir?: string, seed = 20261224): Promise<Running> {
  const dataDir = dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fenyan-api-test-'));
  const store = new SaveStore(dataDir);
  const app = createApp(store, { seed: () => seed, now: () => new Date('2026-12-24T12:00:00.000Z') });
  const server = await new Promise<Server>((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const port = (server.address() as AddressInfo).port;
  const running = { server, base: `http://127.0.0.1:${port}`, store, dir: dataDir };
  cleanups.push(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
    if (!dir) { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ } }
  });
  return running;
}

async function call(base: string, method: string, url: string, body?: unknown) {
  const res = await fetch(base + url, {
    method, headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json: any = null; try { json = JSON.parse(text); } catch { /* plain text */ }
  return { status: res.status, json, text, contentType: res.headers.get('content-type') };
}

describe('SaveStore + REST API', () => {
  it('serves health and starts with exactly three empty public slots', async () => {
    const { base } = await boot();
    const h = await call(base, 'GET', '/api/health');
    expect(h.status).toBe(200); expect(h.json).toMatchObject({ ok: true, rulesVersion: '1.0.0', schemaVersion: 1, slots: [1, 2, 3], occupied: 0 });
    const list = await call(base, 'GET', '/api/saves');
    expect(list.json.slots.map((s: any) => [s.slot, s.occupied])).toEqual([[1, false], [2, false], [3, false]]);
    const empty = await call(base, 'GET', '/api/saves/1');
    expect(empty.status).toBe(404); expect(empty.json.error).toBe('EMPTY_SLOT');
    expect((await call(base, 'GET', '/api/saves/4')).status).toBe(404);
    expect((await call(base, 'GET', '/api/saves/abc')).status).toBe(404);
    expect((await call(base, 'GET', '/api/nope')).json.error).toBe('NOT_FOUND');
  });

  it('creates three independent public saves visible to any client, with an overwrite guard', async () => {
    const { base } = await boot();
    const a = await call(base, 'POST', '/api/saves/1/new', { factionId: 'cao' });
    const b = await call(base, 'POST', '/api/saves/2/new', { factionId: 'liu' });
    const c = await call(base, 'POST', '/api/saves/3/new', { factionId: 'sun' });
    expect([a.status, b.status, c.status]).toEqual([201, 201, 201]);
    expect([a.json.version, b.json.version, c.json.version]).toEqual([1, 1, 1]);
    expect(a.json.meta.playerFactionName).toBe('曹操'); expect(b.json.meta.playerFactionName).toBe('刘备'); expect(c.json.meta.playerFactionName).toBe('孙策');
    expect(a.json.state.playerFactionId).toBe('cao'); expect(b.json.state.playerFactionId).toBe('liu');
    expect(a.json.state.seed).toBe(20261224);
    const list = await call(base, 'GET', '/api/saves');
    expect(list.json.slots.map((s: any) => [s.occupied, s.rulerName, s.cities, s.officers])).toEqual([[true, '曹操', 3, 8], [true, '刘备', 3, 8], [true, '孙策', 3, 8]]);
    // Any other HTTP client sees the same data.
    const again = await call(base, 'GET', '/api/saves/2');
    expect(again.status).toBe(200); expect(again.json.state.factions.liu.gold).toBe(800);
    // Creating over an occupied slot requires explicit overwrite.
    const guarded = await call(base, 'POST', '/api/saves/2/new', { factionId: 'dong' });
    expect(guarded.status).toBe(409); expect(guarded.json.error).toBe('SLOT_OCCUPIED');
    expect((await call(base, 'GET', '/api/saves/2')).json.state.playerFactionId).toBe('liu');
    const overwritten = await call(base, 'POST', '/api/saves/2/new', { factionId: 'dong', overwrite: true });
    expect(overwritten.status).toBe(201); expect(overwritten.json.version).toBe(2); expect(overwritten.json.state.playerFactionId).toBe('dong');
    // A stale page from the replaced campaign (old version 1) must not be able to act on the new campaign.
    const staleAfterOverwrite = await call(base, 'POST', '/api/saves/2/actions', { version: 1, action: { type: 'END_TURN' } });
    expect(staleAfterOverwrite.status).toBe(409); expect(staleAfterOverwrite.json.error).toBe('VERSION_CONFLICT');
    expect(staleAfterOverwrite.json.current.version).toBe(2);
    expect((await call(base, 'GET', '/api/saves/1')).json.state.playerFactionId).toBe('cao');
    expect((await call(base, 'POST', '/api/saves/1/new', { factionId: 'not-a-faction' })).status).toBe(400);
  });

  it('validates and persists a real command; stale writes receive 409 with the newer snapshot and do not overwrite', async () => {
    const { base } = await boot();
    const created = await call(base, 'POST', '/api/saves/1/new', { factionId: 'cao' });
    const v1 = created.json.version;
    const good = await call(base, 'POST', '/api/saves/1/actions', { version: v1, action: { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' } });
    expect(good.status).toBe(200); expect(good.json.version).toBe(2);
    expect(good.json.state.cities.xuchang.agri).toBe(71); expect(good.json.state.factions.cao.gold).toBe(720); expect(good.json.state.factions.cao.edicts).toBe(3);
    expect(good.json.state.updatedAt).toBe('2026-12-24T12:00:00.000Z');
    const stale = await call(base, 'POST', '/api/saves/1/actions', { version: v1, action: { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' } });
    expect(stale.status).toBe(409); expect(stale.json.error).toBe('VERSION_CONFLICT');
    expect(stale.json.current.version).toBe(2); expect(stale.json.current.state.cities.xuchang.agri).toBe(71);
    expect(stale.json.message).toContain('未保存');
    const rejected = await call(base, 'POST', '/api/saves/1/actions', { version: 2, action: { type: 'DEVELOP', cityId: 'xiapi', stat: 'agri', officerId: 'cao_cao' } });
    expect(rejected.status).toBe(422); expect(rejected.json.error).toBe('RULE_REJECTED');
    expect((await call(base, 'GET', '/api/saves/1')).json.version).toBe(2);
    expect((await call(base, 'POST', '/api/saves/1/actions', { version: 2, action: { type: 'UNKNOWN' } })).status).toBe(400);
    expect((await call(base, 'POST', '/api/saves/1/actions', { version: '2', action: { type: 'END_TURN' } })).status).toBe(400);
    expect((await call(base, 'POST', '/api/saves/1/actions', { version: 2, action: { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' }, extra: true })).status).toBe(200);
    expect((await call(base, 'POST', '/api/saves/9/actions', { version: 1, action: { type: 'END_TURN' } })).status).toBe(404);
  });

  it('serializes concurrent writers: exactly one same-version action wins and the other is rejected', async () => {
    const { base } = await boot();
    await call(base, 'POST', '/api/saves/3/new', { factionId: 'cao' });
    const a = { version: 1, action: { type: 'DEVELOP', cityId: 'chenliu', stat: 'commerce', officerId: 'guo_jia' } };
    const b = { version: 1, action: { type: 'DEVELOP', cityId: 'puyang', stat: 'defense', officerId: 'xiahou_yuan' } };
    const results = await Promise.all([call(base, 'POST', '/api/saves/3/actions', a), call(base, 'POST', '/api/saves/3/actions', b)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)!;
    const loser = results.find((r) => r.status === 409)!;
    expect(winner.json.version).toBe(2); expect(loser.json.current.version).toBe(2);
    const final = await call(base, 'GET', '/api/saves/3');
    expect(final.json.state.factions.cao.edicts).toBe(3);
    expect([710, 700]).toContain(final.json.state.factions.cao.gold);
    expect(final.json.state.factions.cao.gold).toBe(winner.json.state.factions.cao.gold);
    // Slot isolation: slots 1 and 2 remain empty.
    const list = await call(base, 'GET', '/api/saves');
    expect(list.json.slots.map((s: any) => s.occupied)).toEqual([false, false, true]);
  });

  it('survives server restart with all three slots, versions, in-progress state, and invalid JSON rejected cleanly', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenyan-restart-test-'));
    let r = await boot(dir);
    cleanups.length = 0; // manage this server's lifetime manually
    let close = async () => { await new Promise<void>((resolve) => r.server.close(() => resolve())); r.store.close(); };
    try {
      await call(r.base, 'POST', '/api/saves/1/new', { factionId: 'cao' });
      await call(r.base, 'POST', '/api/saves/2/new', { factionId: 'yuan' });
      await call(r.base, 'POST', '/api/saves/3/new', { factionId: 'yi' });
      const act = await call(r.base, 'POST', '/api/saves/1/actions', { version: 1, action: { type: 'DEVELOP', cityId: 'xuchang', stat: 'agri', officerId: 'cao_cao' } });
      expect(act.status).toBe(200);
      // Raw malformed body must not mutate anything.
      const bad = await fetch(r.base + '/api/saves/1/actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"version":2,' });
      expect(bad.status).toBe(400); expect((await bad.json()).error).toBe('BAD_JSON');
      await close();
      // Re-open the exact same data directory with a new process-like objects.
      r = await boot(dir);
      const list = await call(r.base, 'GET', '/api/saves');
      expect(list.json.slots.map((s: any) => [s.occupied, s.version, s.rulerName])).toEqual([[true, 2, '曹操'], [true, 1, '袁绍'], [true, 1, '刘璋']]);
      const restored = await call(r.base, 'GET', '/api/saves/1');
      expect(restored.json.state.cities.xuchang.agri).toBe(71);
      expect(restored.json.state.factions.cao.gold).toBe(720);
      // A continued write after restart works and increments version.
      const more = await call(r.base, 'POST', '/api/saves/1/actions', { version: 2, action: { type: 'END_TURN' } });
      expect(more.status).toBe(200); expect(more.json.version).toBe(3);
      expect(more.json.state.logs.length).toBeGreaterThan(1);
    } finally {
      await new Promise<void>((resolve) => r.server.close(() => resolve()));
      r.store.close();
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });
});
