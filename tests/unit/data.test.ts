import { describe, it, expect, beforeEach } from "vitest";
import { between, isUuidV7, uuidv7 } from "@/data/id";
import {
  LocalDatabase,
  createEmptySnapshot,
  getActiveDatabase,
  migrateSnapshot,
  openProfileDatabase,
  purgeExpiredTrash,
  resetActiveDatabaseRef,
} from "@/data/database";
import { bytesToDataUrl, cleanupOrphanMedia, dataUrlToBytes, isMediaRef, loadMediaUrl, saveMediaDataUrl } from "@/data/media";
import {
  createProfile,
  deleteProfileRecord,
  listProfiles,
  renameProfile,
} from "@/data/profiles";

describe("IDs & fractional ordering", () => {
  it("generates valid RFC 9562 UUIDv7", () => {
    const a = uuidv7(1700000000000);
    const b = uuidv7(1700000001000);
    expect(isUuidV7(a)).toBe(true);
    expect(isUuidV7(b)).toBe(true);
    expect(a < b).toBe(true);
  });

  it("computes fractional midpoints", () => {
    expect(between(undefined, undefined)).toBe(1000);
    expect(between(1, 2)).toBe(1.5);
    expect(between(undefined, 10)).toBe(9);
    expect(between(10, undefined)).toBe(11);
  });
});

describe("SQLite schema migrations & trash purge", () => {
  it("migrates v1 fixture to v4", () => {
    const v1Fixture = {
      schemaVersion: 1,
      messages: [{ id: uuidv7(), body: "hello", createdAt: "2025-01-01T00:00:00Z", updatedAt: "2025-01-01T00:00:00Z" }],
      boards: [],
      columns: [],
      cards: [],
      spaces: [{ id: uuidv7(), name: "Desk", template: "desk", position: 1, deletedAt: null, createdAt: "2025-01-01T00:00:00Z", updatedAt: "2025-01-01T00:00:00Z" }],
    };
    const migrated = migrateSnapshot(v1Fixture);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.messages[0].kind).toBe("text");
    expect(migrated.messages[0].files).toEqual([]);
    expect(migrated.spaces[0].locked).toBe(false);
    expect(migrated.aiVectors).toEqual({});
  });

  it("migrates v2 fixture to v4", () => {
    const v2Fixture = {
      schemaVersion: 2,
      spaces: [{ id: uuidv7(), name: "Canvas", template: "canvas", position: 1, deletedAt: null, createdAt: "2025-02-01T00:00:00Z", updatedAt: "2025-02-01T00:00:00Z" }],
      aiVectors: { m1: { id: "m1", modelVersion: "v1", textHash: "abc", vector: [1, 0], updatedAt: "2025-02-01T00:00:00Z" } },
    };
    const migrated = migrateSnapshot(v2Fixture);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.aiVectors?.m1?.textHash).toBe("abc");
  });

  it("migrates v3 fixture to v4", () => {
    const v3Fixture = {
      schemaVersion: 3,
      messages: [{ id: uuidv7(), kind: "voice", body: "v3", color: "none", pinned: false, tags: [], checklist: [], images: [], cardId: null, replyTo: null, archived: false, deletedAt: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" }],
    };
    const migrated = migrateSnapshot(v3Fixture);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.messages[0].kind).toBe("text");
    expect(migrated.messages[0].files).toEqual([]);
  });

  it("migrates inline base64 images to media:// refs and cleans up orphans", async () => {
    const pid = "media-mig-test";
    const db = new LocalDatabase(pid);
    await db.open();
    const snap = createEmptySnapshot();
    const inlinePng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    snap.messages.push({
      id: uuidv7(), kind: "text", body: "photo", color: "none", pinned: false,
      tags: [], checklist: [], images: [inlinePng], files: [], cardId: null, replyTo: null,
      archived: false, deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    await db.replaceAll(snap);
    const ref = db.getSnapshot().messages[0].images[0];
    expect(isMediaRef(ref)).toBe(true);
    expect(await loadMediaUrl(pid, ref)).toBe(inlinePng);

    // Add an orphan media entry and clean it up
    const orphanRef = await saveMediaDataUrl(pid, inlinePng, inlinePng);
    expect(await loadMediaUrl(pid, orphanRef, true)).toBe(inlinePng);
    const removed = await cleanupOrphanMedia(pid, new Set([ref]));
    expect(removed).toBe(1);
    expect(await loadMediaUrl(pid, orphanRef)).toBe("");

    const bytes = dataUrlToBytes(inlinePng);
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytesToDataUrl(bytes, "image/png").startsWith("data:image/png;base64,")).toBe(true);

    const autoSnap = await db.saveAutoSnapshot("unit-test");
    expect((await db.listAutoSnapshots()).some((s) => s.id === autoSnap.id)).toBe(true);
    await db.scheduleWrite((prev) => ({ ...prev, settings: { ...prev.settings, nickname: "PipTest" } }));
    await db.flush();
    await db.replaceAll(autoSnap.payload);
    await db.deleteAutoSnapshot(autoSnap.id);
    await db.rekeyNativeDb("abcd".repeat(16));
    await db.eraseProfileData();
  });

  it("purges soft-deleted items older than 30 days", () => {
    const now = Date.UTC(2026, 5, 1);
    const oldDeleted = new Date(now - 31 * 86400000).toISOString();
    const recentDeleted = new Date(now - 5 * 86400000).toISOString();
    const snap = createEmptySnapshot();
    snap.messages = [
      { id: "old", kind: "text", body: "old", color: "none", pinned: false, tags: [], checklist: [], images: [], cardId: null, replyTo: null, archived: false, deletedAt: oldDeleted, createdAt: oldDeleted, updatedAt: oldDeleted },
      { id: "recent", kind: "text", body: "recent", color: "none", pinned: false, tags: [], checklist: [], images: [], cardId: null, replyTo: null, archived: false, deletedAt: recentDeleted, createdAt: recentDeleted, updatedAt: recentDeleted },
    ];
    const purged = purgeExpiredTrash(snap, 30, now);
    expect(purged.messages.map((m) => m.id)).toEqual(["recent"]);
  });
});

