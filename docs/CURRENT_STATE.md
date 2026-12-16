# Pip — Current-State Audit Report

*Read-only codebase and runtime verification audit. All statuses (`Works` / `Partial` / `Broken` / `Missing`) reflect actual code and test/command observations.*

---

## 1. Snapshot

### Stack & Exact Versions
- **UI**: `react` `19.3.1`, `react-dom` `19.3.1`, `react-router-dom` `7.18.7`, `lucide-react` `1.93.0`, `sonner` `2.0.8`
- **Build & Tooling**: `vite` `7.3.8`, `typescript` `5.9.3`, `tailwindcss` `4.3.5` (`@tailwindcss/postcss` `4.1.17`)
- **State & Virtualization**: `zustand` `5.1.0`, `@tanstack/react-virtual` `3.15.1`
- **Motion & Visuals**: `motion` `15.0.3` (`LazyMotion` + `domAnimation`), `canvas-confetti` `1.9.4`, `html-to-image` `1.11.13`, `@dnd-kit/core` `6.3.1`
- **Capacitor & Native**: `@capacitor/core` `7.6.11`, `@capacitor/android` `7.6.11`, `@capacitor-community/sqlite` `7.0.3`, `@capacitor/app` `7.0.0`, `@capacitor/filesystem` `7.0.0`, `@capacitor/haptics` `7.0.0`, `@capacitor/local-notifications` `7.0.0`, `@capacitor/share` `7.0.0`, `@aparajita/capacitor-biometric-auth` `9.1.0`, `capacitor-secure-storage-plugin` `0.12.0`
- **Local Auth, Backup, NLP**: `hash-wasm` `4.13.0`, `fflate` `0.8.4`, `zod` `3.25.76`, `chrono-node` `2.10.3`, `date-fns` `4.4.0`
- **Fonts**: `@fontsource-variable/fredoka`, `@fontsource-variable/nunito` (self-hosted WOFF2)
- **Unused / Discrepancy**: `@huggingface/transformers` (`^3.4.0`) is listed in `package.json` but is **not imported anywhere in `src/`** and was `undefined` in `package-lock.json` (`--omit=optional` local install).

### Folder Structure (Top 2 Levels)
- Root: `.github/` (`workflows/`), `android/` (`app/`, `gradle/`), `dist/`, `docs/` (`audit-screenshots/`), `fastlane/`, `native/` (`android-widget/`, `ios-widget/`), `public/`, `resources/`, `src/`, `tests/` (`e2e/`, `unit/`)
- `src/`: `ai/`, `app/` (`globals.css`), `auth/`, `components/`, `copy/`, `data/`, `features/` (`archive`, `boards`, `calendar`, `chat`, `design`, `focus`, `me`, `plan`, `pro`, `search`, `security`, `settings`, `spaces`, `spin`, `tags`), `lib/`

### Route & Screen Inventory (`src/App.tsx`)
| Route | Component | Status | Notes |
|---|---|---|---|
| `/` | `ChatScreen` | Works | Eager-loaded; virtualized > 60 msgs |
| `/boards`, `/boards/:id` | `BoardsScreen`, `BoardView` | Works | Lazy-loaded; Board / List / Calendar modes |
| `/spaces`, `/spaces/:id` | `SpacesScreen`, `SpaceView` | Works | Lazy-loaded; Desk/Cork/Fridge/Wall/Canvas |
| `/plan`, `/focus`, `/spin` | `PlanScreen`, `FocusScreen`, `SpinScreen` | Works | Lazy-loaded |
| `/search`, `/calendar`, `/tags`, `/archive` | `SearchScreen`, `CalendarScreen`, `TagsScreen`, `ArchiveScreen` | Works | Lazy-loaded |
| `/me`, `/settings`, `/security` | `MeScreen`, `SettingsScreen`, `ProfileSecurityScreen` | Works | Lazy-loaded |
| `/pro` | `ProScreen` | Works | Gated by `VITE_ENABLE_PAYWALL`; local entitlement |
| `/design` | `DesignScreen` | Works | Dev-only (`import.meta.env.DEV`) |
| `*` | `NotFoundScreen` | Works | Fallback 404 |

