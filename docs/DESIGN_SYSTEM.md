# BodaManager — Design System

Implemented in the `packages/ui` Nuxt layer: tokens in [`assets/css/tokens.css`](../packages/ui/assets/css/tokens.css) (Tailwind v4 `@theme`), components under [`components/`](../packages/ui/components). All three apps extend the layer.

## 1. Direction

Taken from the reference screens: **a calm off-white canvas, deep olive ink, a single lime accent, a soft olive→lime gradient used sparingly, pill-shaped inputs on a tinted fill, and a friendly geometric sans.** It should feel like a funded African fintech product: confident, warm, uncluttered.

- **One accent.** Lime appears in the wordmark, the primary gradient, focus rings, active nav and "money received" moments. Nothing else is lime.
- **Gradient only on the hero header and primary buttons.** Cards, tables and backgrounds stay flat.
- **Rounded, but by role.** Inputs and buttons are pills (`radius-full`), cards are 20 px, tables and dense surfaces are 12 px. Not everything is round.
- **Illustration once per product.** The bodaboda rider illustration appears on auth screens and empty-state heroes only.

## 2. Colour tokens

### Brand ramp (`--color-brand-*`)
| Step | Hex | Use |
|---|---|---|
| 950 | `#1A2709` | Wordmark ink, deepest gradient stop |
| 900 | `#24360D` | Headings on brand-tinted surfaces |
| 800 | `#2F4712` | Primary button start, owner sidebar active text |
| 700 | `#3D5C17` | Links, icons on light |
| 600 | `#4D7A1F` | Chart series 1 (light) |
| 500 | `#6FA630` | Chart series 1 (dark), success marks |
| 400 | `#8DC63F` | **Lime accent**: wordmark suffix, gradient end, checkbox, focus ring |
| 300 | `#B4DB7C` | Illustration highlights |
| 200 | `#D5ECB2` | Selected row tint, success badge background |
| 100 | `#EAF5D8` | Hover wash |
| 50  | `#F5FAEC` | Brand-tinted panel |

### Neutrals (warm-green tinted, never pure grey)
| Token | Light | Dark |
|---|---|---|
| `canvas` (page) | `#F2F4EE` | `#0F120C` |
| `surface` (card) | `#FFFFFF` | `#161A12` |
| `field` (input fill, secondary button) | `#EEF1E8` | `#1F2419` |
| `line` (hairline) | `#E3E7DB` | `#2A3022` |
| `ink` | `#15180F` | `#EEF1E8` |
| `ink-muted` | `#5F6656` | `#A3AB97` |
| `ink-faint` | `#8C9381` | `#6F7765` |

### Status (fixed; always paired with icon + label)
| Status | Fg | Bg | Used for |
|---|---|---|---|
| success | `#2F6B12` | `#E3F3D1` | APPROVED, SETTLED, PRESENT, ACTIVE |
| warning | `#8A5A00` | `#FCF0D2` | PENDING, PARTIAL, ON_LEAVE, expiring soon |
| danger | `#A12A22` | `#FBE3E0` | REJECTED, overdue, ABSENT, SUSPENDED |
| info | `#1D5C96` | `#E0EDF9` | DISPUTED, SICK_OFF, scheduled |
| neutral | `#4B5244` | `#ECEFE6` | INACTIVE, WAIVED, REVERSED, SOLD/RETIRED |

**Pending is always amber with a clock icon.** It is never green, on any screen, for anyone.

### Admin console palette
The platform admin is visibly different: a **charcoal shell** (`#12150F` sidebar, `#F5F6F3` canvas), a compact density scale and a neutral chart palette. It shares components and the lime accent, but with a "Console" badge, so staff never confuse it with a customer's dashboard.

### Chart palette (validated with the dataviz validator, light `#FFFFFF` / dark `#161A12`)
| Slot | Light | Dark | Typical series |
|---|---|---|---|
| 1 | `#4D7A1F` | `#6FA630` | Collected (approved) |
| 2 | `#257DE0` | `#338CED` | Expected |
| 3 | `#F47230` | `#E76624` | Expenses |

At most three categorical series per chart. Slot 3 is under 3:1 contrast in light mode, so charts that use it always show direct labels or offer a table view. Status colours are never reused as series colours.

## 3. Typography

**Plus Jakarta Sans Variable** (self-hosted via `@fontsource-variable`, OFL), with a `system-ui` fallback. One family everywhere.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| `display` | 40/44 | 800, −0.02em | Auth wordmark |
| `h1` | 28/34 | 700, −0.01em | Page title |
| `h2` | 20/28 | 700 | Section / card title |
| `h3` | 16/24 | 650 | Sub-section |
| `body` | 15/22 | 450 | Default (owner/admin) |
| `body-lg` | 17/26 | 500 | Rider default |
| `small` | 13/18 | 500 | Meta, table secondary |
| `caption` | 12/16 | 600, +0.04em uppercase | Table headers, eyebrows |
| `figure-xl` | 44/48 | 750 | Hero figure (one per view) |
| `figure` | 26/32 | 700 | Stat tile value |

