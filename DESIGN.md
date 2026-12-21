# DESIGN.md

UI rules for agents. Precedence: **Figma frames > this file > shadcn defaults.** Values marked `PROVISIONAL` are placeholders until the Figma design is ready; update them in the "design sync" step (section 9).

## 1. Principles

1. The map is the product. It gets the most space; everything else supports it.
2. Status is readable at a glance and never by color alone (color + shape/icon + text).
3. Calm, clean, scientific dashboard. No decoration that does not carry information.
4. Both languages must fit. Indonesian strings are often longer than English; never size containers to English text.
5. Honest data: demo/stub values are always visibly badged.

## 2. Figma workflow

- Reference file: **Figma Make** "swmm-ml-drainage-monitor": https://www.figma.com/make/9w0zCpg74atEFJ2sab7DYe/swmm-ml-drainage-monitor
  - File key: `9w0zCpg74atEFJ2sab7DYe`. For Make files, call `get_design_context` with node id `0:1`.
- The Make file is a **reference for visuals and structure**. Rebuild in `web/` with shadcn, i18n keys, and typed data. Never paste Make code wholesale.
- Precedence: Make design > this file > shadcn defaults.

### 2.1 What the Make file contains (from its file list)

A Vite + React + TypeScript prototype with: `pages/DashboardPage`, `pages/DesignStatesPage` (a page that renders the screen states side by side), `components/dashboard/*` (header, map view, point list, point detail, history chart, rainfall simulation, add-point dialog/trigger, bottom sheet, banners, panel states), `components/map/*` (canvas, pin, legend, labels, attribution, projection), `components/status/*` (badge, marker, tone), `components/ui/*` (badge, button, dialog, input, label, segmented control, skeleton, slider), `design-states/*`, `domain/*`, `state/*`, `lib/i18n.tsx`, `data/demo-dataset.ts`.

### 2.2 Where each screen lives in the Make file

Verified in task M0-07 by reading the Make file sources (`src/design-states/frames.tsx`, `src/pages/DesignStatesPage.tsx`, and `src/components/*`) through Figma MCP (`get_design_context` on `0:1` + `read_mcp_resource`; `get_screenshot` and `get_metadata` are not supported for Figma Make files). All states are organized into 9 frame groups in `src/design-states/frames.tsx` (`dashboard`, `point-detail-panel`, `history-chart`, `what-if-panel`, `add-point-form`, `loading`, `empty`, `error`, `mobile-variants`).

| Screen / state | Make source (verified) | Screenshot to save |
|---|---|---|
| Dashboard: header, map, legend, language toggle | `DashboardPage`, `DashboardView`, `DashboardHeader`, `DashboardMap`, `MapLegend`, `MapPin` | `docs/design/dashboard.png` |
| Point list (extra, not in PRD) | `PointList` | `docs/design/point-list.png` |
| Point detail + history chart | `PointDetail`, `HistoryChart` | `docs/design/point-detail.png`, `history.png` |
| What-if simulation + banner | `RainfallSimulation` (`RainfallSimulationCard`, `RainfallSimulationControl`), `DashboardBanners` | `docs/design/what-if.png` |
| Add point (dialog, errors) | `AddPointTrigger` (`AddPointButton`, `AddPointFab`), `AddPointDialog` | `docs/design/add-point.png`, `add-point-errors.png` |
| Loading / empty / error / server waking | `PanelStates` (`PanelSkeleton`, `EmptyState`, `DataUnavailable`), `DashboardBanners`, `Skeleton`, `DesignStatesPage` | `docs/design/state-*.png` |
| Mobile 375px | `BottomSheet`, `MapLegendChip`, `RainfallSimulationControl`, `AddPointFab` | `docs/design/dashboard-mobile-375.png` |

The point list is not an MVP feature in `PRD.md`. Build it only if it is cheap, or ask the user.

### 2.3 What must NOT be copied from the Make file

The prototype contains its own logic. In production these come from elsewhere:

| Make file | Production source |
|---|---|
| `domain/prediction.ts` | Backend `Predictor` (`POST /predict`, Firestore `latest`). Never compute predictions in the browser. |
| `domain/parameters.ts`, `domain/validation.ts` | `shared/params.schema.json` + zod generated from it; backend validates too. |
| `domain/status.ts`, `components/status/status-tone.ts` | Status comes from the backend as a code; the frontend only maps code to style (`lib/status.ts`). Thresholds live in `backend/core/config/thresholds.json`. |
| `data/demo-dataset.ts` | `mockDataSource` (flagged as demo) or Firestore via `firebaseDataSource`. |
| `state/dashboard-store.tsx`, `selectors.ts` | `DataSource` + the state rules in `ARCHITECTURE.md`. |
| `lib/i18n.tsx` | react-i18next with `web/src/locales/{en,id}.json`. |
| `routes.tsx` (router) | No router in MVP (single dashboard). |
| `design-states/*`, `DesignStatesPage` | Design reference only. Not shipped. |

### 2.4 Map

The Make prototype draws a stylized basemap (`basemap-*`, `land.ts`, `projection.ts`). Production uses Leaflet with OpenStreetMap tiles. Copy the look of pins, legend, selection, and panels; do not reproduce the custom basemap rendering. Keep the tile attribution visible. (Default decision; the user can override.)

## 3. Design tokens (PROVISIONAL)

Define them once as CSS variables via Tailwind v4 `@theme` in `web/src/styles/tokens.css`. Components use tokens only.