### Bundle & Artifact Sizes
- **Total `dist/`**: `1.22 MB` (uncompressed, including self-hosted fonts & lazy chunks)
- **Initial route chunks (`vite build`)**: `index.js` `~184 KB` gzip + `motion.js` `~48 KB` gzip + `vendor.js` `~18 KB` gzip + `index.css` `~11 KB` gzip = **~261 KB gzip** (under 300 KB gzip).
- **Largest lazy chunks**: `SettingsScreen` `~28 KB` gzip, `dnd` `~14 KB` gzip, `SpaceView` `~6 KB` gzip, `BoardView` `~5 KB` gzip.
- **Bundled AI models**: `0 bytes` (uses deterministic rules + hashed vectors).
- **Android Debug APK (`pip-android-debug-apk` CI artifact)**: `17,048,118` bytes (`~16.3 MB`).
- **Cold-start time**: Not benchmarked on physical device; Playwright `Splash` enforces a `600 ms` minimum display (`AppShell.tsx` line 46).

---

## 2. How CHAT Works Today (End-to-End Trace)

### Composer (`src/features/chat/Composer.tsx`)
- **Buttons**:
  1. **Attach photo** (`ImagePlus`): opens hidden `<input type="file" accept="image/*" multiple>`, downscales via `downscaleImage()`.
  2. **Checklist mode** (`ListChecks`): toggles `listMode` (each newline becomes a checklist item).
  3. **Reminder** (`Bell`): opens `ReminderSheet` in picker mode (`onPick`) to attach a `remindAt` + `repeat`.
  4. **Send / Save** (`Send` / `Check`, shown when `hasContent`): calls `send()`. Long-press send is **Missing** (no silent/priority send options).
  5. **Dictate** (`Mic`, shown when empty): Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) dictation only—no audio recording or voice bubble.
- **States**: Empty (shows Mic), Typing (auto-grows textarea up to `140px`, shows smart suggestion chips above), Editing (`editing` prop pre-fills text/checklist), Replying (`replyTo` banner).
- **Keyboard & Safe Area**: `onFocus` sets `data-kb="1"` (hides `.navbar`, moves `.composer-wrap` to `calc(8px + var(--kb))`); `onBlur` waits `150ms` before clearing `data-kb` so tapping Send doesn't jump the layout mid-click. Uses `window.visualViewport` resize/scroll listeners.

### Send Pipeline (`Composer.tsx` → `store.ts` → `database.ts`)
- **Validation**: `text.trim()` or `images.length > 0`.
- **ID & Timestamps**: `uid()` → `uuidv7()` (RFC 9562 timestamp-ordered, `src/data/id.ts`); `nowIso()`.
- **Optimistic UI & Persistence**: `useApp.getState().add("messages", m)` updates Zustand state synchronously, then `persist()` calls `LocalDatabase.scheduleWrite()`, debounced `10ms` to IndexedDB (web) or `@capacitor-community/sqlite` (`JSON` snapshot in `schema_meta`, native).
- **Failure handling**: `LocalDatabase` catches IndexedDB errors and falls back to `localStorage`; there is no per-message error badge if both fail.

### Message Types & Rendering (`src/features/chat/Bubble.tsx`)
- **Supported**: `text` (with `Linkify` URLs), `checklist` (interactive `Checkbox` items updating `m.checklist`), `images` (inline `<img>` grid up to 4 previews), `pinned` badge, `replyTo` quote preview, linked `cardId` pill, linked `reminder` badge.
- **Missing**: `file` attachments (PDF/docs), `voice` audio playback bubble (type `"voice"` exists in `types.ts` but no recorder/renderer exists).

### Bubble Interactions (`Bubble.tsx`, `MessageMenu.tsx`)
- **Tap**: toggles selection when `selecting === true`; otherwise no-op.
- **Long-press (`480ms` pointer timer)** or **Right-click** or **Enter key**: opens `MessageMenu` (`Reply`, `Edit`, `Pin/Unpin`, `Copy`, `Convert to card`, `Add to board…`, `Reminder`, `Color`, `Share`, `Select`, `Archive`, `Delete`).
- **Swipe**: horizontal `motion.div` drag (`offset.x > 70` → Reply; `offset.x < -90` → Archive with Undo toast).
- **Multi-select**: floating dark pill toolbar (`ChatScreen.tsx`) with `Make one card`, `Make separate cards`, `Delete selected` (with Undo).

