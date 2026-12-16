# Design System

Tokens live in `src/app/globals.css`. No hard-coded hex colors are used outside token definitions.

## Palettes & Themes
- **5 Themes**: `sunny`, `mint`, `blush`, `sky`, `midnight`
- **Modes**: `system`, `light`, `dark`
- **Note Styles**: `classic`, `sticky`
- **8 Sticky Colors (AA contrast)**: `none`, `butter`, `blush`, `mint`, `sky`, `lilac`, `peach`, `lime` with `-deep` text variants.

## Typography
Self-hosted via `@fontsource-variable/fredoka` (display) and `@fontsource-variable/nunito` (body):
- `.h-display` (32px), `.h1` (26px), `.h2` (20px), body (16px), `.caption` (13px), `.overline` (11px), `.numeral` (52px).

## Components (`src/components/ui.tsx`)
- Buttons: Primary (ink pill + butter arrow badge), Secondary, Soft, Danger, IconButton, FAB, Link button
- Controls: `Chip`, `Segmented`, `Toggle`, `Checkbox`, `Slider`, `ColorPicker`, `ProgressRing`, `ScallopedDivider`
- Navigation: Floating dark pill bottom bar with center FAB, slide-out `Drawer`, blurred sticky `PageHeader`
- Feedback: Restyled `sonner` toasts with Undo actions positioned above the bottom bar
- Mascot: `Pip` SVG with 8 moods, 5 colors, 4 accessories, idle animation, and `prefers-reduced-motion` support
- Dev Style Guide: `/design` (available in development builds)
