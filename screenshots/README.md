# Production Screenshots

Screenshots of the Drainage Overflow Monitor application captured from the production deployment for the KTI competition report (R-02).

**Production URL**: `https://gen-lang-client-0547563139.web.app`  
**API URL**: `https://drainage-overflow-monitor-api.vercel.app`  
**Capture Date**: 2026-12-22 (WITA)  
**Model Version**: `v5_2_multisite_shared_junction_dynwave` (`B_shared`, `is_stub: false`)  
**Data**: 4 Pemogan demo points (`is_demo: true`, `is_stub: true`, all marked `[Demo]`):

| Point | Status at capture |
|---|---|
| `[Demo] Jl. Raya Pemogan` | Safe |
| `[Demo] Jl. Gelogor Carik` | Warning |
| `[Demo] Jl. Bypass Ngurah Rai - Pemogan` | Flood |
| `[Demo] Jl. Kepaon Indah` | Safe |

## Screenshot Index

All 16 screenshots were captured from the live production site with the 4 demo points above.

### Desktop (1280×800)

#### Indonesian (ID)
- **01-dashboard-map-id-desktop.png** — Dashboard with map view, 4 Pemogan points, demo badge, and map legend
- **02-point-detail-id-desktop.png** — Point detail panel for `[Demo] Jl. Bypass Ngurah Rai - Pemogan` (Flood) showing status, latest prediction, and parameters
- **03-history-chart-id-desktop.png** — History chart (24h view) with threshold lines (`full_ratio` warning 0.7 / flood 1.0) and WITA time axis
- **04-whatif-simulation-id-desktop.png** — What-if simulation active in ID with slider at 80 mm/h, simulation banner, and flood markers on the map
- **05-add-point-dialog-id-desktop.png** — Add Point dialog with schema-generated form (width/land-slope/catchment ranges, admin passcode) and map location picker
- **06-map-legend-id-desktop.png** — Map legend showing status colors and shapes (Aman/Waspada/Banjir/Belum ada data)

#### English (EN)
- **07-dashboard-map-en-desktop.png** — Dashboard with map view (English) and 4 Pemogan points
- **08-point-detail-en-desktop.png** — Point detail panel for `[Demo] Jl. Gelogor Carik` (Warning) with what-if control and v5.2 junction breakdown (J1–J4)
- **09-whatif-simulation-en-desktop.png** — What-if simulation active with slider at 80 mm/h, simulation banner, and v5.2 prediction output
- **10-add-point-dialog-en-desktop.png** — Add Point dialog in English with schema-generated validation ranges

### Mobile (375×812)

#### Indonesian (ID)
- **11-dashboard-map-id-mobile.png** — Mobile dashboard with map, 4 Pemogan markers, demo badge, legend, and floating action button (FAB)
- **12-bottom-sheet-peek-id-mobile.png** — Bottom sheet in peek state for `[Demo] Jl. Gelogor Carik`
- **13-bottom-sheet-expanded-id-mobile.png** — Bottom sheet expanded (full) showing status, parameters, and 24h history chart
- **14-add-point-fab-id-mobile.png** — Mobile view showing Add Point FAB with the 4 markers in Pemogan

#### English (EN)
- **15-dashboard-map-en-mobile.png** — Mobile dashboard in English with 4 Pemogan markers and FAB
- **16-bottom-sheet-en-mobile.png** — Bottom sheet point detail in English for `[Demo] Jl. Raya Pemogan` (Safe)

## Notes

### Capture Coverage
All 16 planned screenshots (01–16) are present and were written by `scripts/capture-screenshots.js` in a single production run:
- 16/16 PNG files generated from `https://gen-lang-client-0547563139.web.app`.
- Menu/tool interactions in the script cover both languages (ID/EN), both viewports (1280×800 and 375×812), history, what-if simulation, add-point dialogs, mobile bottom-sheet snaps (peek/full), and map legend.

### Demo Badge Verification (R-03)
Verified on 2026-12-22 against the live production site with **22/22 screen states passed** and **0 console/page errors** (`node scripts/verify-demo-badge.js`, Playwright; 4 `.drainage-marker-icon` markers loaded in every state):