### List Behavior (`src/features/chat/ChatScreen.tsx`)
- **Virtualization**: `useWindowVirtualizer` (`@tanstack/react-virtual`) activates when `list.length > 60` (`estimateSize: 88`, `overscan: 10`). Below 60 messages, renders directly.
- **Date Separators**: `dayLabel()` + `MMM d` rendered between day boundaries.
- **Scroll & Jump-to-bottom**: `scrollIntoView` on new message/filter; floating `Latest` pill appears when scrolled > `240px` above bottom.
- **Performance with 5,000 messages**: Virtualizer is wired in code; **not benchmarked at 5,000 messages in this audit**.

### Search & Filter & Syntax Parsing
- **Filters**: `All`, `Photos`, `Lists`, `Reminders`, `Pinned` + `Tidy up` chip when `>= 3` loose notes.
- **In-chat search**: **Missing** (search lives on `/search`, not inline in Chat).
- **Syntax detected**: `#tags` (`extractTags` regex), URLs (`Linkify`), natural-language dates (`chrono-node` via `detectDate`), list lines/prefixes (`detectChecklist`). **Missing**: `[[wiki-links]]`, `/slash` commands.

### Chat Gaps / Rough Edges
1. No in-chat search bar (must navigate to `/search`).
2. `voice` message type in `types.ts` has no UI/recorder (Composer `Mic` is dictation-only, unsupported in Android WebView without Google Speech).
3. No file/document attachments.
4. `LocalDatabase.flush()` is not awaited on `add()`/`update()`, and `schema_meta` stores the entire DB as one JSON blob on native SQLite rather than normalized row writes.

---

## 3. How IMAGES and FILES Work Today

- **Capture / Import (`Composer.tsx`, `CardEditor.tsx`)**:
  - Works: `<input type="file" accept="image/*" multiple>` (library/file picker) and `onPaste` clipboard images in `CardEditor`.
  - Missing: no native `@capacitor/camera` integration, no iOS/Android Share Sheet receive extension, no non-image file picker.
- **Processing (`src/lib/utils.ts` → `downscaleImage`)**:
  - Scales image so `max(width, height) <= settings.imageMax` (default `1024px`) via `<canvas>` and exports `image/jpeg` at `0.78` quality as a **base64 data URL**.
  - Gaps: **No HEIC conversion** (relies on browser/WebView decoder), **no separate thumbnail generation**, **no explicit file-size cap** before decoding.
- **Storage**:
  - Base64 data URLs are stored **inline inside `Message.images[]` and `Card.images[]`** in the `DatabaseSnapshot` JSON (IndexedDB on web, `schema_meta` on native SQLite).
  - Included automatically in `.zip` backups (`data.json` / `data.enc`).
  - Orphan cleanup: none needed while inline, but **storing base64 in JSON bloats memory and snapshot serialization** as photo count grows.
- **Rendering**:
  - Grid (`grid-cols-2` / `grid-cols-3`) of `<img>` tags. **Missing**: no `loading="lazy"`, **no full-screen image lightbox/zoom/swipe viewer**, no file chips.
- **Edge cases**: Many large images will bloat `JSON.stringify(cache)` on every write and risk `localStorage`/IndexedDB quota errors.

---

## 4. Other Systems

