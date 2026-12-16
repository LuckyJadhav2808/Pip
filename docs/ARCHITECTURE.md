# Architecture

Pip is a 100% local-first client application built with React, TypeScript, Vite, and Capacitor.

## Layers
1. **UI & Routes (`src/App.tsx`, `src/features/*`, `src/components/*`)**:
   - Thin lazy-loaded routes via `react-router-dom`.
   - `AppShell` enforces onboarding, local `LockScreen`, privacy curtain on backgrounding, and reminder notifications.
2. **State (`src/lib/store.ts`)**:
   - Single Zustand store (`useApp`) with optimistic in-memory updates and debounced persistence to `LocalDatabase`.
3. **Local Data (`src/data/*`)**:
   - `LocalDatabase`: `@capacitor-community/sqlite` (with optional SQLCipher encryption) on native iOS/Android, and IndexedDB (with `localStorage` fallback) on web.
   - Versioned migrations (`v1` → `v2` → `v3` FTS5) with pre-migration auto-snapshots.
   - Multi-profile isolation (`src/data/profiles.ts`) — each profile has its own isolated database and security keys.
   - Zip backup/restore (`src/data/backup.ts`) via `fflate` + `zod` manifest validation + optional AES-256-GCM passphrase encryption + rollback snapshot.
4. **Local Auth & Security (`src/auth/*`)**:
   - Passcode & recovery phrase verification via Argon2id (`hash-wasm`) with per-user 16-byte salt (and PBKDF2-SHA256 fallback).
   - Secrets stored via `capacitor-secure-storage-plugin` (Keychain/Keystore on native).
   - Biometric unlock via `@aparajita/capacitor-biometric-auth`.
   - Exponential backoff attempt throttling, background lock delay, inactivity auto-lock, and privacy curtain.
5. **On-Device AI (`src/ai/*`, `src/lib/smart.ts`)**:
   - Deterministic on-device embeddings, cosine similarity, `chrono-node` date parsing, and clustering in a Web Worker (`aiWorker.ts`).
   - Zero network requests.


## V2 Architecture Updates & iOS Share Extension Notes
- **Media Store**: `src/data/media.ts` stores full assets and 320 px thumbnails as `media://<id>` references on `@capacitor/filesystem` (native) or `pip_media_v1` IndexedDB (web).
- **Android Share Receiver**: `AndroidManifest.xml` registers `ACTION_SEND` (`text/plain`), and `MainActivity.java` forwards shared text via `pip-share-text` custom event into `AppShell.tsx`.
- **iOS Project & Share Extension (requires macOS + Xcode)**:
  1. Run `npx cap add ios && npx cap sync ios`.
  2. Open `ios/App/App.xcworkspace` in Xcode, add an App Group (`group.app.pipnotes.local`) to both the main App target and a new **Share Extension** target.
  3. Configure the Share Extension's `NSExtensionActivationSupportsText` and `NSExtensionActivationSupportsWebURLWithMaxCount`, write shared payloads into the App Group `UserDefaults` / shared container, and read them on `AppDelegate` / `appStateChange` resume.
