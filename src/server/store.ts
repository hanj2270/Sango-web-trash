import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { CampaignState, SaveSummary } from '../game/types';
import { FACTIONS_BY_ID, OFFICER_DEFS } from '../game/world';
import { ownedCities, troopsTotal } from '../game/strategy';

export const SLOT_IDS = [1, 2, 3] as const;
export type SlotId = (typeof SLOT_IDS)[number];
export const EDITION = '烽烟九州 · 初平元年';

export interface SaveRecord {
  slot: SlotId;
  version: number;
  updatedAt: string;
  state: CampaignState;
}

export class SlotOccupiedError extends Error {
  constructor() { super('SLOT_OCCUPIED'); this.name = 'SlotOccupiedError'; }
}

export function isSlotId(value: unknown): value is SlotId {
  return typeof value === 'number' && Number.isInteger(value) && (SLOT_IDS as readonly number[]).includes(value);
}

export class SaveStore {
  readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor(dataDir: string) {
    const dir = path.resolve(dataDir);
    fs.mkdirSync(dir, { recursive: true });
    this.dbPath = path.join(dir, 'fenyan.sqlite');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS saves (
        slot INTEGER PRIMARY KEY CHECK(slot IN (1,2,3)),
        version INTEGER NOT NULL CHECK(version >= 1),
        updated_at TEXT NOT NULL,
        state_json TEXT NOT NULL
      );
    `);
  }

  close(): void {
    try { this.db.close(); } catch { /* already closed */ }
  }

  private row(slot: SlotId): { slot: number; version: number; updated_at: string; state_json: string } | undefined {
    return this.db.prepare('SELECT slot, version, updated_at, state_json FROM saves WHERE slot = ?').get(slot) as
      | { slot: number; version: number; updated_at: string; state_json: string }
      | undefined;
  }

  get(slot: SlotId): SaveRecord | null {
    const r = this.row(slot);
    if (!r) return null;
    return { slot, version: Number(r.version), updatedAt: r.updated_at, state: JSON.parse(r.state_json) as CampaignState };
  }

  list(): SaveSummary[] {
    return SLOT_IDS.map((slot) => {
      const r = this.row(slot);
      if (!r) return { slot, occupied: false, version: 0 };
      try {
        const state = JSON.parse(r.state_json) as CampaignState;
        const faction = FACTIONS_BY_ID[state.playerFactionId];
        const cities = ownedCities(state, state.playerFactionId);
        const army = cities.reduce((n, c) => n + troopsTotal(c.troops), 0) + troopsTotal(state.factions[state.playerFactionId].reserve);
        const officers = Object.values(state.officers).filter((o) => o.status === 'active' && o.factionId === state.playerFactionId).length;
        return {
          slot, occupied: true, version: Number(r.version), updatedAt: r.updated_at, createdAt: state.createdAt,
          playerFactionId: state.playerFactionId, rulerName: faction.name, year: state.year, month: state.month,
          cities: cities.length, officers, troopTotal: army, outcome: state.outcome
        };
      } catch {
        return { slot, occupied: true, version: Number(r.version), updatedAt: r.updated_at };
      }
    });
  }

  create(slot: SlotId, state: CampaignState, overwrite: boolean, now: string): SaveRecord {
    if (!overwrite && this.row(slot)) throw new SlotOccupiedError();
    this.db.prepare(`
      INSERT INTO saves(slot, version, updated_at, state_json) VALUES (?, 1, ?, ?)
      ON CONFLICT(slot) DO UPDATE SET version = saves.version + 1, updated_at = excluded.updated_at, state_json = excluded.state_json
    `).run(slot, now, JSON.stringify(state));
    const saved = this.row(slot)!;
    return { slot, version: Number(saved.version), updatedAt: now, state };
  }

  /**
   * Atomic compare-and-swap. Returns null when another writer already advanced the version.
   * No partial state is written on conflict.
   */
  compareAndSwap(slot: SlotId, expectedVersion: number, nextState: CampaignState, now: string): SaveRecord | null {
    const result = this.db.prepare(`
      UPDATE saves SET version = version + 1, updated_at = ?, state_json = ?
      WHERE slot = ? AND version = ?
    `).run(now, JSON.stringify(nextState), slot, expectedVersion);
    if (Number(result.changes) !== 1) return null;
    const r = this.row(slot);
    if (!r) return null;
    return { slot, version: Number(r.version), updatedAt: r.updated_at, state: nextState };
  }
}
