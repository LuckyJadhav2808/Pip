# On-device "Smart" features

All AI logic runs 100% locally in the browser / Web Worker (`src/ai/aiWorker.ts`, `src/ai/smartPack.ts`, `src/lib/smart.ts`). Zero network requests are made.

| # | Feature | How | Toggle |
|---|---|---|---|
| 1 | Date chips | `chrono-node` parses dates with `forwardDate` | `smartReminders` |
| 2 | Smart search | 256-d hashed word + trigram vectors (or swappable embedder), cosine similarity | `smartSearch` |
| 3 | Tag suggestion | k-nearest tagged notes vote, explains `"similar to N notes tagged #x"` | `smartTags` |
| 4 | Checklist detection | Line and list heuristics | `smartChecklist` |
| 5 | Duplicate warning | Cosine similarity > 0.86 | `smartDuplicates` |
| 6 | Related notes | Cosine similarity thresholds | `smartRelated` |
| 7 | Canvas link suggestions | `suggestCanvasLinks()` explains `"Shared topic (XX% match)"` | `smartRelated` |
| 8 | Tidy up | Greedy agglomerative clustering (`cluster()`, `clusterTitle()`) | `smartTidy` |
| 9 | Smart title extraction | `titleOf()` extracts clean heading from first line | `smart` |
| 10 | Day priority suggestions | `suggestDayPriorities()` ranks due-soon cards and pinned notes with reasons | `smart` |

## Model-Version Re-index & Clear AI Data
- Vectors are tagged with `modelVersion` and `textHash` in `ai_vectors`.
- `reindexVectors()` automatically re-computes stale or old-version vectors with progress & `AbortSignal` cancellation.
- **Clear AI data** in Settings wipes both the in-memory cache and persisted `aiVectors`.
