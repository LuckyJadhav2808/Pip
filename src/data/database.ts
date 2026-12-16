import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from "@capacitor-community/sqlite";
import { CURRENT_SCHEMA_VERSION, MIGRATIONS } from "./sqliteSchema";
import type { EntityMap, EntityName, PlanDay } from "@/lib/types";

export type DataTables = { [K in EntityName]: EntityMap[K][] };

export type StoredVector = {
  id: string;
  modelVersion: string;
  textHash: string;
  vector: number[];
  updatedAt: string;
};

export type AutoSnapshot = {
  id: string;
  reason: string;
  createdAt: string;
  schemaVersion: number;
  payload: DatabaseSnapshot;
};

export type DatabaseSnapshot = DataTables & {
  schemaVersion: number;
  plan: Record<string, PlanDay>;
  settings: Record<string, unknown>;
  aiVectors?: Record<string, StoredVector>;
};

export const EMPTY_DATA: DataTables = {
  messages: [],
  boards: [],
  columns: [],
  cards: [],
  spaces: [],
  spaceItems: [],
  reminders: [],
  tags: [],
  focus: [],
};

export function createEmptySnapshot(): DatabaseSnapshot {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    messages: [],
    boards: [],
    columns: [],
    cards: [],
    spaces: [],
    spaceItems: [],
    reminders: [],
    tags: [],
    focus: [],
    plan: {},
    settings: {},
    aiVectors: {},
  };
}

/**
 * Migrates any past schema fixture (v1, v2, v3) to CURRENT_SCHEMA_VERSION.
 */
export function migrateSnapshot(raw: unknown): DatabaseSnapshot {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const version = typeof obj.schemaVersion === "number" ? obj.schemaVersion : 1;

  const base = createEmptySnapshot();
  const data: DatabaseSnapshot = {
    ...base,
    messages: Array.isArray(obj.messages) ? (obj.messages as EntityMap["messages"][]) : [],
    boards: Array.isArray(obj.boards) ? (obj.boards as EntityMap["boards"][]) : [],
    columns: Array.isArray(obj.columns) ? (obj.columns as EntityMap["columns"][]) : [],
    cards: Array.isArray(obj.cards) ? (obj.cards as EntityMap["cards"][]) : [],
    spaces: Array.isArray(obj.spaces) ? (obj.spaces as EntityMap["spaces"][]) : [],
    spaceItems: Array.isArray(obj.spaceItems) ? (obj.spaceItems as EntityMap["spaceItems"][]) : [],
    reminders: Array.isArray(obj.reminders) ? (obj.reminders as EntityMap["reminders"][]) : [],
    tags: Array.isArray(obj.tags) ? (obj.tags as EntityMap["tags"][]) : [],
    focus: Array.isArray(obj.focus) ? (obj.focus as EntityMap["focus"][]) : [],
    plan: obj.plan && typeof obj.plan === "object" ? (obj.plan as Record<string, PlanDay>) : {},
    settings: obj.settings && typeof obj.settings === "object" ? (obj.settings as Record<string, unknown>) : {},
    aiVectors: obj.aiVectors && typeof obj.aiVectors === "object" ? (obj.aiVectors as Record<string, StoredVector>) : {},
    schemaVersion: version,
  };

  if (version < 2) {
    data.aiVectors = data.aiVectors ?? {};
    data.messages = data.messages.map((m) => ({
      ...m,
      kind: m.kind ?? "text",
      tags: Array.isArray(m.tags) ? m.tags : [],
      checklist: Array.isArray(m.checklist) ? m.checklist : [],
      images: Array.isArray(m.images) ? m.images : [],
    }));
    data.schemaVersion = 2;
  }

  if (data.schemaVersion < 3) {
    data.spaces = data.spaces.map((s) => ({
      ...s,
      locked: Boolean(s.locked),
    }));
    data.schemaVersion = 3;
  }

  data.schemaVersion = CURRENT_SCHEMA_VERSION;
  return data;
}

/**
 * Purges soft-deleted items older than `days` (default 30 days).
 */
export function purgeExpiredTrash(snap: DatabaseSnapshot, days = 30, nowMs = Date.now()): DatabaseSnapshot {
  const cutoff = nowMs - days * 86400000;
  const keep = <T extends { deletedAt: string | null }>(items: T[]) =>
    items.filter((x) => !x.deletedAt || new Date(x.deletedAt).getTime() >= cutoff);

  return {
    ...snap,
    messages: keep(snap.messages),
    boards: keep(snap.boards),
    cards: keep(snap.cards),
    spaces: keep(snap.spaces),
  };
}

/* ----------------------------- IndexedDB / LocalStorage Web Driver ----------------------------- */

const IDB_NAME = "pip_local_v1";
const IDB_STORE = "profiles";
const SNAPSHOT_STORE = "auto_snapshots";

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb-unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) db.createObjectStore(SNAPSHOT_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb-open-failed"));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(`${IDB_NAME}:${storeName}:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}

async function idbSet<T>(storeName: string, key: string, value: T): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      localStorage.setItem(`${IDB_NAME}:${storeName}:${key}`, JSON.stringify(value));
    } catch {
      // ignore quota
    }
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      localStorage.removeItem(`${IDB_NAME}:${storeName}:${key}`);
    } catch {
      // ignore
    }
  }
}

/* ----------------------------- Native SQLite Driver ----------------------------- */

class NativeSqliteDriver {
  private sqlite = new SQLiteConnection(CapacitorSQLite);
  private db: SQLiteDBConnection | null = null;
  private dbName: string;

  constructor(profileId: string) {
    this.dbName = `pip_${profileId.replace(/[^a-zA-Z0-9_]/g, "_")}`;
  }