Money in columns uses `tabular-nums`. Standalone figures use proportional numerals. The minimum text size is 12 px (owner/admin) and 14 px (rider).

## 4. Spacing, radius, elevation

- **Spacing:** 4 px base: `1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48`. Card padding 24 (owner), 20 (rider), 16 (admin dense).
- **Radius:** `sm 8` (badges, small tags) · `md 12` (tables, menus, tooltips) · `lg 16` (modals) · `xl 20` (cards) · `2xl 28` (hero header bottom corners) · `full` (buttons, inputs, chips, avatars).
- **Elevation:** `shadow-card: 0 1px 2px rgb(21 24 15 / .04), 0 4px 16px rgb(21 24 15 / .04)` · `shadow-pop: 0 12px 32px rgb(21 24 15 / .12)` · `shadow-cta: 0 8px 20px rgb(61 92 23 / .28)` (primary button only).
- **Borders:** 1 px `line`. Cards have border + `shadow-card`. Never a heavy shadow without a border.

## 5. Components (`Bm*`)

| Component | Spec |
|---|---|
| `BmButton` | Variants `primary` (gradient 800→400, white text, `shadow-cta`), `secondary` (field fill), `ghost`, `danger`, `outline`. Sizes `sm 36`, `md 44`, `lg 52` (rider default). `loading` replaces the label with a spinner and keeps the width |
| `BmInput` / `BmSelect` / `BmTextarea` | Pill (textarea 16 px radius) on a `field` fill, no border at rest, 2 px lime ring on focus, leading icon slot, trailing slot (password eye). Label above, hint/error below. Error = danger ring + message with icon |
| `BmMoneyInput` | `KES` prefix, numeric keypad (`inputmode="decimal"`), formats on blur |
| `BmCheckbox` | 22 px rounded-6 square, lime fill + olive check when on |
| `BmCard` | surface, border, `xl` radius, optional header (title, description, actions) |
| `BmStatTile` | label · value (`figure`) · optional delta (signed, vs named period) · optional sparkline · optional icon chip |
| `BmBadge` / `BmStatusBadge` | Pill, 12 px semibold, leading dot or icon. `BmStatusBadge` maps every domain status to a tone + icon + human label (`PENDING` → "Awaiting confirmation") |
| `BmTable` | Header row `caption` style on `canvas`, 56 px rows, row hover wash, sticky header, sortable columns, selection checkboxes, slot per cell, built-in empty and loading-skeleton rows, pagination footer. Collapses to stacked cards under 640 px |
| `BmModal` / `BmDrawer` | Modal for confirmations and short forms, drawer (right, 480 px) for detail and longer forms. Focus trap, Esc to close, `aria-modal` |
| `BmConfirm` | Destructive actions require a typed reason when the domain does (reject, reverse) |
| `BmTabs` | Underline tabs (owner), segmented pill tabs (rider) |
| `BmEmptyState` | Illustration or icon, title, one-line explanation, primary action |
| `BmSkeleton` | Shimmer blocks matching final layout |
| `BmToast` | Bottom-right (desktop), top (mobile). Success, error, info. Auto-dismiss after 5 s, except errors |
| `BmAvatar` | Initials on a brand-tinted circle when there is no photo |
| `BmWordmark` | "Boda" ink + "Manager" lime + "." lime |
| `BmBarChart`, `BmTrendChart`, `BmSegmentBar`, `BmSparkline` | In-house SVG, see §6 |
| `BmPageHeader` | Title, description, breadcrumb, actions |
| `BmSearchInput`, `BmFilterBar`, `BmDateRange` | Filters sit in one row above the content they scope |
| `BmNotificationBell` | Badge count, popover list, "mark all read" |

## 6. Charts

- Columns ≤ 24 px wide, with 4 px rounded data-end and square base. Lines 2 px. Markers ≥ 8 px with a 2 px surface ring. Area wash 10%.
- Gridlines are 1 px solid `line`. Reference lines (e.g. *expected*) are 1.5 px dashed in `ink-muted`, labelled with name and value.
- A legend for two or more series. Text is never in the series colour.
- Hover: crosshair + one tooltip listing every series on trend charts; per-bar tooltip on bar charts. Keyboard-focusable. Every chart has a "View as table" toggle.
- No dual axes. Collections vs expenses at different scales → two charts.
- Payment status mix uses `BmSegmentBar` (tall, 28 px) in status colours, with a legend.

## 7. The three shells

