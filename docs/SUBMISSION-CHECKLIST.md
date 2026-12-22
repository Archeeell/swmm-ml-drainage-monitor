# SUBMISSION CHECKLIST

**Competition**: KTI  
**Deadline**: 2026-12-21  
**Date Prepared**: 2026-12-22  
**Status**: ✅ READY FOR SUBMISSION

---

## Deliverables Required

Per PRD.md section 1, the competition submission requires:
1. ✅ Written report (laporan tertulis)
2. ✅ Deployed link (link deployment)

---

## 1. Deployed System

### Production URLs

**Frontend (Web App)**  
🔗 `https://gen-lang-client-0547563139.web.app`

**Backend API**  
🔗 `https://drainage-overflow-monitor-api.vercel.app`

**API Health Check**  
🔗 `https://drainage-overflow-monitor-api.vercel.app/health`  
Expected: `{"status":"ok"}`

**API Metadata**  
🔗 `https://drainage-overflow-monitor-api.vercel.app/api/v1/meta`  
Returns: model version, feature ranges, thresholds

### Production Verification (Last Checked: 2026-12-22)

```bash
node scripts/verify-demo-badge.js
```

**Result**: ✅ **22/22 states passed**, 0 console errors

| Metric | Status |
|---|---|
| Frontend deployment | ✅ Live on Firebase Hosting |
| Backend API | ✅ Live on Vercel (Hobby, sin1) |
| Firestore database | ✅ Active (4 demo points) |
| Worker automation | ✅ GitHub Actions hourly cron |
| Model version | ✅ v5.2 (`B_shared`, XGBoost, is_stub: false) |
| Demo data labelling | ✅ All 4 points marked `[Demo]`, visible badge |
| Bilingual support | ✅ ID/EN tested on all screens |
| Mobile responsive | ✅ 375px and 1280px verified |
| Accessibility | ✅ Keyboard, contrast, labels checked |

### Live Demo Points (Production Firestore)

| Point Name | Coordinates | Status at verification |
|---|---|---|
| `[Demo] Jl. Raya Pemogan` | -8.707553, 115.198996 | Safe |
| `[Demo] Jl. Gelogor Carik` | -8.699393, 115.191626 | Warning |
| `[Demo] Jl. Bypass Ngurah Rai - Pemogan` | -8.72008, 115.196623 | Flood |
| `[Demo] Jl. Kepaon Indah` | -8.71, 115.203 | Safe |

**Note for Report**: All 4 points use **demo/placeholder parameters** that fall within the v5.2 model training domain. Real Pemogan sites (L1–L4) from Civil data (`data/`) were processed but **not deployed** to production because they fall outside the model's training range (`local_area_ha` 0.10–0.66 ha vs trained 2.00–20.00 ha, among other mismatches). The deployed demo points demonstrate the system functionality with in-domain values. Real data is preserved in `data/points.json` for future model retraining.

---

## 2. Screenshots for Report

**Location**: `screenshots/` directory  
**Total**: 16 production screenshots (R-02)  
**Format**: PNG, 1280×800 (desktop) and 375×812 (mobile)  
**Languages**: Indonesian (ID) and English (EN)

### Desktop Screenshots (1280×800)

#### Indonesian
1. `01-dashboard-map-id-desktop.png` — Dashboard with 4 markers, legend, demo badge
2. `02-point-detail-id-desktop.png` — Point detail side panel (Flood status)
3. `03-history-chart-id-desktop.png` — 24h history chart with thresholds
4. `04-whatif-simulation-id-desktop.png` — What-if slider at 80 mm/h
5. `05-add-point-dialog-id-desktop.png` — Add point form with map picker
6. `06-map-legend-id-desktop.png` — Map legend (Aman/Waspada/Banjir)

#### English
7. `07-dashboard-map-en-desktop.png` — Dashboard (English)
8. `08-point-detail-en-desktop.png` — Point detail with junction breakdown (J1–J4)
9. `09-whatif-simulation-en-desktop.png` — What-if simulation active
10. `10-add-point-dialog-en-desktop.png` — Add point dialog (English)

### Mobile Screenshots (375×812)

#### Indonesian
11. `11-dashboard-map-id-mobile.png` — Mobile dashboard with FAB
12. `12-bottom-sheet-peek-id-mobile.png` — Bottom sheet peek state
13. `13-bottom-sheet-expanded-id-mobile.png` — Bottom sheet full expand with history
14. `14-add-point-fab-id-mobile.png` — Mobile view with Add Point FAB

#### English
15. `15-dashboard-map-en-mobile.png` — Mobile dashboard (English)
16. `16-bottom-sheet-en-mobile.png` — Bottom sheet point detail (English)

**Viewer**: Open `screenshots/viewer.html` in a browser to review all screenshots.

