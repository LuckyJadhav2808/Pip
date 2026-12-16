export const BUILTIN_MODEL_VERSION = "pip-bow-trigram-v1";
export const TRANSFORMER_MODEL_VERSION = "minilm-l6-v2-q8";

export type EmbedderFn = (text: string) => Promise<number[]> | number[];

export type AiCapabilities = {
  webWorker: boolean;
  webAssembly: boolean;
  indexedDb: boolean;
  deviceMemoryGb: number | null;
  supported: boolean;
};

export function checkAiCapabilities(): AiCapabilities {
  const webWorker = typeof Worker !== "undefined";
  const webAssembly = typeof WebAssembly === "object";
  const indexedDb = typeof indexedDB !== "undefined";
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const deviceMemoryGb = typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;
  return {
    webWorker,
    webAssembly,
    indexedDb,
    deviceMemoryGb,
    supported: webAssembly && indexedDb,
  };
}

export type SmartPackState = {
  installed: boolean;
  downloading: boolean;
  progress: number;
  modelVersion: string;
  sizeLabel: string;
  error: string | null;
};

export type VectorRecord = {
  id: string;
  modelVersion: string;
  textHash: string;
  vector: number[];
  updatedAt: string;
};

export function fastTextHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

/**
 * Re-indexes any items whose stored vector is missing, stale (textHash changed),
 * or computed under an older `modelVersion`.
 */
export async function reindexVectors(
  items: { id: string; text: string }[],
  existing: Record<string, VectorRecord>,
  modelVersion: string,
  embedFn: EmbedderFn,
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
): Promise<Record<string, VectorRecord>> {
  const next: Record<string, VectorRecord> = {};
  const total = items.length || 1;

  const stale: { id: string; text: string }[] = [];
  for (const item of items) {
    const hash = fastTextHash(item.text);
    const prev = existing[item.id];
    if (prev && prev.modelVersion === modelVersion && prev.textHash === hash && prev.vector.length > 0) {
      next[item.id] = prev;
    } else {
      stale.push(item);
    }
  }

  if (stale.length > 500 && typeof Worker !== "undefined") {
    try {
      const workerRecords = await new Promise<{ id: string; modelVersion: string; textHash: string; vector: number[] }[]>((resolve, reject) => {
        const w = new Worker(new URL("./aiWorker.ts", import.meta.url), { type: "module" });
        const onAbort = () => {
          w.terminate();
          reject(new Error("aborted"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        w.onmessage = (ev: MessageEvent<{ type: string; records?: { id: string; modelVersion: string; textHash: string; vector: number[] }[] }>) => {
          if (ev.data.type === "reindexed" && ev.data.records) {
            signal?.removeEventListener("abort", onAbort);
            w.terminate();
            resolve(ev.data.records);
          }
        };
        w.onerror = () => {
          signal?.removeEventListener("abort", onAbort);
          w.terminate();
          reject(new Error("worker-failed"));
        };
        w.postMessage({ type: "reindex", items: stale });
      });
      const now = new Date().toISOString();
      for (const r of workerRecords) {
        next[r.id] = { ...r, updatedAt: now };
      }
      onProgress?.(100);
      return next;
    } catch (err) {
      if ((err as Error).message === "aborted") throw err;
    }
  }

  for (let i = 0; i < stale.length; i++) {
    if (signal?.aborted) throw new Error("aborted");
    const item = stale[i];
    const hash = fastTextHash(item.text);
    const vec = await embedFn(item.text);
    next[item.id] = {
      id: item.id,
      modelVersion,
      textHash: hash,
      vector: vec,
      updatedAt: new Date().toISOString(),
    };
    onProgress?.(Math.round(((items.length - stale.length + i + 1) / total) * 100));
  }

  onProgress?.(100);
  return next;
}
