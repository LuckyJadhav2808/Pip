import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from "@capacitor-community/sqlite";
import { toast } from "sonner";
import { CURRENT_SCHEMA_VERSION, MIGRATIONS } from "./sqliteSchema";
import { createThumbnailDataUrl, isMediaRef, loadMediaUrl, saveMediaDataUrl } from "./media";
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

const TABLE_KEYS: (keyof DatabaseSnapshot)[] = [
  "messages",
  "boards",
  "columns",
  "cards",
  "spaces",
  "spaceItems",
  "reminders",
  "tags",
  "focus",
  "plan",
  "settings",
  "aiVectors",
];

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
 * Migrates any past schema fixture (v1, v2, v3, v4) to CURRENT_SCHEMA_VERSION.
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
      kind: (m.kind as string) === "checklist" ? "checklist" : "text",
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

  if (data.schemaVersion < 4) {
    data.messages = data.messages.map((m) => ({
      ...m,
      kind: (m.kind as string) === "checklist" ? "checklist" : "text",
      files: Array.isArray(m.files) ? m.files : [],
    }));
    data.cards = data.cards.map((c) => ({
      ...c,
      files: Array.isArray(c.files) ? c.files : [],
    }));
    data.schemaVersion = 4;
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

const IDB_NAME = "pip_local_v2";
const IDB_LEGACY_NAME = "pip_local_v1";
const IDB_STORE = "tables";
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

async function readLegacyV1(profileId: string): Promise<unknown | null> {
  try {
    if (typeof indexedDB === "undefined") return null;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(IDB_LEGACY_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("profiles")) req.result.createObjectStore("profiles");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return await new Promise((resolve) => {
      if (!db.objectStoreNames.contains("profiles")) {
        resolve(null);
        return;
      }
      const tx = db.transaction("profiles", "readonly");
      const req = tx.objectStore("profiles").get(profileId);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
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

async function idbPutBatch(entries: [string, unknown][]): Promise<void> {
  if (entries.length === 0) return;
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      for (const [k, v] of entries) store.put(v, k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("idb-tx-failed"));
      tx.onabort = () => reject(tx.error ?? new Error("idb-tx-aborted"));
    });
  } catch (err) {
    try {
      for (const [k, v] of entries) {
        localStorage.setItem(`${IDB_NAME}:${IDB_STORE}:${k}`, JSON.stringify(v));
      }
    } catch {
      throw err;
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

  async rekey(newKey: string): Promise<void> {
    if (!this.db) return;
    await this.sqlite.changeEncryptionSecret(newKey, undefined as unknown as string);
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

  async loadNormalized(): Promise<DatabaseSnapshot | null> {
    if (!this.db) return null;
    const msgRes = await this.db.query(`SELECT * FROM messages;`);
    if (!msgRes.values?.length) {
      const legacy = await this.db.query(`SELECT value FROM schema_meta WHERE key = 'snapshot_json';`);
      const raw = legacy.values?.[0]?.value;
      if (typeof raw === "string") {
        const snap = migrateSnapshot(JSON.parse(raw));
        await this.saveTables(snap, new Set(TABLE_KEYS));
        return snap;
      }
    }

    const snap = createEmptySnapshot();
    snap.messages = (msgRes.values ?? []).map((r) => ({
      id: String(r.id),
      kind: (r.kind === "checklist" ? "checklist" : "text") as "text" | "checklist",
      body: String(r.body ?? ""),
      color: (r.color ?? "none") as EntityMap["messages"]["color"],
      pinned: Boolean(r.pinned),
      tags: JSON.parse(String(r.tags ?? "[]")),
      checklist: JSON.parse(String(r.checklist ?? "[]")),
      images: JSON.parse(String(r.images ?? "[]")),
      files: JSON.parse(String(r.files ?? "[]")),
      cardId: (r.card_id as string) ?? null,
      replyTo: (r.reply_to as string) ?? null,
      archived: Boolean(r.archived),
      deletedAt: (r.deleted_at as string) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const bRes = await this.db.query(`SELECT * FROM boards;`);
    snap.boards = (bRes.values ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      color: (r.color ?? "butter") as EntityMap["boards"]["color"],
      template: String(r.template ?? "todo"),
      position: Number(r.position ?? 0),
      archived: Boolean(r.archived),
      deletedAt: (r.deleted_at as string) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const colRes = await this.db.query(`SELECT * FROM columns;`);
    snap.columns = (colRes.values ?? []).map((r) => ({
      id: String(r.id),
      boardId: String(r.board_id),
      name: String(r.name),
      color: (r.color ?? "sky") as EntityMap["columns"]["color"],
      position: Number(r.position ?? 0),
      wipLimit: r.wip_limit == null ? null : Number(r.wip_limit),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const cardRes = await this.db.query(`SELECT * FROM cards;`);
    snap.cards = (cardRes.values ?? []).map((r) => ({
      id: String(r.id),
      boardId: (r.board_id as string) ?? null,
      columnId: (r.column_id as string) ?? null,
      title: String(r.title ?? ""),
      body: String(r.body ?? ""),
      color: (r.color ?? "none") as EntityMap["cards"]["color"],
      tags: JSON.parse(String(r.tags ?? "[]")),
      checklist: JSON.parse(String(r.checklist ?? "[]")),
      images: JSON.parse(String(r.images ?? "[]")),
      files: JSON.parse(String(r.files ?? "[]")),
      dueAt: (r.due_at as string) ?? null,
      doneAt: (r.done_at as string) ?? null,
      position: Number(r.position ?? 0),
      messageId: (r.message_id as string) ?? null,
      archived: Boolean(r.archived),
      deletedAt: (r.deleted_at as string) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const spRes = await this.db.query(`SELECT * FROM spaces;`);
    snap.spaces = (spRes.values ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      template: (r.template ?? "desk") as EntityMap["spaces"]["template"],
      position: Number(r.position ?? 0),
      locked: Boolean(r.locked),
      deletedAt: (r.deleted_at as string) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const siRes = await this.db.query(`SELECT * FROM space_items;`);
    snap.spaceItems = (siRes.values ?? []).map((r) => ({
      id: String(r.id),
      spaceId: String(r.space_id),
      kind: (r.kind ?? "note") as EntityMap["spaceItems"]["kind"],
      text: String(r.text ?? ""),
      color: (r.color ?? "butter") as EntityMap["spaceItems"]["color"],
      x: Number(r.x ?? 20),
      y: Number(r.y ?? 20),
      rot: Number(r.rot ?? 0),
      scale: Number(r.scale ?? 1),
      z: Number(r.z ?? 1),
      cardId: (r.card_id as string) ?? null,
      linksTo: JSON.parse(String(r.links_to ?? "[]")),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const remRes = await this.db.query(`SELECT * FROM reminders;`);
    snap.reminders = (remRes.values ?? []).map((r) => ({
      id: String(r.id),
      title: String(r.title),
      remindAt: String(r.remind_at),
      repeat: (r.repeat ?? "none") as EntityMap["reminders"]["repeat"],
      done: Boolean(r.done),
      refType: (r.ref_type as "message" | "card" | null) ?? null,
      refId: (r.ref_id as string) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const tagRes = await this.db.query(`SELECT * FROM tags;`);
    snap.tags = (tagRes.values ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
      color: (r.color ?? "butter") as EntityMap["tags"]["color"],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const focRes = await this.db.query(`SELECT * FROM focus_sessions;`);
    snap.focus = (focRes.values ?? []).map((r) => ({
      id: String(r.id),
      minutes: Number(r.minutes),
      taskTitle: String(r.task_title ?? ""),
      completed: Boolean(r.completed),
      startedAt: String(r.started_at),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    const planRes = await this.db.query(`SELECT * FROM plan_days;`);
    for (const r of planRes.values ?? []) {
      const day = String(r.day);
      snap.plan[day] = {
        day,
        priorities: JSON.parse(String(r.priorities ?? "[]")),
        mood: (r.mood as string) ?? null,
        gratitude: String(r.gratitude ?? ""),
        wrapped: Boolean(r.wrapped),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    }

    const setRes = await this.db.query(`SELECT * FROM settings;`);
    for (const r of setRes.values ?? []) {
      snap.settings[String(r.key)] = JSON.parse(String(r.value));
    }

    const vecRes = await this.db.query(`SELECT * FROM ai_vectors;`);
    snap.aiVectors = {};
    for (const r of vecRes.values ?? []) {
      const id = String(r.id);
      snap.aiVectors[id] = {
        id,
        modelVersion: String(r.model_version),
        textHash: String(r.text_hash),
        vector: JSON.parse(String(r.vector)),
        updatedAt: String(r.updated_at),
      };
    }

    return snap;
  }

  async saveTables(snap: DatabaseSnapshot, dirty: Set<keyof DatabaseSnapshot>): Promise<void> {
    if (!this.db || dirty.size === 0) return;
    await this.db.execute("BEGIN TRANSACTION;");
    try {
      if (dirty.has("messages")) {
        await this.db.execute("DELETE FROM messages;");
        for (const m of snap.messages) {
          await this.db.run(
            `INSERT INTO messages (id,kind,body,color,pinned,tags,checklist,images,files,card_id,reply_to,archived,deleted_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?);`,
            [m.id, m.kind, m.body, m.color, m.pinned ? 1 : 0, JSON.stringify(m.tags), JSON.stringify(m.checklist), JSON.stringify(m.images), JSON.stringify(m.files ?? []), m.cardId, m.replyTo, m.archived ? 1 : 0, m.deletedAt, m.createdAt, m.updatedAt],
          );
        }
      }
      if (dirty.has("boards")) {
        await this.db.execute("DELETE FROM boards;");
        for (const b of snap.boards) {
          await this.db.run(
            `INSERT INTO boards (id,name,color,template,position,archived,deleted_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?);`,
            [b.id, b.name, b.color, b.template, b.position, b.archived ? 1 : 0, b.deletedAt, b.createdAt, b.updatedAt],
          );
        }
      }
      if (dirty.has("columns")) {
        await this.db.execute("DELETE FROM columns;");
        for (const c of snap.columns) {
          await this.db.run(
            `INSERT INTO columns (id,board_id,name,color,position,wip_limit,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?);`,
            [c.id, c.boardId, c.name, c.color, c.position, c.wipLimit, c.createdAt, c.updatedAt],
          );
        }
      }
      if (dirty.has("cards")) {
        await this.db.execute("DELETE FROM cards;");
        for (const c of snap.cards) {
          await this.db.run(
            `INSERT INTO cards (id,board_id,column_id,title,body,color,tags,checklist,images,files,due_at,done_at,position,message_id,archived,deleted_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?);`,
            [c.id, c.boardId, c.columnId, c.title, c.body, c.color, JSON.stringify(c.tags), JSON.stringify(c.checklist), JSON.stringify(c.images), JSON.stringify(c.files ?? []), c.dueAt, c.doneAt, c.position, c.messageId, c.archived ? 1 : 0, c.deletedAt, c.createdAt, c.updatedAt],
          );
        }
      }
      if (dirty.has("spaces")) {
        await this.db.execute("DELETE FROM spaces;");
        for (const s of snap.spaces) {
          await this.db.run(
            `INSERT INTO spaces (id,name,template,position,locked,deleted_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?);`,
            [s.id, s.name, s.template, s.position, s.locked ? 1 : 0, s.deletedAt, s.createdAt, s.updatedAt],
          );
        }
      }
      if (dirty.has("spaceItems")) {
        await this.db.execute("DELETE FROM space_items;");
        for (const s of snap.spaceItems) {
          await this.db.run(
            `INSERT INTO space_items (id,space_id,kind,text,color,x,y,rot,scale,z,card_id,links_to,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?);`,
            [s.id, s.spaceId, s.kind, s.text, s.color, s.x, s.y, s.rot, s.scale, s.z, s.cardId, JSON.stringify(s.linksTo), s.createdAt, s.updatedAt],
          );
        }
      }
      if (dirty.has("reminders")) {
        await this.db.execute("DELETE FROM reminders;");
        for (const r of snap.reminders) {
          await this.db.run(
            `INSERT INTO reminders (id,title,remind_at,repeat,done,ref_type,ref_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?);`,
            [r.id, r.title, r.remindAt, r.repeat, r.done ? 1 : 0, r.refType, r.refId, r.createdAt, r.updatedAt],
          );
        }
      }
      if (dirty.has("tags")) {
        await this.db.execute("DELETE FROM tags;");
        for (const t of snap.tags) {
          await this.db.run(
            `INSERT INTO tags (id,name,color,created_at,updated_at) VALUES (?,?,?,?,?);`,
            [t.id, t.name, t.color, t.createdAt, t.updatedAt],
          );
        }
      }
      if (dirty.has("focus")) {
        await this.db.execute("DELETE FROM focus_sessions;");
        for (const f of snap.focus) {
          await this.db.run(
            `INSERT INTO focus_sessions (id,minutes,task_title,completed,started_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?);`,
            [f.id, f.minutes, f.taskTitle, f.completed ? 1 : 0, f.startedAt, f.createdAt, f.updatedAt],
          );
        }
      }
      if (dirty.has("plan")) {
        await this.db.execute("DELETE FROM plan_days;");
        for (const p of Object.values(snap.plan)) {
          await this.db.run(
            `INSERT INTO plan_days (day,priorities,mood,gratitude,wrapped,created_at,updated_at) VALUES (?,?,?,?,?,?,?);`,
            [p.day, JSON.stringify(p.priorities), p.mood, p.gratitude, p.wrapped ? 1 : 0, p.createdAt, p.updatedAt],
          );
        }
      }
      if (dirty.has("settings")) {
        await this.db.execute("DELETE FROM settings;");
        const now = new Date().toISOString();
        for (const [k, v] of Object.entries(snap.settings)) {
          await this.db.run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?);`, [k, JSON.stringify(v), now]);
        }
      }
      if (dirty.has("aiVectors")) {
        await this.db.execute("DELETE FROM ai_vectors;");
        for (const v of Object.values(snap.aiVectors ?? {})) {
          await this.db.run(
            `INSERT INTO ai_vectors (id,model_version,text_hash,vector,updated_at) VALUES (?,?,?,?,?);`,
            [v.id, v.modelVersion, v.textHash, JSON.stringify(v.vector), v.updatedAt],
          );
        }
      }
      await this.db.execute("COMMIT;");
    } catch (err) {
      await this.db.execute("ROLLBACK;").catch(() => {});
      throw err;
    }
  }

  async searchFts(query: string): Promise<{ messageIds: string[]; cardIds: string[] }> {
    if (!this.db) return { messageIds: [], cardIds: [] };
    const clean = query.trim().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).map((w) => `${w}*`).join(" ");
    if (!clean) return { messageIds: [], cardIds: [] };
    const mRes = await this.db.query(`SELECT id FROM messages_fts WHERE messages_fts MATCH ? LIMIT 50;`, [clean]);
    const cRes = await this.db.query(`SELECT id FROM cards_fts WHERE cards_fts MATCH ? LIMIT 50;`, [clean]);
    return {
      messageIds: (mRes.values ?? []).map((r) => String(r.id)),
      cardIds: (cRes.values ?? []).map((r) => String(r.id)),
    };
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
  private dirty = new Set<keyof DatabaseSnapshot>();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;

  constructor(profileId: string) {
    this.profileId = profileId;
  }

  async open(encryptionKey?: string): Promise<DatabaseSnapshot> {
    if (Capacitor.isNativePlatform()) {
      try {
        this.native = new NativeSqliteDriver(this.profileId);
        await this.native.open(encryptionKey);
        const loaded = await this.native.loadNormalized();
        this.cache = purgeExpiredTrash(loaded ? migrateSnapshot(loaded) : createEmptySnapshot());
        await this.migrateInlineMedia();
        return this.cache;
      } catch {
        this.native = null;
      }
    }

    const loaded = await this.loadWebTables();
    let snap: DatabaseSnapshot;
    if (loaded) {
      snap = migrateSnapshot(loaded);
      if (typeof (loaded as { schemaVersion?: number }).schemaVersion === "number") {
        const prevVer = (loaded as { schemaVersion: number }).schemaVersion;
        if (prevVer < CURRENT_SCHEMA_VERSION) {
          await this.saveAutoSnapshot(`pre-migration-v${prevVer}`, snap);
        }
      }
    } else {
      const legacy = await readLegacyV1(this.profileId);
      snap = legacy ? migrateSnapshot(legacy) : createEmptySnapshot();
    }

    this.cache = purgeExpiredTrash(snap);
    await this.migrateInlineMedia();
    this.markAllDirty();
    await this.flush();
    return this.cache;
  }

  private async loadWebTables(): Promise<Record<string, unknown> | null> {
    const meta = await idbGet<number>(IDB_STORE, `${this.profileId}:schemaVersion`);
    if (meta === null) return null;
    const out: Record<string, unknown> = { schemaVersion: meta };
    for (const k of TABLE_KEYS) {
      const v = await idbGet<unknown>(IDB_STORE, `${this.profileId}:${String(k)}`);
      if (v !== null) out[String(k)] = v;
    }
    return out;
  }

  /**
   * Idempotently migrates inline data:image/ URLs into the media blob/file store with thumbnails.
   */
  async migrateInlineMedia(): Promise<void> {
    const hasInline =
      this.cache.messages.some((m) => m.images.some((x) => !isMediaRef(x) && x.startsWith("data:"))) ||
      this.cache.cards.some((c) => c.images.some((x) => !isMediaRef(x) && x.startsWith("data:")));
    if (!hasInline) return;

    const rollback = structuredClone(this.cache);
    await this.saveAutoSnapshot("pre-media-migration", rollback);

    try {
      for (const m of this.cache.messages) {
        const nextImgs: string[] = [];
        for (const img of m.images) {
          if (!isMediaRef(img) && img.startsWith("data:")) {
            const thumb = await createThumbnailDataUrl(img, 320);
            const ref = await saveMediaDataUrl(this.profileId, img, thumb);
            const check = await loadMediaUrl(this.profileId, ref);
            if (!check) throw new Error("media-verify-failed");
            nextImgs.push(ref);
          } else {
            nextImgs.push(img);
          }
        }
        m.images = nextImgs;
      }
      for (const c of this.cache.cards) {
        const nextImgs: string[] = [];
        for (const img of c.images) {
          if (!isMediaRef(img) && img.startsWith("data:")) {
            const thumb = await createThumbnailDataUrl(img, 320);
            const ref = await saveMediaDataUrl(this.profileId, img, thumb);
            const check = await loadMediaUrl(this.profileId, ref);
            if (!check) throw new Error("media-verify-failed");
            nextImgs.push(ref);
          } else {
            nextImgs.push(img);
          }
        }
        c.images = nextImgs;
      }
      this.dirty.add("messages");
      this.dirty.add("cards");
    } catch {
      this.cache = rollback;
    }
  }

  private markAllDirty(): void {
    for (const k of TABLE_KEYS) this.dirty.add(k);
  }

  getSnapshot(): DatabaseSnapshot {
    return this.cache;
  }

  async replaceAll(next: DatabaseSnapshot): Promise<void> {
    this.cache = purgeExpiredTrash(migrateSnapshot(next));
    await this.migrateInlineMedia();
    this.markAllDirty();
    await this.flush();
  }

  scheduleWrite(
    updater: (prev: DatabaseSnapshot) => DatabaseSnapshot,
    changedKeys: (keyof DatabaseSnapshot)[] = TABLE_KEYS,
  ): void {
    this.cache = updater(this.cache);
    for (const k of changedKeys) this.dirty.add(k);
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
    if (this.flushing) {
      await this.flushing;
      if (this.dirty.size === 0) return;
    }
    if (this.dirty.size === 0) return;

    const batch = new Set(this.dirty);
    this.dirty.clear();

    const run = async () => {
      try {
        if (this.native) {
          await this.native.saveTables(this.cache, batch);
        } else {
          const entries: [string, unknown][] = [[`${this.profileId}:schemaVersion`, this.cache.schemaVersion]];
          for (const k of batch) {
            entries.push([`${this.profileId}:${String(k)}`, this.cache[k]]);
          }
          await idbPutBatch(entries);
        }
      } catch (err) {
        for (const k of batch) this.dirty.add(k);
        if (typeof window !== "undefined") {
          toast.error("Couldn't save locally. Check storage space.");
        }
        throw err;
      }
    };

    this.flushing = run().finally(() => {
      this.flushing = null;
    });
    await this.flushing;
  }

  async searchFts(query: string): Promise<{ messageIds: string[]; cardIds: string[] }> {
    if (this.native) {
      try {
        return await this.native.searchFts(query);
      } catch {
        // fall back to in-memory
      }
    }
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return { messageIds: [], cardIds: [] };
    return {
      messageIds: this.cache.messages
        .filter((m) => !m.deletedAt && words.every((w) => `${m.body} ${m.tags.join(" ")}`.toLowerCase().includes(w)))
        .map((m) => m.id),
      cardIds: this.cache.cards
        .filter((c) => !c.deletedAt && words.every((w) => `${c.title} ${c.body} ${c.tags.join(" ")}`.toLowerCase().includes(w)))
        .map((c) => c.id),
    };
  }

  async rekeyNativeDb(newKey: string): Promise<void> {
    if (this.native) {
      await this.native.rekey(newKey);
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

  async deleteAutoSnapshot(id: string): Promise<void> {
    const existing = await this.listAutoSnapshots();
    await idbSet(
      SNAPSHOT_STORE,
      this.profileId,
      existing.filter((s) => s.id !== id),
    );
  }

  async eraseProfileData(): Promise<void> {
    this.cache = createEmptySnapshot();
    this.dirty.clear();
    if (this.native) {
      await this.native.destroy();
      this.native = null;
    }
    await idbDelete(IDB_STORE, `${this.profileId}:schemaVersion`);
    for (const k of TABLE_KEYS) {
      await idbDelete(IDB_STORE, `${this.profileId}:${String(k)}`);
    }
    await idbDelete(SNAPSHOT_STORE, this.profileId);
  }

  async close(): Promise<void> {
    await this.flush().catch(() => {});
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
