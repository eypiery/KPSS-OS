# KPSS-OS Token Contract (`tokens.md`)

Quick reference for `FP-D1`..`FP-D6` screen-group slices. Never invent raw hex colors in route components; consume these CSS variables or Tailwind semantic classes (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `text-success`, `text-warning`, `text-danger`, etc.).

## 1. Layout & Container Utilities (`globals.css`)
- `.app-page` — standard max-width `1440px` page container with responsive padding (`2rem` desktop, `1.25rem 1rem 6rem` mobile).
- `.app-page-heading` — `h1` page title styled with `--font-heading`, balanced line wrapping (`2.25rem` desktop, `1.875rem` mobile).
- `.app-eyebrow` — section-accented `12px` label (`color: var(--section-accent)`).
- `.app-surface` — elevated solid surface (`background: var(--app-surface)` with `--app-shadow`).
- `.app-section-line` — `2px` section rule using `--section-accent`.
- `.notes-workspace` — wide `1440px` study-notes canvas with `clamp(1rem, 2.2vw, 2.5rem)` gutter.
- `.skeleton` — reduced-motion-safe loading shimmer placeholder.
- `.link-action` — accessible inline action link/button with focus-visible ring.
- `.select-native` — native `<select>` styled to match `<Input>` height (`h-10 md:h-9`), border (`border-input`), and focus ring.

## 2. Semantic CSS Custom Properties
- Surfaces: `--background`, `--app-canvas`, `--app-surface`, `--app-surface-strong`, `--app-surface-subtle`, `--app-surface-selected`, `--app-hover`, `--card`, `--popover`, `--sidebar`, `--muted`, `--secondary`, `--accent`
- Inks: `--foreground`, `--card-foreground`, `--popover-foreground`, `--sidebar-foreground`, `--muted-foreground`, `--secondary-foreground`, `--accent-foreground`, `--primary-foreground`, `--destructive-foreground`, `--app-ink-soft`
- Actions & Borders: `--primary`, `--ring`, `--border`, `--input`, `--app-line`, `--app-soft-line`, `--section-accent`, `--section-accent-2`
- Status: `--success`, `--warning`, `--danger`, `--destructive`, `--info`
- Charts (Recharts): `--chart-1` (`blue`), `--chart-2` (`emerald`), `--chart-3` (`amber`), `--chart-4` (`coral`), `--chart-5` (`indigo`)
- Motion: `--motion-duration-fast` (`120ms`), `--motion-duration-base` (`200ms`), `--motion-duration-slow` (`360ms`), `--ease-premium`
- Elevation / Z-Index: `--app-shadow`, `--app-shadow-deep`, `--focus-ring`, `--z-base` (`0`), `--z-sticky` (`20`), `--z-header` (`30`), `--z-overlay` (`40`), `--z-modal` (`50`), `--z-toast` (`60`)

## 3. Recharts Theme Guidance
- Gridlines: `stroke="var(--app-soft-line)"`
- Axis labels/ticks: `fill="var(--muted-foreground)"`, `fontSize={12}`
- Tooltip surface: `backgroundColor: "var(--popover)"`, `borderColor: "var(--app-line)"`, `color: "var(--popover-foreground)"`
- Series colors: `var(--chart-1)` through `var(--chart-5)`
