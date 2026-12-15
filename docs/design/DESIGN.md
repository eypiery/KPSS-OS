# KPSS-OS Design System (`DESIGN.md`)

**Mode:** B — Product / SaaS / App Learner Experience
**Direction:** *Calm Focus Atelier* (Sakin Çalışma Masası)
**Language & Locale:** Turkish (`lang="tr"`), full `latin-ext` glyph support (`ı İ ğ Ğ ş Ş ç Ç ö Ö ü Ü`)
**Scope:** System-wide tokens, typography, surfaces, elevation, motion, accessibility, and 15 UI + Shell primitives consumed across all 32 learner routes (`FP-D1`..`FP-D6`).

---

## 1. Visual Concept & Brand Character

KPSS-OS is a personal exam-preparation operating system where learners spend 2–6 hours daily reading study notes, logging daily questions, reviewing spaced-repetition queues, inspecting mock-exam nets, and conversing with an AI coach.

- **Metaphor:** A quiet, well-lit study desk — warm paper-limestone surfaces by day (`#f4f5f3` / `#ffffff`) and low-glare matte slate surfaces by night (`#070a0f` / `#10151d`), anchored by a disciplined warm-amber study lamp accent (`#9a5b06` light / `#f2b84b` dark).
- **Information Rhythm:** High signal-to-noise ratio. Typography, spacing, and hairline borders establish hierarchy without nested glass cards, gradient blobs, or decorative motion.
- **Section Orientation:** Twelve functional sections (`dashboard`, `koc`, `daily`, `program`, `review`, `mistakes`, `exams`, `notes`, `analysis`, `social`, `play`, `settings`) shift `--section-accent` subtly along a cohesive spectrum while keeping all structural surfaces, spacing, and typography unified.

---

## 2. Typography (`D-FP-6`)

### Font Selection (`next/font/google` only)
Why not Geist everywhere? Keeping a single neutral sans everywhere flattens hierarchy between navigation/prose and structural headings/metrics. We pair **Plus Jakarta Sans** for display/headings with **Geist** for UI/body reading and **Geist Mono** for telemetry/timers:

| Role | Font Family | CSS Variable | Subsets | Usage |
|---|---|---|---|---|
| Display / Heading (`--font-heading`) | `Plus_Jakarta_Sans` | `--font-display` | `latin`, `latin-ext` | Page `h1`, section `h2`, card/dialog/sheet titles, hero metrics |
| Body / UI (`--font-sans`) | `Geist` | `--font-geist-sans` | `latin`, `latin-ext` | Forms, tables, chat streams, study notes, navigation, buttons |
| Mono / Telemetry (`--font-mono`) | `Geist_Mono` | `--font-geist-mono` | `latin`, `latin-ext` | Exam countdown `HH:MM:SS`, keyboard shortcuts (`⌘K`), IDs/codes |

### Turkish Glyph & Numeric Policy
- All three `next/font/google` declarations MUST include `"latin-ext"` so `ı, İ, ğ, Ğ, ş, Ş, ç, Ç, ö, Ö, ü, Ü` never fall back to system fonts.
- All scores, net counts, question totals, percentages, and timers MUST use `font-variant-numeric: tabular-nums` (`tabular-nums`).

### Type Scale
- **Hero Display (`.home-hero h1`):** `clamp(3rem, 7vw, 6.8rem)` / line-height `0.96` / weight `680` / `--font-heading`
- **Page Heading (`.app-page-heading`):** `2.25rem` desktop (`1.875rem` mobile) / line-height `1.1` / weight `650` / `--font-heading`
- **Section Heading (`h2`):** `clamp(1.8rem, 3vw, 3rem)` / line-height `1.08` / weight `650` / `--font-heading`
- **Card / Dialog Title:** `1rem` (`16px`) / line-height `1.375` / weight `600` / `--font-heading`
- **Body Reading:** `1rem` (`16px`) / line-height `1.6` / max measure `65ch–75ch`
- **Dense Control / Table:** `0.875rem` (`14px`) desktop, `1rem` (`16px`) mobile inputs (prevents iOS zoom)
- **Eyebrow / Caption:** `0.75rem` (`12px`) / line-height `1.35` / weight `600`

---

## 3. Color Tokens (Light & Dark)

All tokens live in `src/app/globals.css` inside `:root` (light) and `.dark` (dark), mapped to Tailwind via `@theme inline`.