| System | Status | How it works & Evidence | Gaps / Issues |
|---|---|---|---|
| **Cards & CardEditor** | Works | `src/components/CardEditor.tsx`: title, markdown + preview, color, tags, due/reminder, checklist + `ProgressRing`, images, board/column move, duplicate/archive/delete, related cards (`smart.ts`). | `CardEditor` cannot place a card directly into a `Space` (must add from Space view). |
| **Boards** | Works | `BoardsScreen.tsx`, `BoardView.tsx`: `@dnd-kit/core` drag-and-drop + `"Move to…"` accessible sheet, Board \| List \| Calendar views, 6 templates (`TEMPLATES`), WIP limits, filters (`Due soon`, `Has image`, `#tag`). | 300-card drag FPS not benchmarked. |
| **Spaces** | Works | `SpacesScreen.tsx`, `SpaceView.tsx`: Desk, Cork, Fridge, Wall templates; drag/rotate/scale stickies, emoji/Pip stickers, snap-to-grid, auto-arrange, PNG export (`html-to-image`), shake-to-shuffle (`devicemotion`). | No resize handles via pinch (toolbar buttons only). |
| **Canvas** | Works | `SpaceView.tsx` (`template === "canvas"`): pan/zoom, SVG link lines, auto-link suggestions, cluster auto-layout, lock toggle, fit-to-screen, PNG export. | **Missing** minimap and visual group containers (`kind: "group"` in `types.ts` has no group UI). |
| **Plan My Day** | Works | `PlanScreen.tsx`: morning priorities (from cards/free text), evening mood + gratitude + wrap-up confetti, streak & week counts. | — |
| **Focus** | Works | `FocusScreen.tsx`: timestamp-based (`localStorage` `pip-focus-run`) survives reload/background; WebAudio ambient sounds (`rain`, `waves`, `hum`). | — |
| **Spin** | Works | `SpinScreen.tsx`: SVG wheel, custom/card/tag options, CSS `4s` spin, confetti + "Start focus on this". | — |
| **Search** | Works | `SearchScreen.tsx`: Exact (substring) & Smart (cosine similarity) across messages, cards, boards; scope chips; recent searches (`localStorage`). | `sqliteSchema.ts` defines FTS5 tables, **but `SearchScreen` searches in-memory JS arrays**, not SQLite FTS5. |
| **Calendar & Reminders** | Works | `CalendarScreen.tsx`, `ReminderSheet.tsx`, `AppShell.tsx`: `MonthGrid`, snooze (`10m`/`1h`/`tomorrow`), repeat (`none`/`daily`/`weekly`/`monthly`), quiet hours, native `LocalNotifications` action listener. | Native `LocalNotifications.schedule()` is not called when creating a reminder (only `useReminderWatcher` 15s polling while app is open). |
| **Tags, Archive, Trash** | Works | `TagsScreen.tsx` (rename/color/merge), `ArchiveScreen.tsx` (restore, 30-day purge countdown, empty trash), `purgeExpiredTrash()` on load. | — |
| **Share Card Composer** | Works | `ShareSheet.tsx`: 4 styles (`Sticky`, `Paper`, `Pastel`, `Dark`), Pip sticker toggle, copy text, save PNG, native share sheet (`navigator.share`). | Does not use `@capacitor/share` directly for PNG files on Android (relies on `navigator.share` / `<a download>`). |
| **Me / Stats / Stickers** | Works | `MeScreen.tsx`: notes/cards/streak counts, 7-day `Bars` chart, 6 unlockable Pip stickers, 6 achievement badges. | — |
| **Onboarding & Tour** | Works | `Onboarding.tsx`, `AppShell.tsx`: 4 welcome slides, nickname/Pip/theme/chatter, 4 permission cards (with native Android `LocalNotifications` + `getUserMedia`), Smart toggle, `seedWelcome()`, 3-step `CoachTour` (replayable). | — |
| **Settings** | Works | `SettingsScreen.tsx`: 9 searchable groups; all toggles (`theme`, `mode`, `noteStyle`, `reduceMotion`, `livingSky`, `haptics`, `sounds`, `visualQuality`, `defaultColor`, `defaultBoardId`, `enterToSend`, `autoLinks`, `markdown`, `autoArchiveDays`, reminder times, 8 smart toggles) mutate live state. | `rate` button is a toast stub. |
| **Profile & Security** | Works | `profiles.ts`, `lockManager.ts`, `crypto.ts`, `secureStorage.ts`, `ProfileSecurityScreen.tsx`, `LockScreen.tsx`: isolated multi-profile DBs, PIN/passphrase (`hash-wasm` Argon2id + PBKDF2 fallback), `@aparajita/capacitor-biometric-auth`, `capacitor-secure-storage-plugin`, SQLCipher key storage, exponential backoff throttling, background/idle auto-lock, privacy curtain, 12-word recovery phrase, typed `ERASE` reset. | Native SQLite stores snapshot JSON in `schema_meta`; SQLCipher re-keying on `changePasscode` is not implemented (existing DB key is reused). |
| **Backup & Restore** | Works | `backup.ts`: `fflate` `.zip` with `manifest.json` (SHA-256 + `zod` validation), optional AES-256-GCM passphrase encryption (`data.enc`), dry-run preview, pre-restore auto-snapshot (`idb` `auto_snapshots`), rollback on failure, `@capacitor/filesystem` + `@capacitor/share` export. | Auto-snapshots list is stored in IndexedDB but has no UI viewer in Settings to restore a specific auto-snapshot. |
| **Widgets & Share Ext** | Partial | `native/ios-widget/PipWidget.swift` (WidgetKit), `android/.../PipWidgetProvider.java` (AppWidget), `src/lib/widgets.ts` (`syncWidgetSnapshot`). | **Bug**: `syncWidgetSnapshot()` is defined in `widgets.ts` **but never called from `store.ts` or `AppShell.tsx`**, so widget snapshot stays empty. **Missing**: iOS/Android Share Extension (receiving shares from other apps). |
| **In-App Updater** | Works | `AppUpdaterPlugin.java`, `src/lib/updater.ts`, `UpdaterSheet.tsx`: checks `update.json` / GitHub Releases on tap, downloads APK with progress %, verifies SHA-256, launches `FileProvider` installer. | Android-only (by design). |