| Surface | Desktop 1280×800 (ID + EN) | Mobile 375×812 (ID + EN) | Demo badge evidence |
|---|---|---|---|
| Dashboard / map | PASS | PASS | Header badge ("Data demo" / "Demo data") in viewport |
| Point detail | PASS | PASS | Header badge + point-detail badge (desktop panel and mobile half/full sheet); peek sheet shows header badge |
| History chart | PASS (scrolled panel) | PASS (expanded sheet) | Header badge stays in viewport |
| What-if simulation (80 mm/h) | PASS | PASS | Header badge stays in viewport |
| Map legend | PASS | PASS | Header badge stays in viewport |
| Add-point dialog | PASS | PASS | Header badge stays visible above the dialog backdrop |

All 16 R-02 screenshots (`01`–`16`) were also reviewed: 10 desktop (1280×800) + 6 mobile (375×812), all non-empty, and the demo badge is visible in every screenshot (header badge in all 16; point-detail card badge also in 02, 13, 16). All 4 points have `is_demo: true` and `is_stub: true` (confirmed via `GET /api/v1/points`); their static parameters are demo values while the displayed `latest` predictions come from the v5.2 model (`is_stub: false`). This follows the R-01 decision to keep in-domain demo points because real Pemogan sites L1–L4 fall outside the v5.2 training domain.

### Key Features Demonstrated

1. **F1: Real-time Map View** — Interactive map with status markers (shape + color), OSM tiles, Bali bounds, and 4 Pemogan demo points
2. **F2: Point Detail Panel** — Side panel (desktop) / bottom sheet (mobile), parameter list, status badge, stale indicator, v5.2 junction breakdown (J1–J4)
3. **F3: History Chart** — Recharts line chart, 24h/7d range, threshold reference lines, WITA time axis
4. **F4: What-if Simulation** — Rainfall slider (bounded to training range 0–150 mm/h), simulation banner, map overlay, reset button
5. **F5: Add Point** — Map click location picker, schema-generated form with range validation, passcode protection

### Internationalization (i18n)
All screenshots demonstrate full EN/ID parity:
- UI strings, labels, buttons
- Number formatting (decimal comma in ID)
- Date/time formatting (WITA timezone)
- Validation messages
- Status labels

### Accessibility Features Visible
- Status conveyed by color + shape + text (not color alone)
- Keyboard-accessible controls
- Semantic landmarks (header, main)
- ARIA labels on interactive elements

## Usage in Report

These screenshots can be used in the written report to demonstrate:
- System architecture (frontend + backend + ML model)
- User interface design (desktop and mobile responsive)
- Core features (F1–F5 all demonstrated)
- Internationalization (ID/EN)
- Production deployment (live Firestore + API + worker) with demo data clearly labelled

## Verifying the Demo Badge (R-03)

With the 4 Pemogan demo points live in Firestore, run the production badge check:

```bash
node scripts/verify-demo-badge.js
```

It visits the production site in ID and EN at 1280×800 and 375×812, walks every screen state (dashboard, point detail, history, what-if, map legend, add-point dialog, mobile bottom-sheet snap), and fails if the demo badge is not visible in the viewport in any state. Expected result: `SUMMARY: 22/22 states passed`.

## Regenerating Screenshots

To capture updated screenshots after any changes:

```bash
# Install dependencies (first time only; run from repo root)
npm install
npx playwright install chromium

# Run capture script (expects the 4 Pemogan demo points live in Firestore)
node scripts/capture-screenshots.js
```

The script automatically:
- Waits for 4 `.drainage-marker-icon` markers to load from Firestore
- Switches between ID and EN languages
- Captures both desktop (1280×800) and mobile (375×812) viewports
- Interacts with the UI (clicking markers, scrolling to history, activating what-if, opening dialogs, snapping the bottom sheet)
- Verifies all 16 PNG files exist in `screenshots/`
- Saves PNG files to `screenshots/` directory