### Surface & Ink Tokens
| Token | Light (`:root`) | Dark (`.dark`) | Role |
|---|---|---|---|
| `--background` | `#f7f8fa` | `#070a0f` | Root document background |
| `--foreground` | `#151a22` | `#f5f7fb` | Primary body & heading ink |
| `--app-canvas` | `#f4f5f3` | `#070a0f` | Solid workspace canvas (no gradient behind text) |
| `--app-surface` | `#ffffff` | `#10151d` | Elevated panel / tab bar surface |
| `--app-surface-strong` | `#f8f9fb` | `#151b24` | High-emphasis container |
| `--app-surface-subtle` | `#e9edf2` | `#0c1118` | Recessed input / inset well |
| `--app-surface-selected` | `#e2e7ef` | `#1a2230` | Active/selected row surface |
| `--app-hover` | `#e8ecf2` | `#171e28` | Pointer hover surface |
| `--card` | `#ffffff` | `#10151d` | Card surface |
| `--card-foreground` | `#151a22` | `#fafafa` | Card ink |
| `--popover` | `#ffffff` | `#111720` | Dialog, Sheet, Popover, CommandPalette |
| `--popover-foreground` | `#151a22` | `#fafafa` | Popover ink |
| `--sidebar` | `#e9edf2` | `#090d13` | Solid desktop sidebar surface |
| `--sidebar-foreground` | `#151a22` | `#fafafa` | Sidebar ink |
| `--muted` | `#f4f4f5` | `#171e28` | Muted track / pill fill |
| `--muted-foreground` | `#525b68` | `#98a3b2` | Secondary text, labels, metadata |
| `--secondary` | `#f4f4f5` | `#171e28` | Secondary button fill |
| `--secondary-foreground` | `#18181b` | `#fafafa` | Secondary button ink |
| `--accent` | `#f4f4f5` | `#1b2430` | Interactive highlight fill |
| `--accent-foreground` | `#18181b` | `#fafafa` | Interactive highlight ink |

### Interactive, Semantic & Border Tokens
| Token | Light (`:root`) | Dark (`.dark`) | Role |
|---|---|---|---|
| `--primary` | `#9a5b06` | `#f2b84b` | Primary action fill / focus accent (overridden per section inside `.app-frame`) |
| `--primary-foreground` | `#fafafa` | `#070a0f` | Text/icon on `--primary` |
| `--destructive` | `#be123c` | `#fb7185` | Destructive text / outline / danger alert |
| `--destructive-foreground` | `#fafafa` | `#070a0f` | Solid destructive CTA ink |
| `--success` | `#047857` | `#34d399` | Completed / positive net delta |
| `--warning` | `#a14a07` | `#fbbf24` | Due review / caution state |
| `--danger` | `#be123c` | `#fb7185` | Error / streak risk |
| `--info` | `#1d4ed8` | `#60a5fa` | Informational callout / neutral tip |
| `--border` | `#cfd6df` | `#28313d` | Passive structural divider |
| `--input` | `#7f8896` | `#647080` | Active form control border (≥ 3:1 UI contrast) |
| `--ring` | `#9a5b06` | `#f2b84b` | Focus-visible outline & ring color (follows `--section-accent` inside `.app-frame`) |
| `--app-line` | `#cfd6df` | `#28313d` | Shell & grid hairline |
| `--app-soft-line` | `#e1e6ec` | `#1b232d` | Subtle inner divider |
| `--app-ink-soft` | `#525b68` | `#98a3b2` | Soft ink alias |

### Section Spectrum Accents (`--spectrum-*`)
| Token | Light (`:root`) | Dark (`.dark`) | Sections |
|---|---|---|---|
| `--spectrum-amber` | `#9a5b06` | `#f2b84b` | `koc`, `daily` |
| `--spectrum-cyan` | `#0e6f80` | `#62d4e2` | `review` |
| `--spectrum-indigo` | `#4b46b5` | `#a5a2ff` | `program`, `analysis` |
| `--spectrum-coral` | `#b43c35` | `#ff8a80` | `mistakes` |
| `--spectrum-emerald` | `#0e6e52` | `#55d69b` | `notes` |
| `--spectrum-blue` | `#255c94` | `#69a7ff` | `exams` |
| `--spectrum-community` | `#2b5eb3` | `#7fb0ff` | `social` |
| `--spectrum-play` | `#5a6b0d` | `#d6ec63` | `play` |
| `--spectrum-home` | `#4c5767` | `#9aa6b6` | `dashboard`, `settings` |

### Recharts Palette (`--chart-1` .. `--chart-5`)
- `--chart-1`: `var(--spectrum-blue)`
- `--chart-2`: `var(--spectrum-emerald)`
- `--chart-3`: `var(--spectrum-amber)`
- `--chart-4`: `var(--spectrum-coral)`
- `--chart-5`: `var(--spectrum-indigo)`

---

## 4. Contrast & `D-FP-9` Compliance Rules

