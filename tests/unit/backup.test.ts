import { describe, it, expect, beforeEach } from "vitest";
import { createEmptySnapshot, LocalDatabase } from "@/data/database";
import { createBackupZip, inspectBackupZip, restoreBackupWithRollback } from "@/data/backup";
import { uuidv7 } from "@/data/id";

describe("Zip backup & restore", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exports and inspects unencrypted and encrypted zip backups", async () => {
    const snap = createEmptySnapshot();
    snap.messages.push({
      id: uuidv7(), kind: "text", body: "backup note", color: "butter", pinned: true,
      tags: ["pip"], checklist: [], images: [], cardId: null, replyTo: null, archived: false,
      deletedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });

    const plainZip = await createBackupZip(snap, { profileName: "Test" });
    const inspectedPlain = await inspectBackupZip(plainZip);
    expect(inspectedPlain.encrypted).toBe(false);
    expect(inspectedPlain.manifest.counts.messages).toBe(1);
    expect(inspectedPlain.data?.messages[0].body).toBe("backup note");

    const encZip = await createBackupZip(snap, { passphrase: "secret-zip-password" });
    const dryEnc = await inspectBackupZip(encZip);
    expect(dryEnc.encrypted).toBe(true);
    expect(dryEnc.data).toBeUndefined();

    const fullEnc = await inspectBackupZip(encZip, "secret-zip-password");
    expect(fullEnc.data?.messages[0].body).toBe("backup note");
  });

  it("restores with auto-snapshot and rejects invalid zips", async () => {
    const db = new LocalDatabase("backup-test");
    await db.open();
    const initial = createEmptySnapshot();
    initial.settings = { nickname: "Original" };
    await db.replaceAll(initial);

    const incoming = createEmptySnapshot();
    incoming.settings = { nickname: "Restored" };
    const zip = await createBackupZip(incoming);

    const restored = await restoreBackupWithRollback(db, zip);
    expect(restored.settings.nickname).toBe("Restored");

    const snapshots = await db.listAutoSnapshots();
    expect(snapshots.length).toBeGreaterThan(0);
    expect(snapshots[0].reason).toBe("pre-restore");

    await expect(restoreBackupWithRollback(db, new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});
