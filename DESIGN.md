# DESIGN.md

UI rules for agents. Precedence: **Figma frames > this file > shadcn defaults.** Values marked `PROVISIONAL` are placeholders until the Figma design is ready; update them in the "design sync" step (section 9).

## 1. Principles

1. The map is the product. It gets the most space; everything else supports it.
2. Status is readable at a glance and never by color alone (color + shape/icon + text).
3. Calm, clean, scientific dashboard. No decoration that does not carry information.
4. Both languages must fit. Indonesian strings are often longer than English; never size containers to English text.
5. Honest data: demo/stub values are always visibly badged.

## 2. Figma workflow

- Design is built in **Figma Make**. Agents read it via the Figma MCP (`get_design_context`, `get_screenshot`) using frame links (Figma links are per frame/selection).
- The Make file is a **reference for visuals and structure**. Rebuild in `web/` with shadcn, i18n keys, and typed data. Never paste Make code wholesale.
- Export one PNG per frame into `docs/design/` as a fallback for agents without MCP.
- One frame per screen and state. Fill in the links below.

| Frame | State | Figma link | Exported PNG |
|---|---|---|---|
| Dashboard (map + legend) | default | TODO | `docs/design/dashboard.png` |
| Point detail panel | default | TODO | TODO |
| History chart | default / no data | TODO | TODO |
| What-if panel | active simulation | TODO | TODO |
| Add-point form | default / errors | TODO | TODO |
| Loading | skeleton | TODO | TODO |
| Empty | no points | TODO | TODO |
| Error | server down / waking up | TODO | TODO |
| Mobile variants | 375px | TODO | TODO |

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

  /* Status (each >= 4.5:1 against white) */
  --color-status-safe: #15803d;
  --color-status-warning: #b45309;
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