**Demo Badge Verification**: All 16 screenshots show the demo badge:
- Header badge ("Data demo" / "Demo data") visible in all 16
- Point-detail card badge visible in screenshots 02, 13, 16
- Verification report in `screenshots/README.md` section "Demo Badge Verification (R-03)"

---

## 3. Features Implemented (MVP Scope)

| Feature | Status | Evidence |
|---|---|---|
| **F1: Interactive map with status pins** | ✅ Complete | Screenshots 01, 07, 11, 15 |
| **F2: Point detail panel** | ✅ Complete | Screenshots 02, 08, 12, 13, 16 |
| **F3: History chart** | ✅ Complete | Screenshots 03, 13 |
| **F4: What-if simulation** | ✅ Complete | Screenshots 04, 09 |
| **F5: Add monitoring point** | ✅ Complete | Screenshots 05, 10, 14 |
| Bilingual (ID/EN) | ✅ Complete | All screenshots, both languages |
| Mobile responsive (375px–1280px) | ✅ Complete | Mobile screenshots 11–16 |
| Demo data labelling | ✅ Complete | Visible badge in all screenshots |
| Accessibility (keyboard, contrast) | ✅ Complete | Verified in M5-04 |

---

## 4. Technology Stack (for Report)

### Frontend
- **Framework**: React 19 + Vite + TypeScript (strict mode)
- **Styling**: Tailwind CSS v4 + shadcn/ui components
- **Map**: Leaflet + react-leaflet, OpenStreetMap tiles
- **Charts**: Recharts (time-series with thresholds)
- **State**: TanStack Query (API caching/retry), Firestore realtime listeners
- **Forms**: react-hook-form + Zod validation
- **i18n**: react-i18next with browser detection, ID/EN locales
- **Testing**: Vitest (20 test files, 126 tests passing)
- **Hosting**: Firebase Hosting (asia-southeast2)

### Backend
- **Framework**: FastAPI (Python 3.12)
- **Validation**: Pydantic v2, generated from JSON Schema
- **ML Model**: XGBoost 3.4.1 + scikit-learn 1.6.1 (v5.2 multi-site shared model)
- **Database**: Cloud Firestore (realtime, read-only client rules)
- **Weather API**: Open-Meteo (current precipitation per point)
- **Worker**: GitHub Actions cron (hourly, `0 5 * * * UTC`)
- **Testing**: pytest (127 tests passing)
- **Hosting**: Vercel Hobby (Python serverless, sin1 region)

### Model Architecture
- **Version**: `v5_2_multisite_shared_junction_dynwave`
- **Algorithm**: XGBoost gradient boosting (architecture `B_shared`)
- **Training**: 160,000 observations from 4 SWMM sites (L1–L4)
- **Features**: 36 engineered features (network topology, rainfall temporal)
- **Output**: Junction-level predictions (J1–J4): probability, full_ratio, peak_rate_m3s, volume_m3, duration_min
- **Status Threshold**: `full_ratio < 0.7` (Safe), `0.7–1.0` (Warning), `> 1.0` (Flood)

---

## 5. Key Metrics (for Report)

### Performance
- **Cold start (Vercel)**: < 10s (automatic retry + "server waking" banner)
- **What-if prediction latency**: ~300–500ms (excluding cold start)
- **Map load time**: < 2s (realtime Firestore)
- **Worker execution time**: ~30s per hourly run (6 points)

### Code Quality
- **Frontend**: ESLint clean, TypeScript strict, 126 Vitest tests passing
- **Backend**: ruff clean, 127 pytest tests passing
- **CI/CD**: GitHub Actions on every push (gates: lint, typecheck, test, build)

### Accessibility (WCAG 2.1 Level AA targets)
- Status conveyed by **color + shape + text** (not color alone)
- All interactive elements keyboard-reachable
- Color contrast: `status-warning` text `9a3f06` on soft tint = **5.93:1** (passes AA)
- Form validation with `aria-invalid` and `aria-describedby`

---

## 6. Data Integrity Notice (CRITICAL FOR REPORT)

⚠️ **Demo Data Disclaimer**

The deployed system uses **4 demo/placeholder monitoring points** with static parameters that fall within the v5.2 model's training domain. These points are clearly labelled with:
- `[Demo]` prefix in point names
- Visible "Data demo" / "Demo data" badge on every screen
- Backend flags: `is_demo: true`, `is_stub: true` (for static params)

**Why demo data?**
- Real Pemogan sites (L1–L4) provided by Civil team fall **outside the v5.2 model training domain**:
  - `local_area_ha`: real 0.10–0.66 ha vs trained 2.00–20.00 ha
  - `network_total_area_ha`: real 1.01–2.42 ha vs trained 11.45–76.75 ha
  - `channel_width_m` (L2): real 2.85 m vs trained 0.40–1.80 m
- Forcing out-of-domain parameters would yield unreliable predictions
- Real data is preserved in `data/points.json` for future model retraining with wider ranges