---

## 5. Current AI/NLP Inventory

- **Execution**: Synchronous on main thread in `src/lib/smart.ts`. `src/ai/aiWorker.ts` exists as a Web Worker shell (`prepare`, `embed`, `cancel`, `clear`) **but is not wired to `Composer` or `SearchScreen`**.
- **Technique**:
  - `embed(text)`: 256-dim deterministic FNV-1a hashed bag-of-words + character-trigram vector, L2-normalized (`src/lib/smart.ts` lines 14–49).
  - `chrono-node` (`2.10.3`) for natural-language date parsing (`forwardDate: true`).
  - Regex/line heuristics for checklists (`detectChecklist`).
- **Bundled / Downloaded Models**: None (`0 bytes`). Works 100% offline.
- **Features & Status**:
  1. **Date chips** (`detectDate`): Works (`chrono-node`).
  2. **Smart search** (`smartRank`, `min = 0.25`): Works (cosine over 256-d vectors).
  3. **Tag suggestions** (`suggestTag`, `s > 0.35`, top-5 neighbours): Works, explains `"similar to N notes tagged #x"`.
  4. **Checklist detection** (`detectChecklist`, `>= 2` short lines or `"buy/get/... + 3+ commas"`): Works.
  5. **Duplicate warnings** (`findDuplicate`, `s > 0.86`): Works.
  6. **Related notes** (`related`, `min = 0.35`, limit `3`): Works.
  7. **Canvas auto-link** (`suggestCanvasLinks`, `min = 0.35`): Works.
  8. **Tidy up clustering** (`cluster`, `threshold = 0.38`, `clusterTitle`): Works.
  9. **Title extraction** (`titleOf`): Works.
  10. **Day priority suggestions** (`suggestDayPriorities`): Exists in `smart.ts`, **not wired into `PlanScreen.tsx`**.
- **Sample Input/Output (verified in `tests/unit/ai.test.ts` & `smart.ts` logic)**:
  - `"call mum tomorrow at 5pm"` → `detectDate` returns tomorrow `17:00`, label `"tomorrow at 5pm"`.
  - `"- eggs\n- bread\n- butter"` → `detectChecklist` returns `["eggs", "bread", "butter"]`.
  - `"buy almond milk"` against `["buy oat milk" (#shopping)]` → `suggestTag` returns `{ tag: "shopping", count: 1 }`.
  - Synonym limitation: because `embed()` is lexical (word + trigram hashes), `"doctor appointment"` vs `"dentist visit"` has near-zero cosine similarity unless words/trigrams overlap.
- **Dead / Unnecessary**:
  - `@huggingface/transformers` in `package.json` is completely unused and should be removed.
  - `src/ai/aiWorker.ts` is unused at runtime.

---

## 6. Design System & UX Status

- **Tokens (`src/app/globals.css`)**: Centralized CSS custom properties for light/dark, 5 themes (`sunny`, `mint`, `blush`, `sky`, `midnight`), 8 colors (`none`, `butter`, `blush`, `mint`, `sky`, `lilac`, `peach`, `lime`) + `-deep` contrast variants, `--dur-fast` (`150ms`), `--dur-base` (`250ms`), `--shadow`.
- **Hard-coded values outside tokens**:
  - **Hex colors**: SVG illustration fills in `Pip.tsx` (`#111111`, `#ff8aa0`, `#5aa9ff`, `#fff`), `Sky.tsx` (`#2b2a52`, `#ffcfb0`, `#bfe0ff`, `#ffd84d`, `#fff`), `ShareSheet.tsx` (`#111`, `#17150f`), `stats.ts` confetti palette, and `color="#111"` prop on `ProgressRing` in `BoardsScreen`/`FocusScreen`/`UpdaterSheet`.
  - **Radii**: ~40+ Tailwind arbitrary `rounded-[20px]`/`rounded-[24px]`/`rounded-[28px]`/`rounded-[36px]` classes across screens instead of `--radius-*` token classes.
  - **Durations**: CSS keyframe durations (`5s`, `4s`, `60s`, `1.2s`, `3s`, `9s`, `1.4s`) and `0.15s`/`0.2s`/`0.25s` transitions in `globals.css` rather than `var(--dur-*)`.
