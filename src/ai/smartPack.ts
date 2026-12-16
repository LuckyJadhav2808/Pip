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

  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) throw new Error("aborted");
    const item = items[i];
    const hash = fastTextHash(item.text);
    const prev = existing[item.id];
    if (prev && prev.modelVersion === modelVersion && prev.textHash === hash && prev.vector.length > 0) {
      next[item.id] = prev;
    } else {
      const vec = await embedFn(item.text);
      next[item.id] = {
        id: item.id,
        modelVersion,
        textHash: hash,
        vector: vec,
        updatedAt: new Date().toISOString(),
      };
    }
    onProgress?.(Math.round(((i + 1) / total) * 100));
  }

  return next;
}