describe("Multi-profile isolation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("isolates data between profiles and supports create/rename/delete", async () => {
    const p1 = createProfile("Work", "sky", "none");
    const p2 = createProfile("Personal", "butter", "cap");

    expect(listProfiles().length).toBe(2);
    renameProfile(p1.id, "Work 2");
    expect(listProfiles().find((p) => p.id === p1.id)?.name).toBe("Work 2");

    const db1 = new LocalDatabase(p1.id);
    const db2 = new LocalDatabase(p2.id);
    await db1.open();
    await db2.open();

    const s1 = createEmptySnapshot();
    s1.messages.push({
      id: uuidv7(), kind: "text", body: "secret work note", color: "none", pinned: false,
      tags: [], checklist: [], images: [], cardId: null, replyTo: null, archived: false,
      deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    await db1.replaceAll(s1);

    const db2Reloaded = new LocalDatabase(p2.id);
    const loaded2 = await db2Reloaded.open();
    expect(loaded2.messages.length).toBe(0);

    await db1.eraseProfileData();
    deleteProfileRecord(p1.id);
    expect(listProfiles().map((p) => p.id)).toEqual([p2.id]);

    const active = await openProfileDatabase(p2.id);
    expect(getActiveDatabase()).toBe(active);
    const fts = await active.searchFts("anything");
    expect(Array.isArray(fts.messageIds)).toBe(true);
    await active.close();
    resetActiveDatabaseRef();
    expect(getActiveDatabase()).toBeNull();
  });

  it("purges expired cards, boards, and spaces and supports between() edge cases", () => {
    expect(between(undefined, undefined)).toBe(1000);
    expect(between(10, undefined)).toBeGreaterThan(10);
    expect(between(undefined, 10)).toBeLessThan(10);
    expect(between(1, 1)).toBeGreaterThan(1);

    const now = Date.UTC(2026, 5, 1);
    const oldDeleted = new Date(now - 31 * 86400000).toISOString();
    const snap = createEmptySnapshot();
    snap.cards = [
      { id: "c-old", title: "old", body: "", color: "none", tags: [], checklist: [], images: [], boardId: null, columnId: null, dueAt: null, doneAt: null, position: 1, messageId: null, archived: false, deletedAt: oldDeleted, createdAt: oldDeleted, updatedAt: oldDeleted },
    ];
    snap.boards = [
      { id: "b-old", name: "old", color: "none", template: "kanban", position: 1, archived: false, deletedAt: oldDeleted, createdAt: oldDeleted, updatedAt: oldDeleted },
    ];
    snap.spaces = [
      { id: "s-old", name: "old", template: "desk", position: 1, locked: false, deletedAt: oldDeleted, createdAt: oldDeleted, updatedAt: oldDeleted },
    ];
    const purged = purgeExpiredTrash(snap, 30, now);
    expect(purged.cards).toEqual([]);
    expect(purged.boards).toEqual([]);
    expect(purged.spaces).toEqual([]);

    const richV1 = {
      schemaVersion: 1,
      boards: [{ id: "b1", name: "B", color: "butter", template: "kanban", position: 1, archived: false, deletedAt: null, createdAt: oldDeleted, updatedAt: oldDeleted }],
      columns: [{ id: "col1", boardId: "b1", name: "Todo", position: 1, deletedAt: null, createdAt: oldDeleted, updatedAt: oldDeleted }],
      cards: [{ id: "c1", title: "C", body: "", color: "none", tags: [], checklist: [], images: [], boardId: "b1", columnId: "col1", dueAt: null, doneAt: null, position: 1, messageId: null, archived: false, deletedAt: null, createdAt: oldDeleted, updatedAt: oldDeleted }],
      spaces: [{ id: "s1", name: "Desk", template: "desk", position: 1, deletedAt: null, createdAt: oldDeleted, updatedAt: oldDeleted }],
      spaceItems: [{ id: "si1", spaceId: "s1", kind: "note", text: "Hi", color: "butter", x: 0, y: 0, z: 1, rot: 0, scale: 1, cardId: null, linksTo: [], createdAt: oldDeleted, updatedAt: oldDeleted }],
      reminders: [{ id: "r1", title: "R", remindAt: oldDeleted, repeat: "none", done: false, refType: null, refId: null, createdAt: oldDeleted, updatedAt: oldDeleted }],
      tags: [{ id: "t1", name: "work", color: "sky", createdAt: oldDeleted, updatedAt: oldDeleted }],
      plan: { "2026-01-01": { date: "2026-01-01", priorities: [{ id: "p1", title: "P", done: false }], wrapped: false } },
      focus: [{ id: "f1", minutes: 25, completed: true, createdAt: oldDeleted }],
    };
    const mRich = migrateSnapshot(richV1);
    expect(mRich.boards).toHaveLength(1);
    expect(mRich.cards[0].files).toEqual([]);
    expect(mRich.spaces[0].locked).toBe(false);
    expect(mRich.plan["2026-01-01"].priorities).toHaveLength(1);
    expect(mRich.focus).toHaveLength(1);
  });
});