- **Mascot, Sky, Motion, Quality**:
  - `Pip.tsx`: 8 moods, 5 colors, 4 accessories, idle blink/breathe, pointer eye-follow, `IntersectionObserver` off-screen pause, 5-tap tickle Easter egg.
  - `Sky.tsx`: time-of-day gradient, sun/moon arc, clouds, birds, stars, shooting star, seasonal `<use>` icons, shared 1-minute clock.
  - `AppShell.tsx`: `LazyMotion` (`domAnimation`), `sonner` toast restyle, `measureStartupQuality` (`Auto`/`High`/`Balanced`/`Lite`), background `data-paused="1"`, reduced-motion (`prefers-reduced-motion` + `data-motion="reduced"`), WebAudio synth (`sound.ts`, off by default).
- **Accessibility**:
  - `@axe-core/playwright` passed with **0 violations** on `/`, `/boards`, `/spaces`, `/me`, `/settings`, `/security` in CI (`color-contrast` rule was disabled in `pip.spec.ts` line 128 — contrast itself was not audited by Axe).
  - Drag alternative `"Move to…"` exists on every board card.

---

## 7. Performance & Reliability

- **Checks Run Now (Windows host)**:
  - `npm run typecheck`: **Pass** (`exit 0`, 0 errors).
  - `npm run lint`: **Pass** (`exit 0`, 0 errors, 0 warnings).
  - `npx cap sync`: **Pass** (`exit 0`, `0.423s`, 8 Android plugins synced).
  - `npm audit --omit=dev`: **1 high** (`zod < 4.6.6`, GHSA-mrhx-c7xc-m3w5).
  - `vitest` / `vite build` / `playwright` locally: blocked on this Windows host only because `--omit=optional` pruned `@rollup/rollup-win32-x64-msvc`; **on GitHub Actions (`b9de190`, `ubuntu-latest`), `npm ci --legacy-peer-deps`, `test:coverage`, `vite build`, `test:e2e` (`pip.spec.ts` + `visual.spec.ts`), and `gradlew assembleDebug` all passed (`success`)**.
- **Hotspots & Data-Loss Risks**:
  1. **Single-blob persistence (`LocalDatabase`)**: Every mutation serializes the entire `DatabaseSnapshot` (including base64 images!) and writes it as one IndexedDB value or one `schema_meta` SQLite row. With many photos or 5,000 messages, write latency and OOM risk grow linearly.
  2. **10ms debounce on `scheduleWrite`**: Fast app kill/reload within 10ms of a write can lose the latest edit (`beforeunload`/`pagehide` flush is missing).
  3. **Native SQLite `schema_meta` vs FTS5**: `sqliteSchema.ts` creates `messages`, `cards`, `messages_fts`, `cards_fts` tables, **but `NativeSqliteDriver` only reads/writes `snapshot_json` in `schema_meta`**—the normalized tables and FTS5 triggers are never populated!
  4. **In-memory `smart.ts` `cache`**: `vecFor()` caches vectors unboundedly in a module-level `Map` without LRU eviction.

---

## 8. Missing or Weak Features (by Category)

