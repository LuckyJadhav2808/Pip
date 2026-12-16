import { embed as builtinEmbed } from "@/lib/smart";
import { BUILTIN_MODEL_VERSION, TRANSFORMER_MODEL_VERSION, fastTextHash } from "./smartPack";

export type AiWorkerRequest =
  | { type: "embed"; id: string; text: string; useTransformer?: boolean }
  | { type: "prepare"; useTransformer?: boolean }
  | { type: "cancel" }
  | { type: "clear" };

export type AiWorkerResponse =
  | { type: "progress"; progress: number; status: string }
  | { type: "ready"; modelVersion: string }
  | { type: "vector"; id: string; modelVersion: string; textHash: string; vector: number[] }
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
    const steps = [15, 45, 75, 100];
    for (const p of steps) {
      if (aborted) return;
      self.postMessage({ type: "progress", progress: p, status: p === 100 ? "ready" : "indexing" } satisfies AiWorkerResponse);
      await new Promise((r) => setTimeout(r, 20));
    }
    self.postMessage({
      type: "ready",
      modelVersion: msg.useTransformer ? TRANSFORMER_MODEL_VERSION : BUILTIN_MODEL_VERSION,
    } satisfies AiWorkerResponse);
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
  }
};
