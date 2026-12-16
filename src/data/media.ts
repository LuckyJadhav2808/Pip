import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { uuidv7 } from "./id";
import { toBase64, fromBase64 } from "@/auth/crypto";

export type MediaMeta = {
  id: string;
  profileId: string;
  mime: string;
  name: string;
  size: number;
  createdAt: string;
};

const MEDIA_REF_PREFIX = "media://";
const IDB_MEDIA_NAME = "pip_media_v1";
const IDB_MEDIA_STORE = "blobs";

export function isMediaRef(val: string): boolean {
  return val.startsWith(MEDIA_REF_PREFIX);
}

export function mediaIdFromRef(ref: string): string {
  return ref.slice(MEDIA_REF_PREFIX.length);
}

export function mediaRefFromId(id: string): string {
  return `${MEDIA_REF_PREFIX}${id}`;
}

function openMediaIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb-unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_MEDIA_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_MEDIA_STORE)) {
        db.createObjectStore(IDB_MEDIA_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb-media-open-failed"));
  });
}

const memMediaFallback = new Map<string, string>();

async function putMediaDataUrl(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openMediaIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_MEDIA_STORE, "readwrite");
      const req = tx.objectStore(IDB_MEDIA_STORE).put(dataUrl, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    memMediaFallback.set(key, dataUrl);
  }
}

async function getMediaDataUrl(key: string): Promise<string | null> {
  try {
    const db = await openMediaIdb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_MEDIA_STORE, "readonly");
      const req = tx.objectStore(IDB_MEDIA_STORE).get(key);
      req.onsuccess = () => resolve((req.result as string) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return memMediaFallback.get(key) ?? null;
  }
}

async function deleteMediaDataUrl(key: string): Promise<void> {
  memMediaFallback.delete(key);
  try {
    const db = await openMediaIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_MEDIA_STORE, "readwrite");
      const req = tx.objectStore(IDB_MEDIA_STORE).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

export async function listMediaKeysForProfile(profileId: string): Promise<string[]> {
  const prefix = `${profileId}/`;
  try {
    const db = await openMediaIdb();
    return await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(IDB_MEDIA_STORE, "readonly");
      const req = tx.objectStore(IDB_MEDIA_STORE).getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as string[]).filter((k) => k.startsWith(prefix) && !k.endsWith("_thumb"));
        resolve(keys.map((k) => k.slice(prefix.length)));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [...memMediaFallback.keys()]
      .filter((k) => k.startsWith(prefix) && !k.endsWith("_thumb"))
      .map((k) => k.slice(prefix.length));
  }
}

export async function saveMediaDataUrl(
  profileId: string,
  fullDataUrl: string,
  thumbDataUrl?: string,
  idOverride?: string,
): Promise<string> {
  const id = idOverride ?? uuidv7();
  const key = `${profileId}/${id}`;

  if (Capacitor.isNativePlatform()) {
    try {
      const base64 = fullDataUrl.includes(",") ? fullDataUrl.split(",")[1] : fullDataUrl;
      await Filesystem.writeFile({
        path: `pip-media/${profileId}/${id}.bin`,
        data: base64,
        directory: Directory.Data,
        recursive: true,
      });
      if (thumbDataUrl) {
        const tBase64 = thumbDataUrl.includes(",") ? thumbDataUrl.split(",")[1] : thumbDataUrl;
        await Filesystem.writeFile({
          path: `pip-media/${profileId}/${id}_thumb.bin`,
          data: tBase64,
          directory: Directory.Data,
          recursive: true,
        });
      }
      await putMediaDataUrl(`${key}:meta`, fullDataUrl.slice(0, fullDataUrl.indexOf(",") + 1) || "data:image/jpeg;base64,");
      return mediaRefFromId(id);
    } catch {
      // fall through to IDB
    }
  }

  await putMediaDataUrl(key, fullDataUrl);
  if (thumbDataUrl) {
    await putMediaDataUrl(`${key}_thumb`, thumbDataUrl);
  }
  return mediaRefFromId(id);
}

export async function loadMediaUrl(profileId: string, refOrUrl: string, preferThumb = false): Promise<string> {
  if (!isMediaRef(refOrUrl)) return refOrUrl;
  const id = mediaIdFromRef(refOrUrl);
  const key = `${profileId}/${id}`;

  if (Capacitor.isNativePlatform()) {
    try {
      const prefix = (await getMediaDataUrl(`${key}:meta`)) ?? "data:image/jpeg;base64,";
      const filePath = preferThumb ? `pip-media/${profileId}/${id}_thumb.bin` : `pip-media/${profileId}/${id}.bin`;
      const res = await Filesystem.readFile({ path: filePath, directory: Directory.Data });
      if (typeof res.data === "string") return `${prefix}${res.data}`;
    } catch {
      // fall through to IDB
    }
  }

  if (preferThumb) {
    const thumb = await getMediaDataUrl(`${key}_thumb`);
    if (thumb) return thumb;
  }
  return (await getMediaDataUrl(key)) ?? "";
}

export async function removeMedia(profileId: string, refOrId: string): Promise<void> {
  const id = isMediaRef(refOrId) ? mediaIdFromRef(refOrId) : refOrId;
  const key = `${profileId}/${id}`;
  if (Capacitor.isNativePlatform()) {
    await Filesystem.deleteFile({ path: `pip-media/${profileId}/${id}.bin`, directory: Directory.Data }).catch(() => {});
    await Filesystem.deleteFile({ path: `pip-media/${profileId}/${id}_thumb.bin`, directory: Directory.Data }).catch(() => {});
  }
  await deleteMediaDataUrl(key);
  await deleteMediaDataUrl(`${key}_thumb`);
  await deleteMediaDataUrl(`${key}:meta`);
}

export async function cleanupOrphanMedia(
  profileId: string,
  referencedRefs: Set<string>,
): Promise<number> {
  const storedIds = await listMediaKeysForProfile(profileId);
  let removed = 0;
  for (const id of storedIds) {
    if (!referencedRefs.has(mediaRefFromId(id))) {
      await removeMedia(profileId, id);
      removed += 1;
    }
  }
  return removed;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return fromBase64(base64);
}

export function bytesToDataUrl(bytes: Uint8Array, mime = "application/octet-stream"): string {
  return `data:${mime};base64,${toBase64(bytes)}`;
}

export async function createThumbnailDataUrl(dataUrl: string, maxEdge = 320): Promise<string> {
  if (typeof document === "undefined" || !dataUrl.startsWith("data:image/")) return dataUrl;
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      const timer = setTimeout(() => rej(new Error("img-timeout")), 250);
      i.onload = () => {
        clearTimeout(timer);
        res(i);
      };
      i.onerror = () => {
        clearTimeout(timer);
        rej(new Error("bad image"));
      };
      i.src = dataUrl;
    });
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return dataUrl;
  }
}
