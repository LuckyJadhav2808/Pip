# Motion & Visual Contract Checklist

All motion in Pip uses shared tokens in `src/lib/motion.ts` (`SPRING_SNAPPY`, `SPRING_SHEET`, `EASE_SMOOTH`, `DURATION_FAST`, `DURATION_BASE`) and `src/app/globals.css` (`--dur-fast`, `--dur-base`), wrapped in `LazyMotion` (`domAnimation`). Only `transform` and `opacity` are animated for loops.

## Global Controls & Battery Guards
- **Off-screen pause**: `Pip` and `Sky` use `IntersectionObserver` (`data-offscreen="true"`) to pause CSS keyframes and pointer listeners when scrolled out of view.
- **Background pause**: `AppShell` sets `data-paused="1"` on `document.documentElement` when `document.visibilityState === "hidden"`.
- **Reduced motion**: Respects both OS `prefers-reduced-motion: reduce` and the in-app `reduceMotion` toggle (`data-motion="reduced"` + `<MotionConfig reducedMotion="always">`), rendering crisp static states.
- **Adaptive quality (`Auto` / `High` / `Balanced` / `Lite`)**: `measureStartupQuality()` samples startup frame rate and steps down to `balanced` (< 54 fps) or `lite` (< 44 fps or `saveData`). `lite` disables `backdrop-filter`, simplifies `--shadow`, and scales confetti (`30` vs `60` vs `90`) and sky elements without altering colors or layout.

## Per-Screen Motion Checklist
| Screen | Animations & Micro-interactions | Reduced-motion behavior |
|---|---|---|
| **Splash & Onboarding** | Pip pop-in, `AnimatePresence` slide transitions, card swipe tilt | Instant crossfade, static Pip |
| **Chat (`/`)** | `Sky` sun/moon arc, drifting clouds, twinkling stars, shooting star, flapping birds; `Pip` idle blink/breathe + pointer eye-follow; bubble swipe-to-reply/archive; toast pop; `Message -> Card` spring morph | Static sky & Pip; instant sheet/toast |
| **Card Editor** | Bottom `Sheet` spring (`SPRING_SHEET`), checklist `ProgressRing` & checkbox pop | Instant open/close |
| **Boards (`/boards`, `/boards/:id`)** | `dnd-kit` card drag & overlay, column drop, completion confetti | Instant reorder, no confetti |
| **Spaces & Canvas (`/spaces/:id`)** | Drag/rotate/resize stickies, pan/zoom, shake-to-shuffle Easter egg (`devicemotion`) | Instant snap/arrange |
| **Plan, Focus, Spin (`/plan`, `/focus`, `/spin`)** | `Focus` circular `ProgressRing` countdown, `Spin` wheel deceleration (`cubic-bezier(.12,.7,.1,1)`), `Plan` wrap-up confetti | Instant state update |
| **Me (`/me`)** | `Pip` avatar, sticker shelf equip ring, `Bars` weekly chart | Static Pip |
| **Settings & Security** | `Segmented` `layoutId` thumb slide, `Toggle` spring thumb, `UpdaterSheet` `ProgressRing` | Instant thumb switch |
