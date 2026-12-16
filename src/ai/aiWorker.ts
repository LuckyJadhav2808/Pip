import { cluster, clusterTitle, embed as builtinEmbed } from "@/lib/smart";
import { BUILTIN_MODEL_VERSION, fastTextHash } from "./smartPack";

export type AiWorkerRequest =
  | { type: "embed"; id: string; text: string }
  | { type: "reindex"; items: { id: string; text: string }[] }
  | { type: "tidy"; items: { id: string; text: string }[] }
  | { type: "prepare" }
  | { type: "cancel" }
  | { type: "clear" };

export type AiWorkerResponse =
  | { type: "progress"; progress: number; status: string }
  | { type: "ready"; modelVersion: string }
  | { type: "vector"; id: string; modelVersion: string; textHash: string; vector: number[] }
  | { type: "reindexed"; records: { id: string; modelVersion: string; textHash: string; vector: number[] }[] }
  | { type: "tidyGroups"; groups: { key: string; title: string; ids: string[]; reason: string }[] }
  | { type: "error"; message: string };

let aborted = false;

self.onmessage = async (event: MessageEvent<AiWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "cancel") {
    aborted = true;
    self.postMessage({ type: "progress", progress: 0, status: "cancelled" } satisfies AiWorkerResponse);
    return;
  }

  if (msg.type === "clear") {
    aborted = false;
    self.postMessage({ type: "ready", modelVersion: BUILTIN_MODEL_VERSION } satisfies AiWorkerResponse);
    return;
  }

  if (msg.type === "prepare") {
    aborted = false;
    self.postMessage({ type: "progress", progress: 100, status: "ready" } satisfies AiWorkerResponse);
    self.postMessage({ type: "ready", modelVersion: BUILTIN_MODEL_VERSION } satisfies AiWorkerResponse);
    return;
  }

  if (msg.type === "embed") {
    const vector = builtinEmbed(msg.text);
    self.postMessage({
      type: "vector",
      id: msg.id,
      modelVersion: BUILTIN_MODEL_VERSION,
      textHash: fastTextHash(msg.text),
      vector,
    } satisfies AiWorkerResponse);
    return;
  }

  if (msg.type === "reindex") {
    const records = msg.items.map((it) => ({
      id: it.id,
      modelVersion: BUILTIN_MODEL_VERSION,
      textHash: fastTextHash(it.text),
      vector: builtinEmbed(it.text),
    }));
    self.postMessage({ type: "reindexed", records } satisfies AiWorkerResponse);
    return;
  }

  if (msg.type === "tidy") {
    if (aborted) return;
    const groups = cluster(msg.items)
      .filter((g) => g.length >= 2)
      .map((g) => ({
        key: g[0].id,
        title: clusterTitle(g),
        ids: g.map((x) => x.id),
        reason: `Grouped ${g.length} notes with shared words & concepts`,
      }));
    self.postMessage({ type: "tidyGroups", groups } satisfies AiWorkerResponse);
  }
};