1. **Text Contrast:** Body text ≥ **4.5:1**; large text (≥ 24px or ≥ 18.66px bold) and interactive UI controls/borders ≥ **3.0:1**.
2. **Opaque Ancestor Rule:** Under `D-FP-9`, the contrast checker walks ancestors until it meets an opaque solid `background-color` with `background-image: none`, `opacity: 1`, and `backdrop-filter: none`. Therefore:
   - `.app-main`, `TopBar`, `DesktopSidebar`, `MobileTabBar`, `.auth-world`, `Card`, and `Popover`/`Dialog`/`Sheet` surfaces MUST remain **opaque solid** with `background-image: none` and `backdrop-filter: none`.
   - `backdrop-blur` is allowed ONLY on full-screen modal dismissal backdrops (`DialogOverlay`, `SheetOverlay`, `CommandPalette` backdrop).
   - Never rely on color alone for semantic meaning; pair `--success` / `--warning` / `--danger` / `--info` with labels, icons, or numeric signs.

---

## 5. Spacing, Radius, Elevation & Z-Index

- **Spacing Scale:** 4px (`0.25rem`) grid — standard page padding `2rem` desktop (`1.25rem 1rem 6rem` mobile); card internal padding `--spacing(4)` (`1rem`, `sm` `--spacing(3)`).
- **Max Widths:** `.app-page` = `1440px`; `.notes-workspace` = `1440px` with `clamp(1rem, 2.2vw, 2.5rem)` gutter; prose columns `65ch–75ch`.
- **Radius (`--radius: 0.625rem`):**
  - `--radius-sm`: `calc(var(--radius) * 0.6)` (`6px` — badges/tags/kbd)
  - `--radius-md`: `calc(var(--radius) * 0.8)` (`8px` — tabs/inner items)
  - `--radius-lg`: `var(--radius)` (`10px` — buttons, inputs, selects)
  - `--radius-xl`: `calc(var(--radius) * 1.4)` (`14px` — cards, dialogs, command palette)
- **Shadows:** `--app-shadow` and `--app-shadow-deep` reserved for floating overlays (`Popover`, `Dialog`, `Sheet`, `DesktopFab`). Restrained flat hairline rings (`ring-1 ring-[var(--app-soft-line)]`) for in-flow cards.
- **Z-Index Scale:**
  - `--z-base: 0`
  - `--z-sticky: 20` (`DesktopSidebar`)
  - `--z-header: 30` (`TopBar`, `DesktopFab`, `MobileTabBar`)
  - `--z-overlay: 40` (local drawers/sticky toolbars)
  - `--z-modal: 50` (`Dialog`, `Sheet`, `Popover`, `Combobox`, `CommandPalette`, skip link)
  - `--z-toast: 60` (toast / live region notifications)

---

## 6. Motion & `prefers-reduced-motion` Policy

- **Tokens:**
  - `--motion-duration-fast: 120ms` (hover/press feedback, small state shifts)
  - `--motion-duration-base: 200ms` (popovers, drawers, tab switches)
  - `--motion-duration-slow: 360ms` (page entry, ring fill)
  - `--ease-premium: cubic-bezier(0.16, 1, 0.3, 1)`
- **Whitelisted Animations:** Only `app-enter`, `shimmer`, `disiplin-fill`, `route-draw`, `auth-signal` when motion is permitted.
- **Reduced Motion (`@media (prefers-reduced-motion: reduce)`):**
  - `--motion-duration-fast`, `--motion-duration-base`, `--motion-duration-slow` collapse to `0.001s` (`<= 0.01s`).
  - Global rule enforces `animation-duration: 0.01ms !important`, `transition-duration: 0.01ms !important`, `animation-iteration-count: 1 !important`, and `scroll-behavior: auto !important`.
  - No visible motion/theme debug toggles are exposed in workbook or shell UI.
  - Correctness must never depend on `animationend` / `transitionend`.

---

## 7. Accessibility & Touch Targets

- **Focus Ring:** Every focusable control displays a visible high-contrast focus indicator (`outline: 2px solid var(--ring); outline-offset: 2px;` plus soft `--ring` halo) on `:focus-visible`.
- **Touch Targets:** Minimum `24×24 CSS px` everywhere at `w375` (WCAG 2.2 2.5.8); standard interactive controls (`Button` default, `Input`, `Select`, `NavLink`, `TabsTrigger`, `CommandPalette` items) target `36px–44px` height; mobile primary actions and `Stepper` default target `44px`.
- **Keyboard & Landmarks:** Skip link (`İçeriğe geç` -> `#main-content`), single `h1` per page, sequential heading levels, `aria-current="page"` on active navigation, `aria-label` on all icon-only controls.

---

## 8. Forbidden Defaults

Never introduce the following in `FP-D1`..`FP-D6`:
- Generic SaaS hero banners or 3-column marketing feature grids inside app workspaces.
- Purple/blue neon AI gradients or glowing background blobs behind text.
- `backdrop-blur` on sticky headers, sidebars, cards, or text-bearing containers.
- Raw hex colors inside components (`#...`) — always consume semantic/spectrum CSS variables.
- Unbounded `card-in-card` nesting or identical card grids for every content type.
- Hover-only critical actions, English microcopy (`Close`, `Save`, `Loading`), or placeholder-only form labels.
- Visible motion debug toggles or decorative infinite animations.