  async open(encryptionKey?: string): Promise<void> {
    const encrypted = Boolean(encryptionKey);
    const mode = encrypted ? "secret" : "no-encryption";
    if (encryptionKey) {
      await this.sqlite.setEncryptionSecret(encryptionKey);
    }
    this.db = await this.sqlite.createConnection(this.dbName, encrypted, mode, CURRENT_SCHEMA_VERSION, false);
    await this.db.open();
    await this.runMigrations();
  }

  private async runMigrations(): Promise<void> {
    if (!this.db) return;
    await this.db.execute(
      `CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
    );
    const res = await this.db.query(`SELECT value FROM schema_meta WHERE key = 'schema_version';`);
    const current = Number(res.values?.[0]?.value ?? 0);
    for (const m of MIGRATIONS) {
      if (m.version > current) {
        for (const stmt of m.sql) {
          await this.db.execute(stmt);
        }
        await this.db.run(
          `INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('schema_version', ?);`,
          [String(m.version)],
        );
      }
    }
  }

  async loadSnapshot(): Promise<DatabaseSnapshot | null> {
    if (!this.db) return null;
    const res = await this.db.query(`SELECT value FROM schema_meta WHERE key = 'snapshot_json';`);
    const raw = res.values?.[0]?.value;
    if (!raw || typeof raw !== "string") return null;
    return migrateSnapshot(JSON.parse(raw));
  }

  async saveSnapshot(snap: DatabaseSnapshot): Promise<void> {
    if (!this.db) return;
    await this.db.run(
      `INSERT OR REPLACE INTO schema_meta (key, value) VALUES ('snapshot_json', ?);`,
      [JSON.stringify(snap)],
    );
  }

  async close(): Promise<void> {
    if (this.db) {
      await this.sqlite.closeConnection(this.dbName, false).catch(() => {});
      this.db = null;
    }
  }

  async destroy(): Promise<void> {
    await this.close();
    await CapacitorSQLite.deleteDatabase({ database: this.dbName }).catch(() => {});
  }
}

/* ----------------------------- Unified LocalDatabase ----------------------------- */

export class LocalDatabase {
  readonly profileId: string;
  private native: NativeSqliteDriver | null = null;
  private cache: DatabaseSnapshot = createEmptySnapshot();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(profileId: string) {
    this.profileId = profileId;
  }

  async open(encryptionKey?: string): Promise<DatabaseSnapshot> {
    if (Capacitor.isNativePlatform()) {
      try {
        this.native = new NativeSqliteDriver(this.profileId);
        await this.native.open(encryptionKey);
        const loaded = await this.native.loadSnapshot();
        this.cache = purgeExpiredTrash(loaded ? migrateSnapshot(loaded) : createEmptySnapshot());
        return this.cache;
      } catch {
        this.native = null;
      }
    }

    const stored = await idbGet<unknown>(IDB_STORE, this.profileId);
    const migrated = stored ? migrateSnapshot(stored) : createEmptySnapshot();
    if (stored && typeof (stored as { schemaVersion?: number }).schemaVersion === "number") {
      const prevVer = (stored as { schemaVersion: number }).schemaVersion;
      if (prevVer < CURRENT_SCHEMA_VERSION) {
        await this.saveAutoSnapshot(`pre-migration-v${prevVer}`, migrated);
      }
    }
    this.cache = purgeExpiredTrash(migrated);
    await this.flush();
    return this.cache;
  }

  getSnapshot(): DatabaseSnapshot {
    return this.cache;
  }

  async replaceAll(next: DatabaseSnapshot): Promise<void> {
    this.cache = purgeExpiredTrash(migrateSnapshot(next));
    await this.flush();
  }

  scheduleWrite(updater: (prev: DatabaseSnapshot) => DatabaseSnapshot): void {
    this.cache = updater(this.cache);
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      void this.flush();
    }, 10);
  }

  async flush(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.native) {
      await this.native.saveSnapshot(this.cache);
    } else {
      await idbSet(IDB_STORE, this.profileId, this.cache);
    }
  }

  async saveAutoSnapshot(reason: string, payload: DatabaseSnapshot = this.cache): Promise<AutoSnapshot> {
    const existing = (await idbGet<AutoSnapshot[]>(SNAPSHOT_STORE, this.profileId)) ?? [];
    const snap: AutoSnapshot = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      reason,
      createdAt: new Date().toISOString(),
      schemaVersion: CURRENT_SCHEMA_VERSION,
      payload,
    };
    const next = [snap, ...existing].slice(0, 5);
    await idbSet(SNAPSHOT_STORE, this.profileId, next);
    return snap;
  }

  async listAutoSnapshots(): Promise<AutoSnapshot[]> {
    return (await idbGet<AutoSnapshot[]>(SNAPSHOT_STORE, this.profileId)) ?? [];
  }

  async eraseProfileData(): Promise<void> {
    this.cache = createEmptySnapshot();
    if (this.native) {
      await this.native.destroy();
      this.native = null;
    }
    await idbDelete(IDB_STORE, this.profileId);
    await idbDelete(SNAPSHOT_STORE, this.profileId);
  }

  async close(): Promise<void> {
    await this.flush();
    if (this.native) {
      await this.native.close();
      this.native = null;
    }
  }
}

let activeDb: LocalDatabase | null = null;

export async function openProfileDatabase(profileId: string, encryptionKey?: string): Promise<LocalDatabase> {
  if (activeDb && activeDb.profileId === profileId) {
    return activeDb;
  }
  if (activeDb) {
    await activeDb.close();
  }
  const db = new LocalDatabase(profileId);
  await db.open(encryptionKey);
  activeDb = db;
  return db;
}

export function getActiveDatabase(): LocalDatabase | null {
  return activeDb;
}

export function resetActiveDatabaseRef(): void {
  activeDb = null;
}