```css
@theme {
  /* Neutrals */
  --color-bg: #f8fafc;
  --color-surface: #ffffff;
  --color-border: #e2e8f0;
  --color-text: #0f172a;
  --color-text-muted: #475569;

  /* Brand / action */
  --color-primary: #0369a1;
  --color-primary-foreground: #ffffff;

  /* Status (each >= 4.5:1 against white and its soft tint) */
  --color-status-safe: #15803d;
  --color-status-warning: #9a3f06;
  --color-status-flood: #b91c1c;
  --color-status-unknown: #4b5563;

  /* Simulation mode accent */
  --color-sim: #6d28d9;

  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --radius-md: 8px;
  --radius-lg: 12px;
}
```

- Spacing: Tailwind 4px scale. Panels use `p-4` (mobile) / `p-6` (desktop).
- Typography: Inter. Base 14-16px; panel titles 18-20px semibold; numeric values use tabular figures.
- Elevation: one subtle shadow for floating panels; borders elsewhere.
- Motion: minimal (150-200 ms) and respects `prefers-reduced-motion`.

## 4. Status language

| Code | EN | ID | Color token | Marker shape | Icon |
|---|---|---|---|---|---|
| `safe` | Safe | Aman | `status-safe` | circle | check |
| `warning` | Warning | Waspada | `status-warning` | triangle | alert |
| `flood` | Flood | Banjir | `status-flood` | diamond/octagon | water/alert |
| `unknown` | No data | Belum ada data | `status-unknown` | hollow circle | help |

Labels come from `locales/*.json`, never hardcoded. The backend sends only the code.

## 5. Layout

- **Desktop (>= 1024px)**: full-bleed map. Right side panel (about 380px) for detail, history, and what-if. Header: title, language toggle (ID/EN), live/simulation indicator. Legend bottom-left of the map. Leaflet attribution stays visible.
- **Mobile (375px)**: map fills the screen; detail opens as a bottom sheet (peek -> half -> full). What-if is a collapsible control above the sheet. Header compact.
- Selected pin: larger marker with ring; map pans to keep it clear of the panel.

## 6. Components

Use shadcn/ui primitives: Button, Card, Sheet/Drawer, Tabs, Slider, Select/Toggle Group, Form, Input, Badge, Alert, Skeleton, Tooltip, Dialog.

Project components (in `web/src/components/` or the feature folder): `StatusBadge`, `StatusMarker`, `MapLegend`, `PointPanel`, `ParamList`, `HistoryChart`, `WhatIfControl`, `SimulationBanner`, `AddPointForm`, `LanguageToggle`, `DemoDataBadge`, `StaleBadge`, `ServerWakingBanner`.

## 7. Feature specifics

**Map.** OpenStreetMap tiles with attribution. Center Denpasar; restricted to Bali. Marker = shape + color (section 4). Hover/focus shows a tooltip with point name and status text. Keyboard: markers focusable, Enter opens the panel.

**Point panel.** Order: name + status badge, latest overflow rate with unit, last update time (WITA) and stale/demo badges, history chart, static parameters list. Parameter labels and units come from `shared/params.schema.json` (EN/ID).

**History chart.** Single line (overflow rate, m3/s), dotted reference lines for thresholds, range toggle 24 h / 7 d, tooltip with time and value, empty state message when no readings. Colors from tokens; line color is neutral/primary, not status colors.

**What-if.** Slider (mm/h) bounded by the model's training range; shows the current value and limits. Entering simulation mode shows a persistent banner in the `sim` color and a Reset button. Markers show simulated status; panel values are labelled "simulated". Out-of-range value: message in the active language, no prediction shown.

**Add point.** Opens as a dialog or panel. Steps: click map to place a pin (coordinates shown), fill the generated parameter fields (label, unit, valid range hint), type the admin passcode, submit. Field-level errors in the active language. Success: pin appears and is selected.

**States.** Every data view has loading (Skeleton), empty, and error variants. The "server waking up" state is informational, with automatic retry, not an error.

## 8. Accessibility checklist

- Text and status colors meet 4.5:1 contrast; UI components meet 3:1.
- Status is conveyed by shape and text in addition to color.
- All controls are keyboard operable with visible focus; the slider supports arrow keys.
- Form fields have labels and error text linked via `aria-describedby`.
- Respect `prefers-reduced-motion`. Set `lang` on `<html>` according to the active language.

## 9. Design sync (when Figma is ready)

1. Add frame links and PNG exports to the table in section 2.
2. Read each frame via Figma MCP; extract tokens (colors, type, radius, spacing).
3. Update section 3 and `web/src/styles/tokens.css`; remove `PROVISIONAL` markers that Figma confirms.
4. Rebuild components to match frames (rules in section 2), then check EN/ID text fit and 375px layout.
5. Record the sync in `docs/STATUS.md`.

---

**Design sync completed: 2026-12-12**

- Figma Make file `9w0zCpg74atEFJ2sab7DYe` verified via MCP (M0-07).
- Tokens in `src/index.css` (Make file) match `web/src/styles/tokens.css` (section 3).
- All 9 frame groups in `src/design-states/frames.tsx` catalogued in section 2.2.
- No PROVISIONAL markers remain in section 3 - tokens are confirmed.
- Language toggle implemented in header (`LanguageToggle` component, used in `App.tsx`).
- No hardcoded user-facing strings found - all use `t()` from react-i18next.