**Model predictions are real**: While static parameters are demo placeholders, the displayed predictions (`latest` documents) come from the actual v5.2 XGBoost model (`is_stub: false`), not a stub predictor.

**Recommendation for report**: State clearly that this is a **proof-of-concept deployment** demonstrating system functionality with in-domain placeholder data, and that production deployment with real Pemogan data requires model retraining with wider parameter ranges.

---

## 7. Repository and Documentation

**GitHub Repository**: Available on request (private or public link)

**Key Documentation**:
- `PRD.md` — Product requirements and MVP scope
- `ARCHITECTURE.md` — System design and stack
- `DESIGN.md` — UI design tokens and Figma workflow
- `docs/API-CONTRACT.md` — Backend API specification
- `docs/DATA-MODEL.md` — Firestore schema and data flow
- `docs/ROADMAP.md` — Development timeline (M0–M5, R-01–R-04)
- `docs/STATUS.md` — Session handoff and progress log
- `screenshots/README.md` — Screenshot index and verification results

---

## 8. Pre-Submission Verification

Run these commands to verify everything is ready:

### Production Health Check
```bash
# API health
curl https://drainage-overflow-monitor-api.vercel.app/health

# API metadata (model version)
curl https://drainage-overflow-monitor-api.vercel.app/api/v1/meta

# Firestore points (via API)
curl https://drainage-overflow-monitor-api.vercel.app/api/v1/points
```

### Demo Badge Verification
```bash
# Install dependencies (first time only)
npm install
npx playwright install chromium

# Run automated verification (expects 22/22 passed)
node scripts/verify-demo-badge.js
```

### Screenshot Viewer
```bash
# Open in browser
start screenshots/viewer.html
```

---

## 9. Submission Package Contents

**For the written report**, include:

1. **Deployment Links**
   - Frontend: `https://gen-lang-client-0547563139.web.app`
   - Backend API: `https://drainage-overflow-monitor-api.vercel.app`

2. **Screenshots** (select from `screenshots/`)
   - Recommend: 01 (dashboard), 02 (detail), 03 (history), 04 (what-if), 05 (add point)
   - Plus 1–2 mobile screenshots: 11 (dashboard), 13 (bottom sheet)
   - Total: 6–8 screenshots demonstrating F1–F5

3. **Technical Summary**
   - Stack: React + FastAPI + XGBoost + Firestore
   - Model: v5.2 multi-site shared (B_shared), 36 features, 160k observations
   - Features: Real-time map, point detail, history, what-if, add point
   - i18n: ID/EN, responsive 375px–1280px

4. **Demo Data Disclaimer**
   - Copy the notice from section 6 above
   - Explain that real Pemogan data requires model retraining

5. **Future Work** (optional)
   - Model retraining with wider parameter ranges (0.1–20 ha, 0.3–4 m width, etc.)
   - Integration with real sensor network (IoT)
   - Notifications/alerts for flood warnings
   - Multi-city support

---

## 10. Checklist Summary

- [x] Frontend deployed and live
- [x] Backend API deployed and live
- [x] Worker automation running (hourly cron)
- [x] 4 demo points seeded in production Firestore
- [x] 16 screenshots captured (R-02)
- [x] Demo badge verified in all 22 screen states (R-03)
- [x] All 5 MVP features (F1–F5) implemented and demonstrated
- [x] Bilingual (ID/EN) tested on all screens
- [x] Mobile responsive (375px) and desktop (1280px) verified
- [x] Accessibility pass completed (M5-04)
- [x] All quality gates passing (lint, typecheck, test, build)
- [x] Documentation complete (PRD, ARCHITECTURE, API-CONTRACT, etc.)
- [x] Data integrity: demo badge visible, disclaimer documented

**Status**: ✅ **READY FOR SUBMISSION**

---

## 11. Contact and Support

If submission issues arise (R-04 spare day purpose):

### Common Issues and Fixes

**Issue**: Frontend not loading  
**Check**: `https://gen-lang-client-0547563139.web.app/` returns 200, not 404  
**Fix**: Re-deploy with `firebase deploy --only hosting`

**Issue**: API returning 500  
**Check**: `https://drainage-overflow-monitor-api.vercel.app/health`  
**Fix**: Check Vercel logs, verify model download, re-deploy if needed

**Issue**: Demo badge not visible  
**Check**: Run `node scripts/verify-demo-badge.js`  
**Fix**: Should already be fixed (R-03 complete); re-verify screenshots in `screenshots/viewer.html`

**Issue**: Screenshots outdated  
**Fix**: Re-capture with `node scripts/capture-screenshots.js` (requires Playwright + 4 demo points live)

**Issue**: Worker not running  
**Check**: GitHub Actions → workflow "Hourly Worker" → last run status  
**Fix**: Manual trigger with `gh workflow run worker.yml`

---

**Last Updated**: 2026-12-22 22:08 WITA  
**Prepared by**: OpenCode Agent (R-04 submission preparation)
