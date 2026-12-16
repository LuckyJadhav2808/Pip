# Decisions

Pip is built on **React + TypeScript + Vite + Capacitor** with **100% local storage** and **local-only auth**.

## Stack & Scope Decisions
| Area | Implementation | Rationale |
|---|---|---|
| Build & Runtime | Vite + React 19 + React Router + Capacitor 7 | Fast client bundle, zero server/backend, native iOS/Android ready. |
| Local Database | `@capacitor-community/sqlite` (native, with SQLCipher) + IndexedDB/localStorage fallback (web) | 100% on-device storage with versioned migrations (`v1`–`v3`), FTS5, soft delete, and 30-day trash purge. |
| IDs & Ordering | RFC 9562 UUIDv7 (`src/data/id.ts`) + float midpoint `between()` | Time-ordered client IDs and O(1) card/board reordering. |
| Local Auth | Argon2id (`hash-wasm`, PBKDF2 fallback) + `capacitor-secure-storage-plugin` + `@aparajita/capacitor-biometric-auth` | Zero-server app lock, per-user salt, exponential backoff throttling, 12-word recovery phrase, and typed-confirmation reset. |
| Multi-profile | Isolated DB + security config per profile (`src/data/profiles.ts`) | Switching or deleting a profile never leaks data across profiles. |
| Backup & Restore | `.zip` via `fflate` + `zod` manifest + AES-256-GCM passphrase encryption + pre-restore auto-snapshot rollback | Portable file-based backup via Share sheet / Files. |
| On-device AI | Web Worker (`src/ai/aiWorker.ts`) + `src/lib/smart.ts` + `chrono-node` | Deterministic offline embeddings with model-version re-index (`src/ai/smartPack.ts`), zero network calls. |
| Virtualization | `@tanstack/react-virtual` in `ChatScreen.tsx` | Smooth scrolling for 5,000+ chat messages. |
| Widgets | Native Swift WidgetKit (`native/ios-widget/PipWidget.swift`) + Kotlin/Java AppWidget (`PipWidgetProvider.java`) + `src/lib/widgets.ts` | Reads local JSON snapshot without network calls. |
| Visual & Motion Optimization | `LazyMotion` (`domAnimation`), CSS keyframe loops, SVG sprite (`StickerSprite.tsx`), shared minute clock, `IntersectionObserver` + background pause, adaptive quality (`Auto/High/Balanced/Lite`), WebAudio synth (`sound.ts`) | Preserves 100% of Pip's look, moods, sky, and micro-interactions while staying under the 300 KB gzip initial JS budget and 60 fps. |
