import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { aesGcmDecrypt, aesGcmEncrypt, sha256Hex, toBase64 } from "@/auth/crypto";
import { LocalDatabase, migrateSnapshot, type DatabaseSnapshot } from "./database";
import { createThumbnailDataUrl, isMediaRef, loadMediaUrl, mediaIdFromRef, saveMediaDataUrl } from "./media";
import { BackupDataSchema, BackupManifestSchema, type BackupManifest } from "./schemas";
import { CURRENT_SCHEMA_VERSION } from "./sqliteSchema";

export type BackupInspection = {
  manifest: BackupManifest;
  encrypted: boolean;
  data?: DatabaseSnapshot;
  mediaEntries?: Record<string, string>;
};

export async function createBackupZip(
  snapshot: DatabaseSnapshot,
  options?: { passphrase?: string; profileName?: string; profileId?: string },
): Promise<Uint8Array> {
  const cleanData = BackupDataSchema.parse({
    messages: snapshot.messages,
    boards: snapshot.boards,
    columns: snapshot.columns,
    cards: snapshot.cards,
    spaces: snapshot.spaces,
    spaceItems: snapshot.spaceItems,
    reminders: snapshot.reminders,
    tags: snapshot.tags,
    focus: snapshot.focus,
    plan: snapshot.plan,
    settings: snapshot.settings,
  });

  const mediaMap: Record<string, string> = {};
  if (options?.profileId) {
    const refs = new Set<string>();
    for (const m of cleanData.messages) {
      m.images.forEach((x) => isMediaRef(x) && refs.add(x));
      m.files.forEach((f) => isMediaRef(f.ref) && refs.add(f.ref));
    }
    for (const c of cleanData.cards) {
      c.images.forEach((x) => isMediaRef(x) && refs.add(x));
      c.files.forEach((f) => isMediaRef(f.ref) && refs.add(f.ref));
    }
    for (const ref of refs) {
      const dataUrl = await loadMediaUrl(options.profileId, ref);
      if (dataUrl) mediaMap[mediaIdFromRef(ref)] = dataUrl;
    }
  }

  const dataBytes = strToU8(JSON.stringify(cleanData, null, 2));
  const checksumSha256 = await sha256Hex(dataBytes);
  const encrypted = Boolean(options?.passphrase && options.passphrase.length > 0);

  const manifest: BackupManifest = {
    app: "pip",
    formatVersion: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    encrypted,
    profileName: options?.profileName,
    checksumSha256,
    counts: {
      messages: cleanData.messages.length,
      boards: cleanData.boards.length,
      cards: cleanData.cards.length,
      spaces: cleanData.spaces.length,
      reminders: cleanData.reminders.length,
      tags: cleanData.tags.length,
      media: Object.keys(mediaMap).length,
    },
  };

  const files: Record<string, Uint8Array> = {
    "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
  };

  if (encrypted && options?.passphrase) {
    const encPayload = await aesGcmEncrypt(dataBytes, options.passphrase);
    files["data.enc"] = strToU8(JSON.stringify(encPayload));
    if (Object.keys(mediaMap).length > 0) {
      const encMedia = await aesGcmEncrypt(strToU8(JSON.stringify(mediaMap)), options.passphrase);
      files["media.enc"] = strToU8(JSON.stringify(encMedia));
    }
  } else {
    files["data.json"] = dataBytes;
    for (const [id, dataUrl] of Object.entries(mediaMap)) {
      files[`media/${id}.txt`] = strToU8(dataUrl);
    }
  }

  return zipSync(files, { level: 6 });
}

export async function inspectBackupZip(
  zipBytes: Uint8Array,
  passphrase?: string,
): Promise<BackupInspection> {
  const entries = unzipSync(zipBytes);
  const manifestRaw = entries["manifest.json"];
  if (!manifestRaw) {
    throw new Error("Backup is missing manifest.json.");
  }

  const manifest = BackupManifestSchema.parse(JSON.parse(strFromU8(manifestRaw)));

  if (manifest.encrypted) {
    const encRaw = entries["data.enc"];
    if (!encRaw) throw new Error("Encrypted backup is missing data.enc.");
    if (!passphrase) {
      return { manifest, encrypted: true };
    }
    const payload = JSON.parse(strFromU8(encRaw)) as {
      saltHex: string;
      ivBase64: string;
      cipherBase64: string;
    };
    const plainBytes = await aesGcmDecrypt(payload, passphrase);
    if (manifest.checksumSha256) {
      const actual = await sha256Hex(plainBytes);
      if (actual !== manifest.checksumSha256) {
        throw new Error("Backup checksum mismatch.");
      }
    }
    let mediaEntries: Record<string, string> = {};
    if (entries["media.enc"]) {
      const mPayload = JSON.parse(strFromU8(entries["media.enc"])) as {
        saltHex: string;
        ivBase64: string;
        cipherBase64: string;
      };
      const mPlain = await aesGcmDecrypt(mPayload, passphrase);
      mediaEntries = JSON.parse(strFromU8(mPlain)) as Record<string, string>;
    }
    const parsed = BackupDataSchema.parse(JSON.parse(strFromU8(plainBytes)));
    const data = migrateSnapshot({ ...parsed, schemaVersion: manifest.schemaVersion });
    return { manifest, encrypted: true, data, mediaEntries };
  }

  const dataRaw = entries["data.json"];
  if (!dataRaw) throw new Error("Backup is missing data.json.");
  if (manifest.checksumSha256) {
    const actual = await sha256Hex(dataRaw);
    if (actual !== manifest.checksumSha256) {
      throw new Error("Backup checksum mismatch.");
    }
  }
  const mediaEntries: Record<string, string> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (k.startsWith("media/") && k.endsWith(".txt")) {
      const id = k.slice("media/".length, -".txt".length);
      mediaEntries[id] = strFromU8(v);
    }
  }
  const parsed = BackupDataSchema.parse(JSON.parse(strFromU8(dataRaw)));
  const data = migrateSnapshot({ ...parsed, schemaVersion: manifest.schemaVersion });
  return { manifest, encrypted: false, data, mediaEntries };
}

/**
 * Restores a validated backup into `db` with an automatic pre-restore snapshot and rollback on failure.
 */
export async function restoreBackupWithRollback(
  db: LocalDatabase,
  zipBytes: Uint8Array,
  passphrase?: string,
): Promise<DatabaseSnapshot> {
  const inspected = await inspectBackupZip(zipBytes, passphrase);
  if (!inspected.data) {
    throw new Error("Passphrase required to decrypt this backup.");
  }

  const rollbackSnapshot = db.getSnapshot();
  await db.saveAutoSnapshot("pre-restore", rollbackSnapshot);

  try {
    if (inspected.mediaEntries) {
      for (const [id, dataUrl] of Object.entries(inspected.mediaEntries)) {
        const thumb = dataUrl.startsWith("data:image/") ? await createThumbnailDataUrl(dataUrl, 320) : undefined;
        await saveMediaDataUrl(db.profileId, dataUrl, thumb, id);
      }
    }
    await db.replaceAll(inspected.data);
    return db.getSnapshot();
  } catch (err) {
    await db.replaceAll(rollbackSnapshot);
    throw err;
  }
}

export async function exportZipFile(filename: string, bytes: Uint8Array): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const write = await Filesystem.writeFile({
        path: filename,
        data: toBase64(bytes),
        directory: Directory.Cache,
      });
      await Share.share({
        title: filename,
        url: write.uri,
        dialogTitle: "Export Pip backup",
      });
      return;
    } catch {
      // fallback to browser download
    }
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