| Category | Gap / Weakness | Effort | Size Cost | Risk |
|---|---|---|---|---|
| **Capture** | Android/iOS Share Extension (receive shared text/images from other apps) | L | ~5 KB | Medium (native config) |
| **Capture** | Clipboard paste / "Paste from clipboard" quick chip | S | < 1 KB | Low |
| **Composer** | File/PDF attachments & inline preview | M | ~2 KB | Medium (storage bloat) |
| **Composer** | `[[wiki-links]]` & `/slash` commands | M | ~2 KB | Low |
| **Media** | Full-screen image lightbox (zoom/swipe/delete) | M | ~2 KB | Low |
| **Media** | Store photos as files/Blobs (`@capacitor/filesystem` / IDB Blob store) instead of inline base64 | M | ~2 KB | High (migration needed) |
| **Search** | In-chat search bar + true SQLite FTS5 queries | M | 0 B | Low |
| **Reminders** | Native `LocalNotifications.schedule()` on create/edit/delete (currently only polls when app open) | M | 0 B | Medium |
| **Widgets** | Call `syncWidgetSnapshot()` on store mutations (currently dead code) | S | 0 B | Low |
| **Canvas** | Minimap & visual group containers (`kind: "group"`) | M | ~2 KB | Low |
| **Export** | CSV / PDF print export (only `.zip` & `.md` exist) | S | ~1 KB | Low |
| **Backups** | UI to view/restore `auto_snapshots` in Settings | S | < 1 KB | Low |
| **Security** | Re-encrypt SQLite DB key on `changePasscode` | S | 0 B | Medium |
| **Accessibility** | Run Axe **with `color-contrast` enabled** across all 5 themes × light/dark | S | 0 B | Low |

---

## 9. Lightweight AI Opportunities (No Big Models)

1. **BM25 + Fuzzy Search (`minisearch`, ~7 KB gzip)**: Replace substring `exact()` in `SearchScreen` and add typo-tolerant in-chat search (`< 5 ms` on 5,000 notes; degrades to substring).
2. **Wire `suggestDayPriorities` into `PlanScreen`**: Already implemented in `smart.ts` (`0 B` added, `< 1 ms`), surfaces overdue/pinned items in Plan My Day.
3. **Wire `aiWorker.ts` for batch indexing**: Move `smartRank` / `cluster` / `reindexVectors` off the main thread for > 500 notes (`0 B` added).
4. **SimHash / MinHash near-duplicate fingerprinting**: O(1) hamming-distance duplicate check for 5,000+ notes instead of O(N) cosine scan (`~1 KB`, `< 2 ms`).
5. **Rule-based Mood & Weekly Reflection Insights**: Deterministic keyword/sentiment + completion stats summary in `PlanScreen` / `MeScreen` (`~1 KB`, `< 1 ms`, zero false claims).

---

## 10. Prioritized Recommendations

### Top 15 Improvements (Impact vs Effort vs Size)
1. **Wire `syncWidgetSnapshot()` on store writes** (S, `0 B`) — makes existing iOS/Android widgets actually update.
2. **Schedule/cancel native `LocalNotifications` on reminder CRUD** (M, `0 B`) — makes reminders fire when the app is closed.
3. **Remove unused `@huggingface/transformers` from `package.json`** (S, saves install time & transitive `sharp`/`tar` advisories).
4. **Wire `suggestDayPriorities` into `PlanScreen`** (S, `0 B`) — activates already-built AI feature.
5. **Move media from inline base64 to Blob/Filesystem + thumbnails** (M, `~2 KB`) — prevents JSON snapshot bloat and OOM.
6. **Add `pagehide`/`visibilitychange` flush in `LocalDatabase`** (S, `0 B`) — closes 10ms write-loss window.
7. **Normalize SQLite writes or populate FTS5 tables on native** (M, `0 B`) — avoids full-DB JSON serialization per keystroke and activates FTS5.
8. **Add full-screen image lightbox** (M, `~2 KB`) — expected in any notes/chat app with photos.
9. **Add `minisearch` for typo-tolerant in-chat & global search** (S, `~7 KB`) — big UX upgrade over exact substring.
10. **Add Auto-Snapshots restore UI in Settings → Backup** (S, `< 1 KB`) — surfaces existing `listAutoSnapshots()`.
11. **Enable `color-contrast` in Axe E2E tests** (S, `0 B`) — verifies AA contrast across all 5 themes.
12. **Add `[[note]]` wiki-links & `/command` palette in Composer** (M, `~2 KB`) — faster keyboard/power-user capture.
13. **Add Canvas minimap & group boxes** (M, `~2 KB`) — completes Canvas feature set.
14. **Add Android Share Intent receiver** (L, `~5 KB`) — capture text/images directly from other apps.
15. **Add `knip` / `depcheck` to CI** (S, `0 B`) — prevents future dead dependencies/exports.