### Owner (`apps/owner`)
- **Desktop:** 264 px white sidebar (wordmark, org switcher, nav groups, plan usage card at bottom), 64 px top bar (search, quick action **+ New**, notification bell, avatar menu), content max-width 1280 on `canvas`.
- **Dashboard hero:** a gradient band (brand 900 → 500 at 135°, `2xl` bottom radius) with today's date, the **hero figure (approved today vs expected)**, and quick actions *Review payments (n)*, *Mark attendance*, *Add rider*. It echoes the reference login header.
- **Mobile:** sidebar becomes a slide-over. Top bar keeps the bell and quick action.
- **Nav:** Overview · Payments (badge) · Riders · Motorbikes · Assignments · Attendance · Leave & sick-off (badge) · Maintenance · Expenses · Incidents · Reports · Announcements · Settings.

### Rider (`apps/rider`), mobile-first
- **Header:** brand gradient with greeting, avatar and bell. It collapses to a 56 px bar on scroll.
- **Bottom tab bar (64 px):** Home · Payments · **Pay** (raised lime FAB) · Leave · Profile.
- Rider body text is 17 px, primary actions are 52 px tall and full width, and there is never more than one primary action per screen.
- Plain language: "I've paid", "Waiting for boss to confirm", "Confirmed", "Not accepted. Reason: …", "You owe", "You have credit".
- Desktop: centred 480 px column on a canvas with the illustration in the margin.

### Platform admin (`apps/admin`)
- Charcoal 248 px sidebar with "Console" badge, light canvas, dense tables (44 px rows), 13–14 px body.
- **Nav:** Overview · Organisations · Users · Subscriptions · Plans · Audit log · Security events · Settings.

## 7a. Mobile first (all three apps)

Phones are the main device for **everyone**: riders, owners and fleet managers, not just riders. Every screen is designed at **360 px wide first**, then enhanced at `sm` (640), `lg` (1024) and up. A screen is not done until it has been checked at 360 px.

- **Tap targets:** at least 44 px on touch (rider: 52 px). Compact desktop sizes come back at `sm:` and above.
- **Inputs:** 16 px text below `sm`, so iOS Safari does not zoom on focus. Use the right `inputmode` (`tel`, `decimal`, `numeric`).
- **Safe areas:** `viewport-fit=cover` is on. Fixed or edge chrome (headers, tab bars, sheet footers, toasts, drawers) pads with `env(safe-area-inset-*)`.
- **Tables:** `BmTable` becomes stacked cards under 640 px. Pass a `#mobile` slot for a bespoke card. Otherwise the first column is the card title and the rest are label/value pairs (`mobile: 'hidden' | 'full'` per column). The page never scrolls sideways.
- **Overlays:** modals are bottom sheets with a grab handle, drawers are full screen, and footer buttons stack full width with the primary button on top.
- **Filters and actions:** `BmFilterBar` is a two-column grid with full-width search. Page-header actions share the row equally.
- **Owner shell on phones:** a bottom tab bar (Overview · Payments · Riders · Attendance · More) is preferred over a hamburger-only sidebar. The daily jobs (approve payments, mark attendance) must be reachable with one thumb.

## 8. States

| State | Pattern |
|---|---|
| Loading (first) | Skeleton that matches the final layout |
| Loading (refetch) | Keep the previous render at 60% opacity, no layout jump |
| Empty | `BmEmptyState` with a clear next action ("Add your first motorbike") |
| Error (page) | Card with message, request id, *Retry* |
| Error (field) | Inline, below the field, from the shared Zod messages |
| Success | Toast + updated data in place. Approving a payment animates the row out of the pending queue |
| Offline (rider) | Top banner "You're offline. Showing your last update." Submissions are disabled with an explanation |

## 9. Dark mode

Supported in owner and admin (toggle in the avatar menu, defaults to the OS). The rider app ships light-only in Release 1, because outdoor sunlight readability on cheap screens favours light, and dark mode would double the QA surface on the most constrained devices. Dark tokens are defined, so turning it on later is a configuration change.

## 10. Accessibility

WCAG 2.1 AA contrast for all text tokens. 2 px lime focus ring plus a 2 px offset on canvas. Touch targets ≥ 44 px (rider ≥ 52 px). Status is never conveyed by colour alone. Forms use visible labels, never placeholder-only. `prefers-reduced-motion` disables the row and skeleton animations.

## 11. Voice

| Instead of | Write |
|---|---|
| "Payment declaration submitted successfully" | "Sent to Mama Wanjiru for confirmation" |
| "Obligation" (rider-facing) | "Today's target" / "What you owe" |
| "Rejected" (rider-facing) | "Not accepted" + reason |
| "Error 409" | "This payment was already confirmed by someone else." |