### Top 10 Bugs / Risks to Fix First
1. **Widgets never receive data**: `syncWidgetSnapshot()` in `src/lib/widgets.ts` is never called.
2. **Reminders don't fire when Android/iOS app is closed**: `LocalNotifications.schedule()` is never called; only 15s JS polling runs while open.
3. **Native SQLite writes entire DB as one JSON string**: `NativeSqliteDriver` bypasses normalized tables & FTS5 triggers in `sqliteSchema.ts`.
4. **10ms debounce data-loss window**: no `pagehide`/`beforeunload` `flush()` on web.
5. **Inline base64 images in JSON**: degrades performance and risks storage quota eviction with many photos.
6. **Unused `@huggingface/transformers` in `package.json`**: causes `npm audit` noise and unnecessary dependency weight.
7. **Axe `color-contrast` disabled in `pip.spec.ts`**: theme contrast regressions could slip through CI.
8. **`zod` < 4.6.6 high-severity advisory** (`npm audit`).
9. **Re-keying SQLCipher DB on `changePasscode`** is not implemented (key stays static).
10. **No full-screen image viewer** when tapping attached photos.

### Recommended Removals (Size / Complexity)
- Remove `@huggingface/transformers` from `package.json`.
- Remove unused `src/ai/aiWorker.ts` if keeping synchronous deterministic `smart.ts`, or wire it properly for > 500 notes.

---

## 11. Appendix

### Commands Executed (Read-Only)
- `npm run typecheck`: `0` (`0` errors)
- `npm run lint`: `0` (`0` errors, `0` warnings)
- `npx cap sync`: `0` (`0.423s`, 8 Android plugins)
- `npm audit --omit=dev`: `1` high (`zod < 4.6.6`)
- `dist/` total: `1.22 MB` (`index.js` `~184 KB` gzip, `motion.js` `~48 KB` gzip, `vendor.js` `~18 KB` gzip, `index.css` `~11 KB` gzip)
- GitHub Actions on `b9de190`: `CI` (`49756208799`) `success`, `Android Beta` (`49756208694`) `success`.

### Could Not Verify Locally
- **Physical Android / iOS device runtime**: No USB device, Android SDK, or macOS/Xcode on this Windows host.
- **5,000-message scroll & 300-card board FPS**: Virtualizer and `dnd-kit` are verified in code; large-dataset FPS was not benchmarked in this read-only pass.


---

## V2.0.0 Patch Status (2026-12-16)
All Phases 1–6 implemented and verified:
- **Phase 1 (Data Safety)**: `flush()` on `visibilitychange`/`pagehide`/Capacitor `appStateChange`; normalized SQLite v4 + FTS5; `media://` file/IDB blob store + 320 px thumbnails + idempotent migration; LRU `vecFor` cache; migration/backup/orphan tests.
- **Phase 2 (Wire What Exists)**: `syncWidgetSnapshot` debounced + on pause; `@capacitor/local-notifications` schedule/cancel/reconcile; `suggestDayPriorities` in `PlanScreen`; Auto-snapshots Restore/Delete UI in `SettingsScreen`; SQLCipher `rekeyNativeDb` on `changePasscode`; removed fake "Rate Pip" stub.
- **Phase 3 (Chat & Media)**: Removed mic/Web Speech/`voice` type/`getUserMedia` audio card; added `+` attach grid (`@capacitor/camera`, Photos, File, Checklist, Reminder), long-press Send menu, clipboard chip, `/slash` commands, `[[wiki-links]]` + backlinks, `Lightbox`, `MediaImage` lazy loading, in-chat search bar, and Inbox zero view.
- **Phase 4 (Lightweight AI)**: Added `minisearch`, suffix stemmer + concept lexicon (`src/lib/lexicon.ts`), `chrono-node` NL search filter chips, "Remember this?" + weekly reflection in `MeScreen`, worker offload for >500 notes, and removed `@huggingface/transformers`.
- **Phase 5 (Quality & Version Bump)**: Enabled Axe `color-contrast` across all 5 themes × light/dark, added `knip` & 5,000-message search benchmark (`tests/unit/bench.test.ts`), upgraded `zod` to `4.6.7` (0 production vulnerabilities), and bumped version to `2.0.0` (`versionCode 2`).
- **Phase 6 (Optional)**: Canvas mini-map verified (`SpaceView.tsx`), CSV + printable PDF export (`SettingsScreen.tsx`), Android `ACTION_SEND` share receiver (`AndroidManifest.xml` + `MainActivity.java`), iOS Share Extension steps documented in `docs/ARCHITECTURE.md`.
